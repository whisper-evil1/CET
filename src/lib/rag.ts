import fs from "node:fs";
import path from "node:path";
import { prisma } from "@/lib/prisma";
import { aiConfig } from "@/lib/ai";

/**
 * 站内真题知识库检索（RAG）—— 关键词 + 向量混合检索。
 *
 * 语料：68 套真题（CET-4/CET-6，含 2 套暂不展示的完整套卷）的题目解析卡片，
 * 覆盖题干、选项、解析、逐项分析、原文依据（真题句）、考点题型、卷名/篇名
 * 与所在文章节选。每道题一张卡片，一个 chunk。
 *
 * 混合检索（两路召回 + RRF 融合）：
 *   1. 词法召回：BM25（英文/数字按词、中文按 bigram；题干/原文依据/考点加权）
 *      + 整句短语命中加成 + 查询覆盖度惩罚；
 *   2. 向量召回：`data/rag-vectors.json` 预计算向量 + 查询在线 embedding，
 *      余弦相似度取 top 候选（缺向量文件或未配 AI_EMBEDDING_MODEL 时跳过）；
 *   3. 融合：Reciprocal Rank Fusion（k=60），词法 1.0 / 向量 1.15 权重，
 *      再做可选语义精排（0.55 词法 + 0.45 语义）。
 *
 * 引用返回「原文段落」quote（优先 evidenceText 真题句，否则从文章段落截取），
 * 答疑回答可标注 [R#]/[K#] 并直接展示原句，可回溯到 /practice/[paperId]?q=[questionId]。
 *
 * 向量预计算：node scripts/build-rag-vectors.mjs（约 2100+ 题，embedding-2 1024 维）。
 */

export type RagRef = {
  /** 引用编号，如 R1（每次检索独立编号） */
  ref: string;
  id: string;
  kind: "question";
  /** 「2021年6月 大学英语四级考试（第一套） · 第43题 · 细节题」 */
  title: string;
  paperTitle: string;
  type: string;
  number: number;
  /** 解析摘要（答案 + 依据/解析） */
  snippet: string;
  /** 原文段落 / 真题句（英文原句，供回答引用） */
  quote: string;
  score: number;
  /** 词法分 / 向量相似度（观测用） */
  lexScore: number;
  vecScore: number;
  /** 原题练习地址（/practice/[paperId]?q=[questionId]） */
  href: string;
};

export type RagStats = {
  docs: number;
  papers: number;
  avgdl: number;
  builtAt: number;
  embedding: boolean;
  vectors: number;
  mode: "bm25" | "hybrid-lexical-vector" | "hybrid-cross-rerank" | "hybrid-embedding-rerank";
};

type IndexedDoc = {
  id: string;
  paperId: string;
  paperTitle: string;
  type: string;
  number: number;
  snippet: string;
  quote: string;
  hay: string;
  tf: Map<string, number>;
  dl: number;
};

type RagIndex = {
  docs: IndexedDoc[];
  df: Map<string, number>;
  n: number;
  papers: number;
  avgdl: number;
  builtAt: number;
};

const INDEX_TTL_MS = 10 * 60 * 1000;
const VECTOR_FILE = path.join(process.cwd(), "data", "rag-vectors.json");
const RRF_K = 60;

let indexCache: RagIndex | null = null;
let building: Promise<RagIndex> | null = null;
let vectorCache: { model: string; dim: number; map: Map<string, number[]>; loadedAt: number } | null =
  null;

/** 英文停用词 + 常见中文疑问词 bigram（不承载检索信息） */
const STOP = new Set([
  "the", "and", "for", "that", "this", "with", "from", "have", "has", "had", "was", "were",
  "are", "not", "but", "you", "your", "they", "their", "its", "his", "her", "which", "what",
  "why", "how", "who", "when", "where", "than", "then", "into", "onto", "about", "after",
  "before", "because", "while", "also", "more", "most", "some", "such", "only", "other",
  "over", "under", "between", "through", "during", "without", "within", "been", "being",
  "would", "could", "should", "can", "may", "might", "will", "shall", "does", "did", "doing",
  "there", "here", "one", "two", "three", "first", "second", "paragraph", "according",
  "following", "statement", "author", "passage", "question", "answer", "choose", "word",
  "blank", "最可能", "为什么", "什么", "怎么", "哪些", "这个", "那个", "我们", "可以", "的是",
  "一下", "请问", "如何", "是否", "以及", "或者", "因为", "所以", "但是", "然后", "关于",
]);

