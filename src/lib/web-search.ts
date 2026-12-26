/**
 * 联网搜索与 GitHub 检索（工具层的外部资料通道）。
 *
 * 设计目标：默认零配置可用、可切换更强通道、失败自动回退、结果可引用可点击。
 *
 * 网页搜索（web_search）提供商优先级：
 *   1. TAVILY_API_KEY  → Tavily Search API（可选，质量最好）
 *   2. BRAVE_SEARCH_API_KEY → Brave Web Search API（可选）
 *   3. 默认 / 回退 → Bing RSS（https://www.bing.com/search?format=rss，免 Key，返回 XML）
 *   可用 WEB_SEARCH_PROVIDER=tavily|brave|bing-rss 强制首选；主通道失败自动回退 Bing RSS。
 *
 * GitHub 搜索（github_search）：
 *   - repositories：匿名可搜（每分钟 10 次），按 star 降序；
 *   - code：必须配置 GITHUB_TOKEN（匿名代码搜索会被 GitHub 拒绝）。
 *
 * 结果统一为 ExternalSource（带 W# / G# 引用编号、标题、可点击 URL、摘要、元信息），
 * 内存缓存 10 分钟，单次请求超时默认 9 秒（WEB_SEARCH_TIMEOUT_MS 可调）。
 */

export type GithubSearchKind = "repositories" | "code";

export type ExternalSource = {
  ref: string;
  source: "web" | "github";
  title: string;
  url: string;
  snippet: string;
  meta?: Record<string, string | number | null>;
};

export type WebSearchResult = {
  query: string;
  provider: string;
  results: ExternalSource[];
  ms: number;
  cached: boolean;
};

export type GithubSearchResult = {
  query: string;
  kind: GithubSearchKind;
  provider: "github-api";
  results: ExternalSource[];
  ms: number;
  cached: boolean;
};

export type WebSearchProviderName = "tavily" | "brave" | "bing-rss";

export function searchProviderInfo(): {
  web: WebSearchProviderName;
  fallback: "bing-rss";
  tavily: boolean;
  brave: boolean;
  githubToken: boolean;
} {
  const forced = process.env.WEB_SEARCH_PROVIDER?.trim().toLowerCase();
  const hasTavily = Boolean(process.env.TAVILY_API_KEY?.trim());
  const hasBrave = Boolean(process.env.BRAVE_SEARCH_API_KEY?.trim());
  const web: WebSearchProviderName =
    forced === "tavily" || forced === "brave" || forced === "bing-rss"
      ? forced
      : hasTavily
        ? "tavily"
        : hasBrave
          ? "brave"
          : "bing-rss";
  return {
    web,
    fallback: "bing-rss",
    tavily: hasTavily,
    brave: hasBrave,
    githubToken: Boolean(process.env.GITHUB_TOKEN?.trim()),
  };
}

/* ---------------- 缓存与超时 ---------------- */

const CACHE_TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { at: number; value: unknown }>();

function cacheGet<T>(key: string): T | null {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    cache.delete(key);
    return null;
  }
  return hit.value as T;
}

function cacheSet(key: string, value: unknown): void {
  if (cache.size >= 500) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { at: Date.now(), value });
}

const TIMEOUT_MS = Number(process.env.WEB_SEARCH_TIMEOUT_MS ?? "9000");

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error("搜索请求超时");
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/* ---------------- 文本清洗 ---------------- */

