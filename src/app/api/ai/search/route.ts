import { Errors, ok, withApi } from "@/lib/api-helpers";
import { currentUserId } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import {
  githubSearch,
  searchProviderInfo,
  webSearch,
  type GithubSearchResult,
  type WebSearchResult,
} from "@/lib/web-search";

export const dynamic = "force-dynamic";

/**
 * GET /api/ai/search?q=...&source=web|github|all&topK=4
 *
 * 外部资料检索只读入口（与 web_search / github_search 工具同源）：
 *   - web：联网搜索（默认 Bing RSS，配置 TAVILY_API_KEY / BRAVE_SEARCH_API_KEY 可升级）；
 *   - github：GitHub 仓库搜索（匿名每分钟 10 次；配置 GITHUB_TOKEN 提高额度并解锁代码搜索）。
 * 单个通道失败时在对应字段返回 { error }，不影响另一通道；结果内存缓存 10 分钟。
 */
export const GET = withApi(async (request: Request) => {
  const userId = await currentUserId();
  if (!userId) return Errors.unauthorized();

  const limited = rateLimit(`ai-search:${userId}`, { windowMs: 10 * 60_000, max: 30 });
  if (!limited.allowed) {
    return Errors.tooMany(`搜索太频繁了，${limited.retryAfterSec} 秒后再试`);
  }

  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  const sourceRaw = (url.searchParams.get("source") ?? "all").toLowerCase();
  if (sourceRaw !== "web" && sourceRaw !== "github" && sourceRaw !== "all") {
    return Errors.badRequest("source 必须是 web / github / all");
  }
  if (q.length < 2) return Errors.badRequest("q 至少 2 个字符");
  if (q.length > 200) return Errors.badRequest("q 太长了，请精简到 200 字以内");

  const topKRaw = Number(url.searchParams.get("topK") ?? "4");
  const topK = Number.isFinite(topKRaw) ? Math.min(Math.max(Math.floor(topKRaw), 1), 6) : 4;

  const started = performance.now();
  type Failed = { error: string };
  const runSafe = async <T,>(fn: () => Promise<T>): Promise<T | Failed> => {
    try {
      return await fn();
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  };

  let web: WebSearchResult | Failed | null = null;
  let github: GithubSearchResult | Failed | null = null;
  if (sourceRaw === "web" || sourceRaw === "all") {
    web = await runSafe(() => webSearch(q, { topK }));
  }
  if (sourceRaw === "github" || sourceRaw === "all") {
    github = await runSafe(() => githubSearch(q, { topK }));
  }

  return ok({
    query: q,
    source: sourceRaw,
    topK,
    provider: searchProviderInfo(),
    web,
    github,
    ms: Math.round(performance.now() - started),
  });
});