/**
 * 切词：英文/数字按词（长度 ≥ 2、过滤停用词），中文按相邻二字 bigram。
 * 中英文混排的查询与文档用同一把尺子，避免中文整段被当成一个词。
 */
export function tokenize(text: string): string[] {
  if (!text) return [];
  const lower = text.toLowerCase();
  const out: string[] = [];
  const words = lower.match(/[a-z][a-z0-9'-]*|\d+/g) ?? [];
  for (const raw of words) {
    const w = raw.replace(/^['-]+|['-]+$/g, "");
    if (w.length >= 2 && !STOP.has(w)) out.push(w);
  }
  const zhRuns = lower.match(/[一-鿿]+/g) ?? [];
  for (const run of zhRuns) {
    if (run.length < 2) continue;
    for (let i = 0; i < run.length - 1; i++) {
      const bg = run.slice(i, i + 2);
      if (!STOP.has(bg)) out.push(bg);
    }
  }
  return out;
}

function safeJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return (JSON.parse(raw) as T) ?? fallback;
  } catch {
    return fallback;
  }
}

function flattenJsonText(raw: string | null | undefined): string {
  if (!raw) return "";
  try {
    const v = JSON.parse(raw) as unknown;
    return flattenValue(v);
  } catch {
    return raw;
  }
}

function flattenValue(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") return String(v);
  if (Array.isArray(v)) return v.map(flattenValue).join(" ");
  if (typeof v === "object") {
    return Object.entries(v as Record<string, unknown>)
      .map(([k, val]) => `${k} ${flattenValue(val)}`)
      .join(" ");
  }
  return "";
}

function normalizeForPhrase(s: string): string {
  return s.toLowerCase().replace(/\s+/g, " ").trim();
}

