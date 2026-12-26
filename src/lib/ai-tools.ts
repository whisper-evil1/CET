import { prisma } from "@/lib/prisma";
import { loadProfileInsights, loadTypeCells } from "@/lib/insights";
import { loadVocabAnalytics } from "@/lib/vocab-analytics";
import { buildStudyPlan } from "@/lib/study-plan";
import { getUserMistakes } from "@/lib/mistakes";
import { retrieveKnowledge } from "@/lib/rag";
import { githubSearch, webSearch, type ExternalSource } from "@/lib/web-search";

/**
 * Agent 工具注册表（Function Calling 与 MCP 共用同一套实现）。
 *
 * 每个工具只读、只取当前登录用户自己的数据（真题知识库除外，属于公共内容），
 * 返回结构化 JSON + 一句给人看的结果摘要。三个入口共用：
 *   1. /api/ai/assistant —— 模型自主决定调用哪个工具（OpenAI 兼容 tools 协议）；
 *   2. /api/mcp —— 以 MCP（JSON-RPC 2.0）暴露同一组工具给外部客户端；
 *   3. 本地降级 —— 模型不可用时直接按工具结果拼结论，不白屏。
 */

export type AgentTool = {
  name: string;
  description: string;
  /** JSON Schema（OpenAI tools.function.parameters 与 MCP inputSchema 同构） */
  parameters: Record<string, unknown>;
  run: (userId: string, args: Record<string, unknown>) => Promise<{ summary: string; data: unknown }>;
};

export type ToolRunResult = {
  ok: boolean;
  name: string;
  summary: string;
  data: unknown;
  ms: number;
};

function strArg(args: Record<string, unknown>, key: string): string {
  const v = args[key];
  return typeof v === "string" ? v.trim() : "";
}

function intArg(
  args: Record<string, unknown>,
  key: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const n = Number(args[key]);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(Math.floor(n), min), max);
}

function parseDefinitions(raw: string): { pos: string; zh: string }[] {
  try {
    const v = JSON.parse(raw) as unknown;
    if (Array.isArray(v)) {
      return v
        .map((item) => {
          if (!item || typeof item !== "object") return null;
          const o = item as { pos?: unknown; zh?: unknown };
          const pos = typeof o.pos === "string" ? o.pos : "";
          const zh = typeof o.zh === "string" ? o.zh : "";
          return pos || zh ? { pos, zh } : null;
        })
        .filter((x): x is { pos: string; zh: string } => x !== null);
    }
  } catch {
    /* 非法 JSON 时按原文返回 */
  }
  return [];
}

function defsText(defs: { pos: string; zh: string }[], fallback: string): string {
  const joined = defs
    .slice(0, 2)
    .map((d) => `${d.pos ? `${d.pos} ` : ""}${d.zh}`.trim())
    .filter(Boolean)
    .join("；");
  return joined || fallback.slice(0, 80);
}

function pct(n: number): string {
  return Number.isFinite(n) ? `${Math.round(n)}%` : "—";
}

