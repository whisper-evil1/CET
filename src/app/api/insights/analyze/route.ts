import { currentUserId } from "@/lib/auth";
import { Errors, withApi } from "@/lib/api-helpers";
import { rateLimit } from "@/lib/rate-limit";
import { aiConfig, streamFromProvider, streamStaticText, type ChatMessage } from "@/lib/ai";
import { loadProfileInsights } from "@/lib/insights";
import { loadVocabAnalytics } from "@/lib/vocab-analytics";
import { buildStudyPlan, buildPlanContext } from "@/lib/study-plan";

/**
 * POST /api/insights/analyze —— 基于真实学习数据生成备考分析（流式）。
 *
 * 两条通道，与 /api/mistakes/analyze 完全一致：
 *   1. 配了 AI_API_KEY → 真实模型。
 *   2. 没配 / 上游挂了 → 用 buildStudyPlan 的 rationale（规则引擎），
 *      依据该用户的真实记录归纳，首屏即可用、零外部依赖、绝不白屏。
 *
 * 关键约束：每日任务量（多少词、多少题）由 study-plan.ts 算好，
 * AI 只负责讲解，不允许改数 —— 否则模型很容易给出「每天背 100 词」这种
 * 看着积极、实际做不到的计划。所以上下文里把这几个数写死给它。
 *
 * 可选参数 days：计划周期（天），默认 30。页面上的周期切换走这个参数。
 */
export const POST = withApi(async (request: Request) => {
  const userId = await currentUserId();
  if (!userId) return Errors.unauthorized();

  const limited = rateLimit(`insights-ai:${userId}`, { windowMs: 10 * 60_000, max: 10 });
  if (!limited.allowed) {
    return Errors.tooMany(`分析太频繁了，${limited.retryAfterSec} 秒后再试`);
  }

  // 周期参数：只接受 1–365 的整数，其余回默认
  let days = 30;
  try {
    const body = (await request.json()) as { days?: unknown };
    const n = Number(body?.days);
    if (Number.isFinite(n) && n >= 1 && n <= 365) days = Math.floor(n);
  } catch {
    /* 没有 body 或不是 JSON，用默认周期 */
  }

  const [profile, vocab] = await Promise.all([
    loadProfileInsights(userId),
    loadVocabAnalytics(userId),
  ]);
  const plan = buildStudyPlan(profile, vocab, days);
  const context = buildPlanContext(plan, profile, vocab.totals);

  const config = aiConfig();

  const systemPrompt = `你是一位四六级备考规划老师，正在给一名学生做学习诊断。你必须严格基于下面给出的真实数据说话，不要编造任何数据里没有的信息，也不要夸大进步。

${context}

写作要求：
1. 先用两三句话点明当前最要紧的问题（要引用具体数字）。
2. 再说明为什么这样安排优先级 —— 讲清"为什么先补这个、为什么是这个量"。
3. 最后给一句执行提醒，帮他应对状态不好的日子。
4. 全程中文，不用一级标题，不用表格，总长控制在 350 字以内。
5. 每日任务量已经由系统算好（每日 ${plan.dailyVocab} 词 / ${plan.dailyQuestions} 题），
   你可以解释这个量的依据，但不要改动它，也不要另外给出更激进的数字。
6. 如果数据样本不足（作答少于 10 题），要如实说明判断可能不准，不要假装确定。`;

  const messages: ChatMessage[] = [
    { role: "system", content: systemPrompt },
    { role: "user", content: "请基于上面的数据，输出你对我备考现状的分析与建议。" },
  ];

  const headers = {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
  };

  try {
    const stream = config.enabled
      ? await streamFromProvider(messages, config)
      : streamStaticText(plan.rationale, { instant: true });
    return new Response(stream, {
      headers: {
        ...headers,
        "X-AI-Mode": config.enabled ? "live" : "local",
        "X-AI-Model": config.enabled ? config.model : "local-plan",
      },
    });
  } catch (error) {
    console.error("[insights-ai] provider error:", error);
    // 上游挂了也要给一份基于真实数据的分析，而不是白屏
    return new Response(streamStaticText(plan.rationale, { instant: true }), {
      headers: {
        ...headers,
        "X-AI-Mode": "local",
        "X-AI-Model": "local-plan",
      },
    });
  }
});