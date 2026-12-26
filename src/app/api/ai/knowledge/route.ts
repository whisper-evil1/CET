import { Errors, ok, withApi } from "@/lib/api-helpers";
import { currentUserId } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { ragStats, retrieveKnowledge } from "@/lib/rag";

export const dynamic = "force-dynamic";

/**
 * GET /api/ai/knowledge?q=...&topK=4&minScore=0
 *
 * 真题知识库检索（RAG 第一阶段）的只读入口：返回带 [R#] 编号的引用卡片与索引状态。
 * 同一套检索被 /api/ai/chat、/api/questions/[id]/ai-context、/api/ai/assistant 和
 * search_knowledge 工具复用；这里开放出来用于检索评测（scripts/eval-rag.mjs）与排查。
 */
export const GET = withApi(async (request: Request) => {
  const userId = await currentUserId();
  if (!userId) return Errors.unauthorized();

  const limited = rateLimit(`ai-kb:${userId}`, { windowMs: 10 * 60_000, max: 60 });
  if (!limited.allowed) {
    return Errors.tooMany(`检索太频繁了，${limited.retryAfterSec} 秒后再试`);
  }

  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  if (q.length < 2) return Errors.badRequest("q 至少 2 个字符");
  if (q.length > 200) return Errors.badRequest("q 太长了，请精简到 200 字以内");

  const topKRaw = Number(url.searchParams.get("topK") ?? "4");
  const topK = Number.isFinite(topKRaw) ? Math.min(Math.max(Math.floor(topKRaw), 1), 8) : 4;
  const minRaw = Number(url.searchParams.get("minScore") ?? "0");
  const minScore = Number.isFinite(minRaw) ? Math.max(minRaw, 0) : 0;

  const started = performance.now();
  const refs = await retrieveKnowledge(q, { topK, minScore });
  const rag = await ragStats();
  return ok({ query: q, refs, rag, ms: Math.round(performance.now() - started) });
});