function decodeEntities(input: string): string {
  return input
    .replace(/&#(x?[0-9a-fA-F]+);/g, (_m, code: string) => {
      const n = code[0] === "x" || code[0] === "X" ? parseInt(code.slice(1), 16) : parseInt(code, 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
    })
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&(#39|apos);/g, "'")
    .replace(/&amp;/g, "&");
}

function cleanXmlText(raw: string): string {
  const noCdata = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
  return decodeEntities(noCdata.replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

/* ---------------- Bing RSS（免 Key 默认通道） ---------------- */

const BING_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";

function parseBingRss(xml: string, limit: number): ExternalSource[] {
  const out: ExternalSource[] = [];
  const blocks = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];
  for (const block of blocks) {
    const pick = (tag: string): string => {
      const m = block.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
      return m ? cleanXmlText(m[1]) : "";
    };
    const title = pick("title");
    const url = pick("link");
    const snippet = pick("description");
    const pubDate = pick("pubDate");
    if (!title || !/^https?:\/\//i.test(url)) continue;
    out.push({
      ref: `W${out.length + 1}`,
      source: "web",
      title: title.slice(0, 120),
      url,
      snippet: snippet.slice(0, 180),
      ...(pubDate ? { meta: { publishedAt: pubDate } } : {}),
    });
    if (out.length >= limit) break;
  }
  return out;
}

async function bingWebSearch(query: string, limit: number): Promise<ExternalSource[]> {
  const url = `https://www.bing.com/search?format=rss&setlang=zh-CN&mkt=zh-CN&count=${limit}&q=${encodeURIComponent(query)}`;
  const res = await fetchWithTimeout(url, {
    headers: {
      "User-Agent": BING_UA,
      Accept: "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
    },
  });
  if (!res.ok) throw new Error(`Bing 返回 ${res.status}`);
  const xml = await res.text();
  return parseBingRss(xml, limit);
}

/* ---------------- Tavily（可选） ---------------- */

async function tavilyWebSearch(query: string, limit: number, key: string): Promise<ExternalSource[]> {
  const res = await fetchWithTimeout("https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      api_key: key,
      query,
      max_results: limit,
      search_depth: "basic",
    }),
  });
  if (!res.ok) throw new Error(`Tavily 返回 ${res.status}`);
  const json = (await res.json()) as {
    results?: { title?: string; url?: string; content?: string }[];
  };
  const rows = Array.isArray(json.results) ? json.results : [];
  return rows
    .filter((r) => typeof r.url === "string" && /^https?:\/\//i.test(r.url) && r.title)
    .slice(0, limit)
    .map((r, i) => ({
      ref: `W${i + 1}`,
      source: "web" as const,
      title: String(r.title).slice(0, 120),
      url: String(r.url),
      snippet: String(r.content ?? "").replace(/\s+/g, " ").slice(0, 180),
    }));
}

/* ---------------- Brave Search（可选） ---------------- */

async function braveWebSearch(query: string, limit: number, key: string): Promise<ExternalSource[]> {
  const url = `https://api.search.brave.com/res/v1/web/search?count=${limit}&q=${encodeURIComponent(query)}`;
  const res = await fetchWithTimeout(url, {
    headers: {
      Accept: "application/json",
      "X-Subscription-Token": key,
      "User-Agent": "readstack-ai/1.0",
    },
  });
  if (!res.ok) throw new Error(`Brave 返回 ${res.status}`);
  const json = (await res.json()) as {
    web?: { results?: { title?: string; url?: string; description?: string }[] };
  };
  const rows = Array.isArray(json.web?.results) ? json.web!.results! : [];
  return rows
    .filter((r) => typeof r.url === "string" && /^https?:\/\//i.test(r.url) && r.title)
    .slice(0, limit)
    .map((r, i) => ({
      ref: `W${i + 1}`,
      source: "web" as const,
      title: String(r.title).slice(0, 120),
      url: String(r.url),
      snippet: String(r.description ?? "").replace(/\s+/g, " ").slice(0, 180),
    }));
}

/* ---------------- 对外：网页搜索 ---------------- */

export async function webSearch(query: string, opts: { topK?: number } = {}): Promise<WebSearchResult> {
  const q = query.trim();
  if (q.length < 2) throw new Error("query 至少要 2 个字符");
  if (q.length > 200) throw new Error("query 太长了（最多 200 字）");
  const limit = Math.min(Math.max(Math.floor(opts.topK ?? 4), 1), 6);

  const cacheKey = `web:${q.toLowerCase()}:${limit}`;
  const cached = cacheGet<WebSearchResult>(cacheKey);
  if (cached) return { ...cached, cached: true };

  const started = performance.now();
  const info = searchProviderInfo();
  const chain: WebSearchProviderName[] = [];
  if (info.web !== "bing-rss") chain.push(info.web);
  chain.push("bing-rss");

  let used: WebSearchProviderName | null = null;
  let results: ExternalSource[] = [];
  let lastError = "";

  for (const provider of chain) {
    try {
      if (provider === "tavily") {
        const key = process.env.TAVILY_API_KEY?.trim();
        if (!key) throw new Error("未配置 TAVILY_API_KEY");
        results = await tavilyWebSearch(q, limit, key);
      } else if (provider === "brave") {
        const key = process.env.BRAVE_SEARCH_API_KEY?.trim();
        if (!key) throw new Error("未配置 BRAVE_SEARCH_API_KEY");
        results = await braveWebSearch(q, limit, key);
      } else {
        results = await bingWebSearch(q, limit);
      }
      used = provider;
      break;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  if (!used) throw new Error(`联网搜索失败：${lastError || "无可用搜索通道"}`);

  const value: WebSearchResult = {
    query: q,
    provider: used,
    results: results.map((r, i) => ({ ...r, ref: `W${i + 1}` })),
    ms: Math.round(performance.now() - started),
    cached: false,
  };
  cacheSet(cacheKey, value);
  return value;
}

/* ---------------- 对外：GitHub 搜索 ---------------- */

export async function githubSearch(
  query: string,
  opts: { topK?: number; kind?: GithubSearchKind } = {},
): Promise<GithubSearchResult> {
  const q = query.trim();
  if (q.length < 2) throw new Error("query 至少要 2 个字符");
  if (q.length > 200) throw new Error("query 太长了（最多 200 字）");
  const limit = Math.min(Math.max(Math.floor(opts.topK ?? 4), 1), 6);
  const kind: GithubSearchKind = opts.kind === "code" ? "code" : "repositories";

  const cacheKey = `gh:${kind}:${q.toLowerCase()}:${limit}`;
  const cached = cacheGet<GithubSearchResult>(cacheKey);
  if (cached) return { ...cached, cached: true };

  const token = process.env.GITHUB_TOKEN?.trim();
  if (kind === "code" && !token) {
    throw new Error("GitHub 代码搜索需要配置 GITHUB_TOKEN（匿名只能搜仓库）");
  }

  const started = performance.now();
  const params = new URLSearchParams({ q, per_page: String(limit) });
  if (kind === "repositories") {
    params.set("sort", "stars");
    params.set("order", "desc");
  }
  const headers: Record<string, string> = {
    "User-Agent": "readstack-ai/1.0",
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetchWithTimeout(
      `https://api.github.com/search/${kind === "code" ? "code" : "repositories"}?${params.toString()}`,
      { headers },
    );
  } catch (err) {
    throw new Error(`GitHub 搜索失败：${err instanceof Error ? err.message : "未知错误"}`);
  }
  if (res.status === 403 || res.status === 429) {
    throw new Error("GitHub 搜索触发限流（匿名每分钟 10 次，同一出口 IP 共享），稍后再试或配置 GITHUB_TOKEN 提升额度");
  }
  if (res.status === 422) throw new Error("GitHub 搜索参数不合法，请调整关键词");
  if (!res.ok) throw new Error(`GitHub 返回 ${res.status}`);

  const json = (await res.json()) as { total_count?: number; items?: Record<string, unknown>[] };
  const items = Array.isArray(json.items) ? json.items : [];
  const results: ExternalSource[] = [];

  for (const it of items.slice(0, limit)) {
    if (kind === "repositories") {
      const full = typeof it.full_name === "string" ? it.full_name : "";
      const url = typeof it.html_url === "string" ? it.html_url : "";
      if (!full || !/^https?:\/\//i.test(url)) continue;
      const desc =
        typeof it.description === "string" && it.description.trim()
          ? it.description.trim()
          : "（仓库没有简介）";
      const stars = typeof it.stargazers_count === "number" ? it.stargazers_count : 0;
      const lang = typeof it.language === "string" && it.language ? it.language : "未知语言";
      const updated = typeof it.updated_at === "string" ? it.updated_at.slice(0, 10) : "";
      results.push({
        ref: `G${results.length + 1}`,
        source: "github",
        title: full.slice(0, 100),
        url,
        snippet: `${desc} · ★${stars} · ${lang}${updated ? ` · 更新 ${updated}` : ""}`.slice(0, 180),
        meta: { stars, language: lang, updatedAt: updated || null },
      });
    } else {
      const repoObj =
        it.repository && typeof it.repository === "object" ? (it.repository as Record<string, unknown>) : {};
      const repo = typeof repoObj.full_name === "string" ? repoObj.full_name : "";
      const name = typeof it.name === "string" ? it.name : "";
      const path = typeof it.path === "string" ? it.path : "";
      const url = typeof it.html_url === "string" ? it.html_url : "";
      if (!name || !/^https?:\/\//i.test(url)) continue;
      results.push({
        ref: `G${results.length + 1}`,
        source: "github",
        title: `${repo}/${path || name}`.slice(0, 100),
        url,
        snippet: `代码文件 · ${path || name}`,
        meta: { repository: repo || null },
      });
    }
  }

  const value: GithubSearchResult = {
    query: q,
    kind,
    provider: "github-api",
    results,
    ms: Math.round(performance.now() - started),
    cached: false,
  };
  cacheSet(cacheKey, value);
  return value;
}