export const AGENT_TOOLS: AgentTool[] = [
  {
    name: "search_knowledge",
    description:
      "检索站内真题解析知识库（68 套真题、2100+ 题的题干/选项/解析/选项分析与原文依据）。当需要举例题、找同类题型的原文依据、解释知识点或题型方法时调用。返回带编号（K1、K2…）的引用卡片，回答引用时标注对应编号。",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "检索问题或关键词，中英文均可，例如「推断题 原文依据」「volunteers are not paid」",
        },
        topK: {
          type: "integer",
          description: "返回条数，1–6，默认 3",
          minimum: 1,
          maximum: 6,
          default: 3,
        },
      },
      required: ["query"],
      additionalProperties: false,
    },
    run: async (_userId, args) => {
      const query = strArg(args, "query").slice(0, 200);
      if (query.length < 2) throw new Error("query 至少要 2 个字符");
      const topK = intArg(args, "topK", 3, 1, 6);
      const refs = await retrieveKnowledge(query, { topK, refPrefix: "K" });
      return {
        summary: refs.length
          ? `命中 ${refs.length} 条：${refs[0].title}${refs.length > 1 ? " 等" : ""}`
          : "知识库没有命中的题目解析",
        data: {
          query,
          refs: refs.map((r) => ({
            ref: r.ref,
            title: r.title,
            type: r.type,
            snippet: r.snippet,
            quote: r.quote,
            score: r.score,
            href: r.href,
          })),
        },
      };
    },
  },
  {
    name: "web_search",
    description:
      "联网搜索实时信息与外部资料（考试时间、报名通知、政策变化、新闻资讯、外部学习资料等）。站内真题知识库没有的时效内容必须调用它，不要凭记忆回答。返回带编号（W1、W2…）的网页来源（标题/链接/摘要），回答引用时标注 [W#]，并提醒以官方通知为准。",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "检索关键词或问题，中英文均可，例如「2026年12月四六级考试时间」",
        },
        topK: {
          type: "integer",
          description: "返回条数，1–6，默认 4",
          minimum: 1,
          maximum: 6,
          default: 4,
        },
      },
      required: ["query"],
      additionalProperties: false,
    },
    run: async (_userId, args) => {
      const query = strArg(args, "query").slice(0, 200);
      if (query.length < 2) throw new Error("query 至少要 2 个字符");
      const topK = intArg(args, "topK", 4, 1, 6);
      const res = await webSearch(query, { topK });
      return {
        summary: res.results.length
          ? `联网搜索（${res.provider}）命中 ${res.results.length} 条：${res.results[0].title}`
          : `联网搜索（${res.provider}）没有返回结果`,
        data: {
          query,
          provider: res.provider,
          results: res.results.map((r) => ({
            ref: r.ref,
            source: "web" as const,
            title: r.title,
            url: r.url,
            snippet: r.snippet,
          })),
        },
      };
    },
  },
  {
    name: "github_search",
    description:
      "搜索 GitHub 上的开源仓库或代码文件，用于找四六级真题/词库/数据集、学习工具与开源实现参考。返回带编号（G1、G2…）的结果（名称/链接/简介/star 数），回答引用时标注 [G#]。一次只发一个查询，多个主题用空格合并关键词（如「四六级 真题 词库」），不要拆成多次调用；匿名每分钟仅 10 次，代码搜索需要服务端配置 GITHUB_TOKEN。",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "GitHub 搜索关键词，例如「四六级 真题」「CET6 vocabulary」",
        },
        topK: {
          type: "integer",
          description: "返回条数，1–6，默认 4",
          minimum: 1,
          maximum: 6,
          default: 4,
        },
        kind: {
          type: "string",
          enum: ["repositories", "code"],
          description: "搜仓库（默认）或代码文件；code 需要 GITHUB_TOKEN",
          default: "repositories",
        },
      },
      required: ["query"],
      additionalProperties: false,
    },
    run: async (_userId, args) => {
      const query = strArg(args, "query").slice(0, 200);
      if (query.length < 2) throw new Error("query 至少要 2 个字符");
      const topK = intArg(args, "topK", 4, 1, 6);
      const kind = strArg(args, "kind") === "code" ? "code" : "repositories";
      const res = await githubSearch(query, { topK, kind });
      return {
        summary: res.results.length
          ? `GitHub 命中 ${res.results.length} 个${kind === "code" ? "代码文件" : "仓库"}：${res.results[0].title}`
          : "GitHub 搜索没有返回结果",
        data: {
          query,
          kind,
          results: res.results.map((r) => ({
            ref: r.ref,
            source: "github" as const,
            title: r.title,
            url: r.url,
            snippet: r.snippet,
            stars: r.meta?.stars ?? null,
          })),
        },
      };
    },
  },
  {
    name: "get_study_overview",
    description:
      "读取当前学生的答题总览：累计作答、答对、正确率、连续学习和近 30 天活跃天数，以及各题型正确率（含样本不足的提醒）。回答「我现在水平如何/最该补什么」前先调用它。",
    parameters: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    run: async (userId) => {
      const p = await loadProfileInsights(userId);
      const weak = [...p.byType]
        .filter((t) => t.answered > 0)
        .sort((a, b) => a.accuracy - b.accuracy)
        .slice(0, 3)
        .map((t) => ({
          type: t.type,
          accuracy: t.accuracy,
          correct: t.correct,
          answered: t.answered,
          thin: t.answered < 5,
        }));
      return {
        summary:
          p.answered > 0
            ? `已作答 ${p.answered} 题 · 正确率 ${pct(p.accuracy)} · 连续学习 ${p.streakDays} 天 · 近 30 天活跃 ${p.activeDays30} 天${
                weak[0] ? ` · 最弱题型「${weak[0].type}」${pct(weak[0].accuracy)}` : ""
              }`
            : `还没有作答记录 · 词库 ${p.vocabTotal} 词（已掌握 ${p.vocabMastered}）`,
        data: {
          answered: p.answered,
          correct: p.correct,
          accuracy: p.accuracy,
          streakDays: p.streakDays,
          activeDays30: p.activeDays30,
          lastAt: p.lastAt,
          last30: p.last30,
          vocabTotal: p.vocabTotal,
          vocabMastered: p.vocabMastered,
          weakTypes: weak,
          byLevel: p.byLevel.slice(0, 4),
          choiceTraps: p.choiceTraps.slice(0, 3),
        },
      };
    },
  },
  {
    name: "get_weak_types",
    description:
      "按题型返回作答样本与正确率，定位最薄弱的题型（默认按正确率升序取前 4 类）。适合回答「哪种题型最拖后腿」「先练什么题型」。",
    parameters: {
      type: "object",
      properties: {
        limit: { type: "integer", description: "返回几个最弱题型，1–8，默认 4", minimum: 1, maximum: 8, default: 4 },
        minSample: {
          type: "integer",
          description: "只统计作答数 ≥ 该值的题型，0–50，默认 5；填 0 表示连同样本不足的一起看",
          minimum: 0,
          maximum: 50,
          default: 5,
        },
      },
      additionalProperties: false,
    },
    run: async (userId, args) => {
      const limit = intArg(args, "limit", 4, 1, 8);
      const minSample = intArg(args, "minSample", 5, 0, 50);
      const cells = await loadTypeCells(userId);
      const qualified = cells.filter((c) => c.answered >= minSample && c.answered > 0);
      const picked = [...qualified].sort((a, b) => a.accuracy - b.accuracy).slice(0, limit);
      const thinCount = cells.filter((c) => c.answered > 0 && c.answered < 5).length;
      return {
        summary: picked.length
          ? `最弱 ${picked.length} 类：${picked
              .map((c) => `${c.type} ${pct(c.accuracy)}（${c.correct}/${c.answered}）`)
              .join("、")}${thinCount ? `；另有 ${thinCount} 类样本不足 5 题` : ""}`
          : cells.length === 0
            ? "还没有作答记录，无法按题型统计"
            : `暂无作答 ≥ ${minSample} 题的题型（当前共 ${cells.length} 类，样本都不足）`,
        data: {
          minSample,
          types: picked.map((c) => ({
            type: c.type,
            answered: c.answered,
            correct: c.correct,
            wrong: c.wrong,
            accuracy: c.accuracy,
          })),
          thinTypeCount: thinCount,
        },
      };
    },
  },
  {
    name: "get_mistake_stats",
    description:
      "读取错题本统计：错题总数、错得最多的题型、最容易误选的选项、出错最多的卷子，以及累计作答与正确率。回答错题诊断、失分原因时调用。",
    parameters: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    run: async (userId) => {
      const { summary: ms } = await getUserMistakes(userId);
      const topType = ms.byType[0];
      const topChoice = ms.byWrongChoice[0];
      const topPaper = ms.byPaper[0];
      const bits = [
        topType ? `错得最多：${topType.type}（${topType.count} 道）` : "",
        topChoice ? `最易误选 选项 ${topChoice.choice}（${topChoice.count} 次）` : "",
        topPaper ? `出错最多《${topPaper.title}》（${topPaper.wrongCount} 道）` : "",
      ].filter(Boolean);
      return {
        summary: ms.wrongCount > 0
          ? `错题 ${ms.wrongCount} 道 / 已作答 ${ms.answeredCount} 题（正确率 ${pct(ms.accuracy)}）· ${bits.join(" · ")}`
          : `目前没有错题（已作答 ${ms.answeredCount} 题，正确率 ${pct(ms.accuracy)}）`,
        data: {
          wrongCount: ms.wrongCount,
          answeredCount: ms.answeredCount,
          correctCount: ms.correctCount,
          accuracy: ms.accuracy,
          byType: ms.byType.slice(0, 5),
          byWrongChoice: ms.byWrongChoice.slice(0, 4),
          byPaper: ms.byPaper.slice(0, 3),
        },
      };
    },
  },
  {
    name: "get_due_vocab",
    description:
      "读取词库与复习计划数据：词库总量、已掌握/学习中/未开始、今日待复习、近 7 日正确率、未来 7 天每日到期词数、最易遗忘的词。回答单词复习怎么安排时调用。",
    parameters: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    run: async (userId) => {
      const a = await loadVocabAnalytics(userId);
      const t = a.totals;
      const forecastTotal = a.forecast.reduce((s, d) => s + d.count, 0);
      const busiest = [...a.forecast].sort((x, y) => y.count - x.count)[0];
      const busiestDay = busiest && busiest.count > 0 ? busiest : null;
      const hardest = a.hardest.slice(0, 4).map((w) => ({
        word: w.word,
        lapses: w.lapses,
        reviewCount: w.reviewCount,
        status: w.status,
      }));
      return {
        summary:
          t.total === 0
            ? "词库还是空的"
            : `词库 ${t.total} 词 · 已掌握 ${t.mastered}（${pct(t.total ? (t.mastered / t.total) * 100 : 0)}）· 今日待复习 ${t.dueToday} · 近7日正确率 ${
                t.accuracy7d == null ? "暂无记录" : `${t.accuracy7d}%`
              } · 未来7天到期 ${forecastTotal} 词${busiestDay ? `（${busiestDay.label} 最多 ${busiestDay.count} 词）` : ""}${
                hardest[0] ? ` · 最易忘 ${hardest.slice(0, 2).map((w) => w.word).join("、")}` : ""
              }`,
        data: {
          totals: t,
          forecast: a.forecast,
          forecastTotal,
          hardest,
        },
      };
    },
  },
  {
    name: "build_study_plan",
    description:
      "按当前作答与词库数据生成 N 天学习计划：每日词数、每日题量、优先任务与依据。任务量由系统算好，回答时只能解释不能改数。",
    parameters: {
      type: "object",
      properties: {
        days: { type: "integer", description: "计划周期（天），1–90，默认 30", minimum: 1, maximum: 90, default: 30 },
      },
      additionalProperties: false,
    },
    run: async (userId, args) => {
      const days = intArg(args, "days", 30, 1, 90);
      const [profile, vocab] = await Promise.all([loadProfileInsights(userId), loadVocabAnalytics(userId)]);
      const plan = buildStudyPlan(profile, vocab, days);
      return {
        summary: plan.dataReady
          ? `未来 ${days} 天：每天 ${plan.dailyVocab} 词 / ${plan.dailyQuestions} 题 · ${plan.tasks.length} 项任务 · ${
              plan.atFloor ? "已按最低量起步" : "按剩余量摊派"
            }`
          : "作答与词库记录都还太少，暂时排不出配比",
        data: {
          days,
          dailyVocab: plan.dailyVocab,
          dailyQuestions: plan.dailyQuestions,
          dataReady: plan.dataReady,
          atFloor: plan.atFloor,
          focusTypes: plan.focusTypes,
          thinTypes: plan.thinTypes,
          tasks: plan.tasks.map((task) => ({
            title: task.title,
            detail: task.detail,
            amount: task.amount,
            unit: task.unit,
            priority: task.priority,
            reason: task.reason,
            href: task.href,
          })),
          rationale: plan.rationale,
        },
      };
    },
  },
  {
    name: "lookup_word",
    description:
      "查单词：先查当前学生的生词本（释义、音标、学习状态、复习次数），没有则查站内词典缓存。回答单词释义、辨析时调用。",
    parameters: {
      type: "object",
      properties: {
        word: { type: "string", description: "要查的英文单词，例如 abandon" },
      },
      required: ["word"],
      additionalProperties: false,
    },
    run: async (userId, args) => {
      const word = strArg(args, "word").replace(/[^a-zA-Z'-]/g, "").slice(0, 40);
      if (!word) throw new Error("word 不能为空");
      const low = word.toLowerCase();
      const candidates = await prisma.vocabWord.findMany({
        where: { userId, word: { contains: word } },
        select: {
          word: true,
          phonetic: true,
          definitions: true,
          status: true,
          reviewCount: true,
          lapses: true,
          dueAt: true,
        },
        take: 20,
      });
      const mine = candidates.find((c) => c.word.toLowerCase() === low);
      if (mine) {
        const defs = parseDefinitions(mine.definitions);
        return {
          summary: `生词本里有「${mine.word}」：${defsText(defs, mine.definitions)}${
            mine.phonetic ? ` /${mine.phonetic}/` : ""
          }（${mine.status === "mastered" ? "已掌握" : "学习中"} · 复习 ${mine.reviewCount} 次 · 遗忘 ${mine.lapses} 次）`,
          data: {
            word: mine.word,
            found: "vocab",
            phonetic: mine.phonetic,
            definitions: defs.length ? defs : mine.definitions,
            status: mine.status,
            reviewCount: mine.reviewCount,
            lapses: mine.lapses,
            dueAt: mine.dueAt,
          },
        };
      }
      const dict =
        (await prisma.dictionaryEntry.findUnique({
          where: { word: low },
          select: { word: true, phonetic: true, definitions: true },
        })) ??
        (await prisma.dictionaryEntry.findFirst({
          where: { word: { equals: word } },
          select: { word: true, phonetic: true, definitions: true },
        }));
      if (dict) {
        const defs = parseDefinitions(dict.definitions);
        return {
          summary: `词典里有「${dict.word}」：${defsText(defs, dict.definitions)}${
            dict.phonetic ? ` /${dict.phonetic}/` : ""
          }（不在你的生词本里）`,
          data: {
            word: dict.word,
            found: "dictionary",
            phonetic: dict.phonetic,
            definitions: defs.length ? defs : dict.definitions,
          },
        };
      }
      return {
        summary: `生词本和站内词典都没有「${word}」的释义`,
        data: { word, found: null },
      };
    },
  },
];

/** 从工具返回数据里提取可点击的外部来源（web_search / github_search），供前端展示引用列表 */
export function extractToolSources(
  data: unknown,
): Pick<ExternalSource, "ref" | "source" | "title" | "url" | "snippet">[] {
  if (!data || typeof data !== "object") return [];
  const rows = (data as { results?: unknown }).results;
  if (!Array.isArray(rows)) return [];
  const out: Pick<ExternalSource, "ref" | "source" | "title" | "url" | "snippet">[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    const ref = typeof r.ref === "string" ? r.ref : "";
    const source = r.source === "github" ? "github" : r.source === "web" ? "web" : null;
    const title = typeof r.title === "string" ? r.title : "";
    const url = typeof r.url === "string" ? r.url : "";
    const snippet = typeof r.snippet === "string" ? r.snippet : "";
    if (!ref || !source || !title || !/^https?:\/\//i.test(url)) continue;
    out.push({ ref, source, title, url, snippet });
  }
  return out;
}

export function getToolByName(name: string): AgentTool | undefined {
  return AGENT_TOOLS.find((t) => t.name === name);
}

/** OpenAI 兼容 tools 参数（function calling）；tools 缺省用全局注册表 */
export function openAiToolDefs(tools: AgentTool[] = AGENT_TOOLS): {
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
}[] {
  return tools.map((t) => ({
    type: "function" as const,
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    },
  }));
}

/** MCP tools/list 返回格式 */
export function mcpToolDefs(): {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}[] {
  return AGENT_TOOLS.map((t) => ({
    name: t.name,
    description: t.description,
    inputSchema: t.parameters,
  }));
}

/** 执行一个工具：永不抛出，失败也返回结构化结果（ok=false），供模型/调用方继续 */
export async function executeTool(
  name: string,
  userId: string,
  rawArgs?: unknown,
  tools: AgentTool[] = AGENT_TOOLS,
): Promise<ToolRunResult> {
  const started = performance.now();
  const tool = tools.find((t) => t.name === name);
  if (!tool) {
    return {
      ok: false,
      name,
      summary: `未知工具：${name}`,
      data: null,
      ms: Math.round(performance.now() - started),
    };
  }
  const args =
    rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs)
      ? (rawArgs as Record<string, unknown>)
      : {};
  try {
    const { summary, data } = await tool.run(userId, args);
    return { ok: true, name, summary, data, ms: Math.round(performance.now() - started) };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      name,
      summary: `工具执行失败：${msg.slice(0, 120)}`,
      data: null,
      ms: Math.round(performance.now() - started),
    };
  }
}