/** 从文章段落里截取与 evidence / 题干最贴近的一段作为「原文段落」引用 */
function pickQuote(evidence: string, stem: string, paragraphsRaw: string): string {
  const ev = evidence.trim();
  if (ev.length >= 8) return ev.replace(/\s+/g, " ").slice(0, 280);

  const paras = flattenJsonText(paragraphsRaw)
    .split(/(?<=[.!?。！？])\s+|\n+/)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => s.length >= 20);
  if (!paras.length) return "";

  const stemTokens = new Set(tokenize(stem).filter((t) => t.length >= 3 || /[a-z]{4,}/.test(t)));
  let best = paras[0];
  let bestScore = -1;
  for (const p of paras) {
    const lower = p.toLowerCase();
    let score = 0;
    for (const t of stemTokens) {
      if (lower.includes(t)) score += t.length >= 4 ? 2 : 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return best.slice(0, 280);
}

function buildDoc(row: {
  id: string;
  number: number;
  stem: string;
  options: string;
  answer: string;
  analysis: string;
  optionAnalysis: string | null;
  evidenceText: string | null;
  type: string | null;
  passage: {
    id: string;
    title: string | null;
    paragraphs: string;
    paper: { id: string; title: string; level: string; year: number | null };
  };
}): IndexedDoc {
  const optionsText = flattenJsonText(row.options);
  const optionAnalysisText = flattenJsonText(row.optionAnalysis);
  const passageText = flattenJsonText(row.passage.paragraphs).slice(0, 1500);
  const type = row.type?.trim() || "未分类";
  const paperTitle = row.passage.paper.title;
  const evidence = (row.evidenceText ?? "").trim();

  // 字段权重：考点/原文依据/题干最能代表检索意图；解析次之；全文只做背景
  const fields: [string, number][] = [
    [row.stem, 3],
    [evidence, 3.2],
    [type, 3],
    [row.analysis, 2.4],
    [optionAnalysisText, 1.5],
    [paperTitle, 1.5],
    [optionsText, 1.2],
    [row.passage.title ?? "", 1.2],
    [passageText, 0.8],
  ];

  const tf = new Map<string, number>();
  let dl = 0;
  for (const [text, weight] of fields) {
    if (!text) continue;
    const toks = tokenize(text);
    dl += toks.length;
    for (const t of toks) tf.set(t, (tf.get(t) ?? 0) + weight);
  }

  const fallback = row.analysis.replace(/\s+/g, " ").trim();
  const snippet = `答案 ${row.answer} · ${evidence ? `原文「${evidence}」` : fallback}`.slice(0, 170);
  const quote = pickQuote(evidence, row.stem, row.passage.paragraphs);

  const hay = normalizeForPhrase(
    [
      row.stem,
      optionsText,
      row.analysis,
      optionAnalysisText,
      evidence,
      type,
      paperTitle,
      row.passage.title ?? "",
      passageText,
    ].join(" "),
  ).slice(0, 6000);

  return {
    id: row.id,
    paperId: row.passage.paper.id,
    paperTitle,
    type,
    number: row.number,
    snippet,
    quote,
    hay,
    tf,
    dl: Math.max(dl, 1),
  };
}

async function buildIndex(): Promise<RagIndex> {
  // 68 套全量（含 hidden=1 的 2 套完整套卷），检索语料不按前台展示过滤
  const rows = await prisma.question.findMany({
    select: {
      id: true,
      number: true,
      stem: true,
      options: true,
      answer: true,
      analysis: true,
      optionAnalysis: true,
      evidenceText: true,
      type: true,
      passage: {
        select: {
          id: true,
          title: true,
          paragraphs: true,
          paper: { select: { id: true, title: true, level: true, year: true } },
        },
      },
    },
    take: 5000,
  });

  const docs: IndexedDoc[] = [];
  const df = new Map<string, number>();
  const papers = new Set<string>();
  let totalLen = 0;
  for (const row of rows) {
    if (!row.stem?.trim() && !row.analysis?.trim()) continue;
    const doc = buildDoc(row);
    docs.push(doc);
    papers.add(doc.paperId);
    totalLen += doc.dl;
    for (const term of doc.tf.keys()) df.set(term, (df.get(term) ?? 0) + 1);
  }
  return {
    docs,
    df,
    n: docs.length,
    papers: papers.size,
    avgdl: docs.length ? totalLen / docs.length : 1,
    builtAt: Date.now(),
  };
}

async function getIndex(): Promise<RagIndex> {
  if (indexCache && Date.now() - indexCache.builtAt < INDEX_TTL_MS) return indexCache;
  if (!building) {
    building = buildIndex()
      .then((idx) => {
        indexCache = idx;
        return idx;
      })
      .finally(() => {
        building = null;
      });
  }
  try {
    return await building;
  } catch (err) {
    // 重建失败但手里还有旧索引时先用旧索引，不让检索整个挂掉
    if (indexCache) return indexCache;
    throw err;
  }
}

type Scored = {
  doc: IndexedDoc;
  score: number;
  lexScore: number;
  vecScore: number;
};

function scoreDoc(
  doc: IndexedDoc,
  qTerms: string[],
  df: Map<string, number>,
  n: number,
  avgdl: number,
  qPhrase: string,
): number {
  const k1 = 1.4;
  const b = 0.6;
  let score = 0;
  let matched = 0;
  for (const term of qTerms) {
    const tf = doc.tf.get(term) ?? 0;
    if (tf <= 0) continue;
    const dfv = df.get(term) ?? 1;
    const idf = Math.log(1 + (n - dfv + 0.5) / (dfv + 0.5));
    score += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * doc.dl) / avgdl)));
    matched++;
  }
  if (matched === 0) return 0;
  // 查询里更多词被命中，说明更贴题；只命中一个常见词的结果要压下去
  const coverage = matched / qTerms.length;
  score *= 0.5 + 0.5 * coverage;
  // 整句（或整段中文）原样出现时额外加分：比散词命中更可信
  if (qPhrase.length >= 2 && qPhrase.length <= 40 && doc.hay.includes(qPhrase)) {
    score = score * 1.45 + 2;
  }
  return score;
}

/* ---------------- embedding：在线请求 + 磁盘预计算向量 ---------------- */

const embeddingCache = new Map<string, number[]>();
const embeddingKey = (id: string, model: string) => `${model}::${id}`;

async function embedRequest(inputs: string[], model: string): Promise<number[][] | null> {
  const cfg = aiConfig();
  if (!cfg.enabled) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(`${cfg.baseUrl}/embeddings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({ model, input: inputs }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      data?: { index?: number; embedding?: number[] }[];
    };
    const rows = json.data ?? [];
    if (rows.length !== inputs.length) return null;
    const sorted = [...rows].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
    const vecs = sorted.map((r) => r.embedding ?? []);
    return vecs.every((v) => Array.isArray(v) && v.length > 0) ? vecs : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function cosine(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (!len) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na > 0 && nb > 0 ? dot / Math.sqrt(na * nb) : 0;
}

function loadVectorStore(model: string): Map<string, number[]> {
  if (vectorCache && vectorCache.model === model && Date.now() - vectorCache.loadedAt < INDEX_TTL_MS) {
    return vectorCache.map;
  }
  const map = new Map<string, number[]>();
  let dim = 0;
  try {
    const raw = JSON.parse(fs.readFileSync(VECTOR_FILE, "utf8")) as {
      model?: string;
      dim?: number;
      docs?: Record<string, number[]>;
    };
    if (raw.model === model && raw.docs) {
      for (const [id, vec] of Object.entries(raw.docs)) {
        if (Array.isArray(vec) && vec.length > 0) {
          map.set(id, vec);
          dim = vec.length;
        }
      }
    }
  } catch {
    // 预计算向量缺失：混合检索自动退回词法 + 在线精排
  }
  vectorCache = { model, dim, map, loadedAt: Date.now() };
  return map;
}

/** 词法 top 与向量 top 做 RRF 融合；无向量时只返回词法序 */
function fuseRrf(lexList: Scored[], vecList: Scored[], vecWeight = 1.15): Scored[] {
  if (!vecList.length) return lexList;
  const byId = new Map<string, Scored>();
  for (const x of [...lexList, ...vecList]) {
    const prev = byId.get(x.doc.id);
    if (!prev) {
      byId.set(x.doc.id, { ...x });
    } else {
      byId.set(x.doc.id, {
        doc: x.doc,
        score: prev.score,
        lexScore: Math.max(prev.lexScore, x.lexScore),
        vecScore: Math.max(prev.vecScore, x.vecScore),
      });
    }
  }
  const rrf = new Map<string, number>();
  lexList.forEach((x, rank) => {
    rrf.set(x.doc.id, (rrf.get(x.doc.id) ?? 0) + 1 / (RRF_K + rank + 1));
  });
  vecList.forEach((x, rank) => {
    rrf.set(x.doc.id, (rrf.get(x.doc.id) ?? 0) + vecWeight / (RRF_K + rank + 1));
  });
  const fused = [...byId.values()]
    .map((x) => ({ ...x, score: rrf.get(x.doc.id) ?? 0 }))
    .sort((a, b) => b.score - a.score);
  // 把 RRF 分数拉回 BM25 量纲，保证 minScore（如 9）在有无向量时语义一致
  const maxRrf = Math.max(...fused.map((x) => x.score), 1e-6);
  const maxLex = Math.max(...lexList.map((x) => x.lexScore), 1);
  const scale = maxLex / maxRrf;
  return fused.map((x) => ({ ...x, score: x.score * scale }));
}

/** 向量召回：对全库预计算向量做余弦 top-N（2k 级暴力检索足够快） */
function vectorRecall(
  qVec: number[],
  docs: IndexedDoc[],
  vecMap: Map<string, number[]>,
  topN: number,
): Scored[] {
  const out: Scored[] = [];
  for (const doc of docs) {
    const vec = vecMap.get(doc.id);
    if (!vec) continue;
    const sim = cosine(qVec, vec);
    if (sim <= 0) continue;
    out.push({ doc, score: sim, lexScore: 0, vecScore: sim });
  }
  out.sort((a, b) => b.score - a.score);
  return out.slice(0, topN);
}

/** 配置了 AI_EMBEDDING_MODEL 时，对融合后的候选做一次语义精排 */
async function rerankWithEmbeddings(query: string, pool: Scored[]): Promise<Scored[] | null> {
  const model = process.env.AI_EMBEDDING_MODEL?.trim();
  if (!model || pool.length < 2) return null;
  try {
    const qVecs = await embedRequest([query], model);
    if (!qVecs?.[0]?.length) return null;
    const qVec = qVecs[0];

    const missing = pool.filter((x) => !embeddingCache.has(embeddingKey(x.doc.id, model)));
    if (missing.length) {
      const texts = missing.map(
        (x) => `${x.doc.paperTitle} ${x.doc.type} ${x.doc.quote || x.doc.hay.slice(0, 400)}`,
      );
      const vecs = await embedRequest(texts, model);
      if (!vecs || vecs.length !== missing.length) return null;
      if (embeddingCache.size > 6000) embeddingCache.clear();
      missing.forEach((x, i) => embeddingCache.set(embeddingKey(x.doc.id, model), vecs[i]));
    }

    const maxLex = Math.max(...pool.map((x) => x.lexScore || x.score), 1);
    return pool
      .map((x) => {
        const lex = (x.lexScore || x.score) / maxLex;
        const vec = embeddingCache.get(embeddingKey(x.doc.id, model));
        const sem = vec ? Math.max(0, cosine(qVec, vec)) : x.vecScore;
        return {
          doc: x.doc,
          score: (lex * 0.55 + sem * 0.45) * maxLex,
          lexScore: x.lexScore,
          vecScore: Math.max(x.vecScore, sem),
        };
      })
      .sort((a, b) => b.score - a.score);
  } catch {
    return null;
  }
}

/* ---------------- Cross-encoder 风格特征重排（不依赖外部模型） ---------------- */

/**
 * 查询-文档对的交叉打分（pointwise，类 cross-encoder 的特征版）。
 *
 * 为什么不直接上神经 cross-encoder：需要额外模型服务与 GPU，部署成本高且
 * 评测不可复现。这里用一组确定性交叉特征模拟「把 query 和 doc 拼在一起看」
 * 的判定，比 RRF 的「各排各的再融合」多看了 query-doc 交互：
 *   - 原文短语命中（查询归一化后整段出现在文档里，最强信号）
 *   - 稀有词覆盖（IDF 加权，罕见词命中比常见词值钱）
 *   - 词距窗口（查询词在文档里挨得越近越像「同一句话在讲这件事」）
 *   - 证据句命中（quote 是真题依据句，命中即答案依据直接相关）
 *   - 题型/卷名命中（问「细节题」时该题型的卡更该排前面）
 * 纯函数，同输入同输出，单测直接打它。
 */
export function crossEncoderScore(
  query: string,
  doc: { paperTitle: string; type: string; quote: string; hay: string },
  idf: Map<string, number> = new Map(),
): number {
  const qNorm = normalizeForPhrase(query);
  const qTerms = [...new Set(tokenize(query))];
  if (!qTerms.length) return 0;

  const hay = (doc.hay || "").toLowerCase();
  const quote = (doc.quote || "").toLowerCase();
  const title = `${doc.paperTitle} ${doc.type}`.toLowerCase();
  const hayNorm = normalizeForPhrase(doc.hay || "");
  const quoteNorm = normalizeForPhrase(doc.quote || "");

  let score = 0;

  // 1) 原文短语命中：最强信号（10 字以上才认，避免短词误触）
  if (qNorm.length >= 10) {
    if (hayNorm.includes(qNorm)) score += 3.0;
    else if (quoteNorm.includes(qNorm)) score += 2.2;
  }

  // 2) IDF 加权覆盖率：稀有词比常见词值钱
  let idfHit = 0;
  let idfAll = 0;
  for (const t of qTerms) {
    const w = idf.get(t) ?? 1.5;
    idfAll += w;
    if (hay.includes(t)) idfHit += w;
  }
  const coverage = idfAll > 0 ? idfHit / idfAll : 0;
  score += coverage * 2.4;

  // 3) 词距窗口：查询词在文档里共现窗口越小越像同一件事
  const positions: number[][] = [];
  for (const t of qTerms) {
    const idx: number[] = [];
    let from = 0;
    while (idx.length < 4) {
      const at = hay.indexOf(t, from);
      if (at < 0) break;
      idx.push(at);
      from = at + t.length;
    }
    if (idx.length) positions.push(idx);
  }
  if (positions.length >= 2) {
    // 取每个词的最近共现窗口（贪心：从前往后贴）
    let window = Infinity;
    const cursors = positions.map((p) => 0);
    for (let guard = 0; guard < 200; guard += 1) {
      const mins = positions.map((p, i) => p[cursors[i]]).filter((v) => Number.isFinite(v));
      const maxs = positions.map((p, i) => p[cursors[i]]).filter((v) => Number.isFinite(v));
      if (mins.length < 2) break;
      const lo = Math.min(...mins);
      const hi = Math.max(...maxs);
      window = Math.min(window, hi - lo);
      // 移动最小位置的那个游标
      let minI = -1;
      let minV = Infinity;
      for (let i = 0; i < positions.length; i += 1) {
        const v = positions[i][cursors[i]];
        if (Number.isFinite(v) && v < minV) {
          minV = v;
          minI = i;
        }
      }
      if (minI < 0) break;
      if (cursors[minI] + 1 < positions[minI].length) cursors[minI] += 1;
      else break;
    }
    if (Number.isFinite(window)) {
      // 窗口 30 字内记满分，500 字线性衰减
      const prox = window <= 30 ? 1 : Math.max(0, 1 - (window - 30) / 470);
      score += prox * 1.2;
    }
  }

  // 4) 证据句命中：quote 是真题依据句，命中直接加分
  const quoteHits = qTerms.filter((t) => quote.includes(t)).length;
  score += (quoteHits / qTerms.length) * 1.1;

  // 5) 题型 / 卷名命中：问「细节题」时该题型卡优先
  const titleHits = qTerms.filter((t) => title.includes(t)).length;
  score += Math.min(1, titleHits / 2) * 0.6;

  return score;
}

/**
 * 对融合候选做 cross-encoder 重排：把交叉分与 RRF 分归一化后加权合并。
 * 权重固定（交叉 0.55 / 召回 0.45），确定性 —— 同输入同输出。
 */
export function crossRerank(query: string, pool: Scored[], idf: Map<string, number>): Scored[] {
  if (pool.length < 2) return pool;
  const cross = pool.map((x) => crossEncoderScore(query, x.doc, idf));
  const maxCross = Math.max(...cross, 1e-6);
  const maxRecall = Math.max(...pool.map((x) => x.score), 1e-6);
  return pool
    .map((x, i) => ({
      ...x,
      score: (cross[i] / maxCross) * 0.55 * maxRecall + (x.score / maxRecall) * 0.45 * maxRecall,
    }))
    .sort((a, b) => b.score - a.score);
}

/* ---------------- 对外接口 ---------------- */

export type RetrieveOptions = {
  topK?: number;
  excludeIds?: string[];
  /** 低于该分数的候选不返回（默认 0，由调用方按场景设置） */
  minScore?: number;
  /** 显式关闭语义精排（默认遵循 AI_EMBEDDING_MODEL 配置） */
  rerank?: boolean;
  /** 引用编号前缀：页面预注入用 R，工具内检索用 K，避免同屏两批引用撞号 */
  refPrefix?: string;
};

/** 从真题知识库检索与 query 最相关的题目解析卡片，返回带 [R#] 编号与原文段落的引用 */
export async function retrieveKnowledge(query: string, opts: RetrieveOptions = {}): Promise<RagRef[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const qTerms = [...new Set(tokenize(q))];
  if (!qTerms.length) return [];
  const idx = await getIndex();
  const exclude = new Set(opts.excludeIds ?? []);
  const qPhrase = normalizeForPhrase(q).slice(0, 40);

  // 词法召回
  const lexScored: Scored[] = [];
  for (const doc of idx.docs) {
    if (exclude.has(doc.id)) continue;
    const s = scoreDoc(doc, qTerms, idx.df, idx.n, idx.avgdl, qPhrase);
    if (s > 0) lexScored.push({ doc, score: s, lexScore: s, vecScore: 0 });
  }
  lexScored.sort((a, b) => b.score - a.score);
  const lexTop = lexScored.slice(0, 48);

  // 向量召回（预计算向量优先；查询侧在线 embedding）
  const model = process.env.AI_EMBEDDING_MODEL?.trim();
  let pool = lexTop;
  let vecHits = 0;
  if (model) {
    const vecMap = loadVectorStore(model);
    if (vecMap.size > 0) {
      const qVecs = await embedRequest([q], model);
      if (qVecs?.[0]?.length) {
        const vecList = vectorRecall(qVecs[0], idx.docs, vecMap, 48).filter((x) => !exclude.has(x.doc.id));
        vecHits = vecList.length;
        pool = fuseRrf(lexTop, vecList);
      }
    }
  }

  let fused = pool.slice(0, 24);
  // Cross-encoder 特征重排：不依赖外部模型，RRF 后必跑（query-doc 交互打分）
  if (opts.rerank !== false && fused.length >= 2) {
    fused = crossRerank(q, fused, idx.df);
  }
  // 配置了 embedding 时再叠一层语义精排（可与交叉重排互补）
  if (opts.rerank !== false && model) {
    const reranked = await rerankWithEmbeddings(q, fused);
    if (reranked) fused = reranked;
  }

  const topK = Math.min(Math.max(Math.floor(opts.topK ?? 4), 1), 8);
  const minScore = opts.minScore ?? 0;
  return fused
    .filter((x) => x.score >= minScore)
    .slice(0, topK)
    .map((x, i) => ({
      ref: `${opts.refPrefix ?? "R"}${i + 1}`,
      id: x.doc.id,
      kind: "question" as const,
      title: `${x.doc.paperTitle} · 第${x.doc.number}题 · ${x.doc.type}`,
      paperTitle: x.doc.paperTitle,
      type: x.doc.type,
      number: x.doc.number,
      snippet: x.doc.snippet,
      quote: x.doc.quote,
      score: Math.round(x.score * 1000) / 1000,
      lexScore: Math.round(x.lexScore * 100) / 100,
      vecScore: Math.round(x.vecScore * 1000) / 1000,
      href: `/practice/${x.doc.paperId}?q=${x.doc.id}`,
    }));
}

/** 把检索结果格式化成注入 system prompt 的「可引用资料」段落（含原文段落） */
export function formatRagContext(refs: RagRef[]): string {
  if (!refs.length) return "";
  const lines = ["【可引用资料｜来自站内真题解析知识库 · 含原文段落】"];
  for (const r of refs) {
    lines.push(`[${r.ref}] ${r.title}（考点：${r.type}）`);
    if (r.quote) lines.push(`　原文段落：${r.quote.replace(/\s+/g, " ").slice(0, 220)}`);
    if (r.snippet) lines.push(`　解析摘要：${r.snippet.replace(/\s+/g, " ").slice(0, 180)}`);
    lines.push(`　回溯：${r.href}`);
  }
  lines.push(
    "用法：引用上面某条资料时，在对应句子末尾标注它的编号（如 [R1]）；涉及原文证据时优先复述「原文段落」里的句子并标注编号；没用到的不要标注。资料是真题参考，不是该学生本人的作答记录。",
  );
  return lines.join("\n");
}

/** 当前索引与检索模式（给接口/管理端观测用） */
export async function ragStats(): Promise<RagStats> {
  const idx = await getIndex();
  const model = process.env.AI_EMBEDDING_MODEL?.trim();
  const embedding = Boolean(model);
  let vectors = 0;
  if (model) {
    try {
      vectors = loadVectorStore(model).size;
    } catch {
      vectors = 0;
    }
  }
  // cross-encoder 特征重排恒开（不依赖 embedding），所以纯词法场景也带重排
  const mode: RagStats["mode"] = !embedding
    ? "hybrid-cross-rerank"
    : vectors > 0
      ? "hybrid-embedding-rerank"
      : "hybrid-cross-rerank";
  return {
    docs: idx.n,
    papers: idx.papers,
    avgdl: Math.round(idx.avgdl),
    builtAt: idx.builtAt,
    embedding,
    vectors,
    mode,
  };
}
