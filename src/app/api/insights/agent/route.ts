import { currentUserId } from "@/lib/auth";
import { Errors, withApi } from "@/lib/api-helpers";
import { rateLimit } from "@/lib/rate-limit";
import { aiConfig, streamFromProvider, type ChatMessage } from "@/lib/ai";
import { loadProfileInsights, loadTypeCells } from "@/lib/insights";
import { loadVocabAnalytics } from "@/lib/vocab-analytics";
import { buildStudyPlan, buildPlanContext } from "@/lib/study-plan";
import {
  execActions,
  mistakeActions,
  planActions,
  vocabActions,
  type AgentAction,
} from "@/lib/agent-actions";
import { planAgentActions } from "@/lib/agent-planner";
import { getUserMistakes } from "@/lib/mistakes";

export const dynamic = "force-dynamic";

/**
 * POST /api/insights/agent —— 学生端「学习 Agent」工作流（SSE 流式）。
 *
 * 和 /api/insights/analyze 的分工：
 *   - analyze 只回一段流式文字，兼容旧客户端与 Flutter；
 *   - 这个接口把同一份真实数据拆成 5 步可见工作流，每步推一条
 *     { type:"step", step }（含 tool / status / summary / ms），
 *     最后逐段推 { type:"delta", text }，再推 { type:"done", data }。
 *
 * 三个视角（scope）：
 *   - insights（默认）：作答流水 + 词库 → 诊断 + 周期计划；
 *   - vocab：词库快照 + 复习流水 → 到期预测 + 复习建议；
 *   - mistakes：错题本 + 题型正确率 → 失分诊断 + 错题攻坚计划（默认 7 天）。
 *
 * 边界与 analyze 一致：
 *   1. 配了 AI_API_KEY 走真实模型；没配 / 上游挂了退回本地规则引擎（基于真实数据，
 *      不是套话），绝不白屏；
 *   2. 每日任务量由 study-plan.ts 算好，写死在上下文里，AI 只能解释不能改数；
 *      错题攻坚的每日错题量也由错题数 ÷ 周期算好，模型只能解释不能改数；
 *   3. 所有数字都来自当前用户自己的记录，不造数。
 */

const encoder = new TextEncoder();

type AgentScope = "insights" | "vocab" | "mistakes";

type StepPayload = {
  seq: number;
  key: string;
  title: string;
  tool: string;
  status: "run" | "done" | "fallback" | "warn";
  summary: string;
  ms: number;
};

function fmtNum(n: number): string {
  return Number.isFinite(n) ? String(n) : "0";
}

export const POST = withApi(async (request: Request) => {
  const userId = await currentUserId();
  if (!userId) return Errors.unauthorized();

  const limited = rateLimit(`insights-agent:${userId}`, { windowMs: 10 * 60_000, max: 12 });
  if (!limited.allowed) {
    return Errors.tooMany(`Agent 太忙了，${limited.retryAfterSec} 秒后再试`);
  }

  let days = 30;
  let daysGiven = false;
  let scope: AgentScope = "insights";
  try {
    const body = (await request.json()) as { days?: unknown; scope?: unknown };
    const n = Number(body?.days);
    if (Number.isFinite(n) && n >= 1 && n <= 365) {
      days = Math.floor(n);
      daysGiven = true;
    }
    if (body?.scope === "vocab") scope = "vocab";
    else if (body?.scope === "mistakes") scope = "mistakes";
  } catch {
    /* 没有 body 或不是 JSON，用默认参数 */
  }
  // 错题攻坚默认按 7 天短周期排（页面传 days=7 时以页面为准）
  if (scope === "mistakes" && !daysGiven) days = 7;

  const config = aiConfig();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (payload: unknown): boolean => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
          return true;
        } catch {
          return false;
        }
      };
      const t0 = performance.now();
      const elapsed = () => Math.round(performance.now() - t0);
      const wake = (ms: number) => new Promise((r) => setTimeout(r, ms));

      try {
        /* ============================================================
           错题诊断 Agent（scope = "mistakes"）：独立五步工作流
           读错题本 → 汇总分布 → 定位失分题型 → 排 N 天攻坚计划 → 生成诊断
           ============================================================ */
        if (scope === "mistakes") {
          const emit = (payload: StepPayload) => send({ type: "step", step: payload });

          /* ---------- 第 1 步：读取错题本与作答流水 ---------- */
          const m1 = performance.now();
          emit({
            seq: 1, key: "read", title: "读取错题本与作答流水", tool: "mistakes.load",
            status: "run", summary: "", ms: 0,
          });
          const [{ summary: ms, mistakes: mlist }, typeCells] = await Promise.all([
            getUserMistakes(userId),
            loadTypeCells(userId),
          ]);
          const mHas = mlist.length > 0;
          const typeKinds = new Set(mlist.map((m) => m.question.type?.trim() || "未分类")).size;
          emit({
            seq: 1, key: "read", title: "读取错题本与作答流水", tool: "mistakes.load",
            status: "done",
            summary: mHas
              ? `错题 ${fmtNum(ms.wrongCount)} 道 · 覆盖 ${fmtNum(typeKinds)} 类题型 / ${fmtNum(ms.byPaper.length)} 套卷 · 累计作答 ${fmtNum(ms.answeredCount)} 题`
              : `暂无错题 · 累计作答 ${fmtNum(ms.answeredCount)} 题（正确率 ${fmtNum(ms.accuracy)}%）`,
            ms: Math.round(performance.now() - m1),
          });

          /* ---------- 第 2 步：汇总错题分布与易误选选项 ---------- */
          const m2 = performance.now();
          emit({
            seq: 2, key: "aggregate", title: "汇总错题分布与易误选选项", tool: "mistakes.stats",
            status: "run", summary: "", ms: 0,
          });
          const topType = ms.byType[0];
          const secondType = ms.byType[1];
          const topChoice = ms.byWrongChoice[0];
          const topPaper = ms.byPaper[0];
          const aggBits = [
            topType ? `错得最多：${topType.type}（${topType.count} 道）` : "",
            topChoice ? `最易误选 选项 ${topChoice.choice}（${topChoice.count} 次）` : "",
            topPaper ? `出错最多《${topPaper.title}》（${topPaper.wrongCount} 道）` : "",
          ].filter(Boolean);
          emit({
            seq: 2, key: "aggregate", title: "汇总错题分布与易误选选项", tool: "mistakes.stats",
            status: mHas && aggBits.length > 0 ? "done" : "warn",
            summary: mHas ? aggBits.join(" · ") || "错题已读取，暂无分布明细" : "还没有错题可汇总，先完成一套卷子",
            ms: Math.round(performance.now() - m2),
          });

          /* ---------- 第 3 步：定位薄弱题型与失分原因 ---------- */
          const m3 = performance.now();
          emit({
            seq: 3, key: "diagnose", title: "定位薄弱题型与失分原因", tool: "rules.mistake",
            status: "run", summary: "", ms: 0,
          });
          const mFocus = typeCells
            .filter((c) => c.answered >= 5 && c.accuracy < 70)
            .sort((a, b) => a.accuracy - b.accuracy)
            .slice(0, 3);
          const mWeakest = typeCells.length
            ? [...typeCells].filter((c) => c.answered > 0).sort((a, b) => a.accuracy - b.accuracy)[0] ?? null
            : null;
          emit({
            seq: 3, key: "diagnose", title: "定位薄弱题型与失分原因", tool: "rules.mistake",
            status: mHas && (mFocus.length > 0 || mWeakest) ? "done" : "warn",
            summary: !mHas
              ? "没有错题记录，暂时定位不到失分点"
              : mFocus.length > 0
                ? `优先补：${mFocus.map((f) => `${f.type} ${f.accuracy}%（错 ${f.wrong}/${f.answered}）`).join("、")}`
                : mWeakest
                  ? `暂未出现「作答≥5 且正确率<70%」的题型；当前最低：${mWeakest.type} ${mWeakest.accuracy}%（作答 ${mWeakest.answered}）`
                  : "作答样本还不够 5 题/类，先完成一整套卷子再看诊断",
            ms: Math.round(performance.now() - m3),
          });

          /* ---------- 第 4 步：排 N 天错题攻坚计划 ---------- */
          const m4 = performance.now();
          emit({
            seq: 4, key: "plan", title: `生成 ${days} 天错题攻坚计划`, tool: "plan.mistake",
            status: "run", summary: "", ms: 0,
          });
          const dailyWrong = mHas ? Math.max(Math.ceil(ms.wrongCount / Math.max(days, 1)), 1) : 0;
          const planBits = mHas
            ? [
                `每天复盘 ${dailyWrong} 道错题`,
                mFocus.length
                  ? `优先 ${mFocus.map((f) => f.type).join("、")}`
                  : topType
                    ? `先补 ${topType.type}`
                    : "",
                topPaper ? `重做《${topPaper.title}》` : "",
              ].filter(Boolean)
            : [];
          emit({
            seq: 4, key: "plan", title: `生成 ${days} 天错题攻坚计划`, tool: "plan.mistake",
            status: mHas ? "done" : "warn",
            summary: mHas ? `未来 ${days} 天：${planBits.join(" · ")}` : "先完成一套卷子，再生成攻坚计划",
            ms: Math.round(performance.now() - m4),
          });

          /* ---------- 第 5 步：模型诊断 / 本地规则引擎（流式） ---------- */
          const m5 = performance.now();
          emit({
            seq: 5, key: "advise", title: "生成错因诊断与改进计划", tool: "llm.mistakes",
            status: "run", summary: "正在综合以上结果撰写诊断…", ms: 0,
          });

          const pctOfWrong = (n: number) =>
            ms.wrongCount ? `${Math.round((n / ms.wrongCount) * 100)}%` : "0%";

          let mLocalText: string;
          const mMessages: ChatMessage[] = [];
          if (!mHas) {
            mLocalText = `错题本还是空的（已作答 ${ms.answeredCount} 题，正确率 ${ms.accuracy}%），暂时给不出针对你的错因诊断。先去完成一套真题，把错题积攒起来，再回来生成错题诊断和 ${days} 天攻坚计划。`;
          } else {
            const parts: string[] = [];
            parts.push(
              `你这段时间共作答 ${ms.answeredCount} 题，答对 ${ms.correctCount} 题、错 ${ms.wrongCount} 题，正确率 ${ms.accuracy}%。`,
            );
            if (topType) {
              parts.push(
                `失分主要集中在「${topType.type}」：错 ${topType.count} 道，占全部错题的 ${pctOfWrong(topType.count)}${
                  secondType ? `；其次是「${secondType.type}」（${secondType.count} 道）` : ""
                }。`,
              );
            }
            if (topChoice) {
              parts.push(
                `最容易误选的是选项 ${topChoice.choice}（${topChoice.count} 次），说明从原文定位到同义替换这一步还没稳，遇到 ${topChoice.choice} 先回原文核对主语、范围和程度。`,
              );
            }
            if (mFocus.length > 0) {
              parts.push(
                `按题型正确率看，${mFocus.map((f) => `${f.type} ${f.accuracy}%（错 ${f.wrong}/${f.answered}）`).join("、")} 都低于 70% 且样本够 5 题，是真正要优先补的短板。`,
              );
            } else if (mWeakest) {
              parts.push(
                `目前还没有出现「作答≥5 题且正确率低于 70%」的稳定薄弱题型；样本相对最低的是 ${mWeakest.type}（${mWeakest.accuracy}%，作答 ${mWeakest.answered} 题），可以顺带巩固。`,
              );
            }
            parts.push(
              `接下来 ${days} 天这样练：每天复盘 ${dailyWrong} 道错题，先遮住解析独立重做，再对照原文写清「错因 → 原文依据 → 下次动作」；${
                mFocus[0] ? `针对「${mFocus[0].type}」再刷 5 道同类题；` : ""
              }${
                topPaper
                  ? `把出错最集中的《${topPaper.title}》（错 ${topPaper.wrongCount} 道）整篇重做一遍。`
                  : "按题型归类把错题回炉一遍。"
              }${topChoice ? `遇到选项 ${topChoice.choice} 时慢一拍逐词比对原文。` : ""}`,
            );
            mLocalText = parts.join("");

            const sampleText = mlist
              .slice(0, 8)
              .map((m) => {
                const q = m.question;
                const wrongOpt = q.options.find((o) => o.key === m.choice);
                const correctOpt = q.options.find((o) => o.key === q.answer);
                const analysis = q.analysis.replace(/\s+/g, " ").slice(0, 90);
                return `· 第${q.number}题（${q.type ?? "未分类"}，《${q.paperTitle}》）：你选 ${m.choice}（${(wrongOpt?.text ?? "").slice(0, 26)}），正确答案 ${q.answer}（${(correctOpt?.text ?? "").slice(0, 26)}）。解析摘要：${analysis}`;
              })
              .join("\n");
            const typeAccuracyText =
              typeCells
                .slice(0, 8)
                .map((c) => `${c.type} ${c.accuracy}%（对 ${c.correct}/${c.answered}，错 ${c.wrong}）`)
                .join("；") || "暂无题型统计";
            const planText = `每天复盘 ${dailyWrong} 道错题；${
              mFocus.length
                ? `优先补 ${mFocus.map((f) => `${f.type}（${f.accuracy}%）`).join("、")}`
                : topType
                  ? `优先补 ${topType.type}`
                  : "按错题清单从新到旧复盘"
            }；${topPaper ? `重做《${topPaper.title}》（出错 ${topPaper.wrongCount} 道）` : "按题型归类重做"}。`;

            mMessages.push(
              {
                role: "system",
                content: `你是一位四六级阅读教研老师，正在基于一名学生的真实错题本做错因诊断并给出改进计划。严格基于下面的真实数据说话，不要编造数据里没有的信息，也不要夸大结论。

【作答总览】共作答 ${ms.answeredCount} 题，答对 ${ms.correctCount} 题，错 ${ms.wrongCount} 题，正确率 ${ms.accuracy}%。
【错题题型分布】${ms.byType.map((t) => `${t.type} ${t.count} 道`).join("、") || "无"}
【易误选选项】${ms.byWrongChoice.map((c) => `选项 ${c.choice} ${c.count} 次`).join("、") || "无"}
【错得最多的卷子】${ms.byPaper.slice(0, 3).map((p) => `《${p.title}》${p.wrongCount} 道`).join("、") || "无"}
【各题型正确率（分母是全部作答）】${typeAccuracyText}
【最近错题样例】
${sampleText}

【系统已算好的 ${days} 天攻坚计划目标（不要改量）】${planText}

写作要求：
1. 直接对这位学生说话，用「你」称呼（不要用「该生」或第三人称）；先用两三句话点明最主要的失分原因（引用具体数字、题型或易误选的选项），再说明应该优先补什么、为什么。
2. 给出 ${days} 天错题攻坚的落地做法：顺着上面的计划目标解释「怎么复盘、怎么重做、怎么核对」，最后给一句今天就能开始的动作。
3. 全程中文纯文本，不要使用 **、#、表格等 Markdown 标记，不要用一级标题；总长 380 字以内。
4. 每日错题量与优先题型已经算好，可以解释依据但不能另给更激进的任务量。
5. 若错题太少（少于 3 道）或总作答少于 10 题，要如实说明判断可能不准，不要假装确定。`,
              },
              { role: "user", content: "请基于上面的数据，输出错因诊断与改进计划。" },
            );
          }

          let mMode: "live" | "local" = mHas && config.enabled ? "live" : "local";
          let mModel = mMode === "live" ? config.model : "local-rule";
          let mAcc = "";

          const mStreamLocal = async () => {
            const chunkSize = 16;
            for (let i = 0; i < mLocalText.length; i += chunkSize) {
              const piece = mLocalText.slice(i, i + chunkSize);
              mAcc += piece;
              if (!send({ type: "delta", text: piece })) return;
              await wake(18);
            }
          };

          if (mHas && config.enabled) {
            try {
              const upstream = await streamFromProvider(mMessages, config);
              const reader = upstream.getReader();
              const decoder = new TextDecoder();
              for (;;) {
                const { done, value } = await reader.read();
                if (done) break;
                const chunk = decoder.decode(value, { stream: true });
                if (!chunk) continue;
                mAcc += chunk;
                if (!send({ type: "delta", text: chunk })) break;
              }
            } catch (err) {
              console.error("[insights-agent:mistakes] provider error:", err);
              if (!mAcc.trim()) {
                mMode = "local";
                mModel = "local-rule";
                await mStreamLocal();
              }
            }
          } else {
            await mStreamLocal();
          }

          if (!mAcc.trim()) {
            mMode = "local";
            mModel = "local-rule";
            await mStreamLocal();
          }

          emit({
            seq: 5, key: "advise", title: "生成错因诊断与改进计划", tool: "llm.mistakes",
            status: mMode === "live" ? "done" : "fallback",
            summary: `已生成 ${fmtNum(mAcc.length)} 字诊断与计划（${mMode === "live" ? mModel : "本地规则引擎"}）`,
            ms: elapsed(),
          });
          // 一键执行：模型动态选工具规划（emit_actions），失败回落静态映射
          const mFallback: AgentAction[] = [
            ...mistakeActions({
              hasMistakes: mHas,
              focusType: mFocus[0]?.type ?? topType?.type ?? null,
              topPaper: topPaper ?? null,
            }),
            ...execActions("导出攻坚计划"),
          ];
          const mPlanned = await planAgentActions({
            userId,
            scope: "mistakes",
            diagnosisSummary: mAcc,
            fallbackActions: mFallback,
          });
          send({ type: "actions", actions: mPlanned.actions });
          send({
            type: "done",
            data: { scope, days, mode: mMode, model: mModel, elapsedMs: elapsed(), chars: mAcc.length },
          });
          return;
        }

        /* ---------- 第 1 步：真实读取数据 ---------- */
        const t1 = performance.now();
        send({
          type: "step",
          step: {
            seq: 1,
            key: "read",
            title: scope === "vocab" ? "读取词库快照与复习流水" : "读取作答流水与词库快照",
            tool: scope === "vocab" ? "vocab.snapshot" : "answers.load",
            status: "run",
            summary: "",
            ms: 0,
          } satisfies StepPayload,
        });

        const [profile, vocab] = await Promise.all([
          scope === "insights" ? loadProfileInsights(userId) : Promise.resolve(null),
          loadVocabAnalytics(userId),
        ]);
        const t = vocab.totals;
        const step1ms = Math.round(performance.now() - t1);

        if (scope === "insights" && profile) {
          send({
            type: "step",
            step: {
              seq: 1,
              key: "read",
              title: "读取作答流水与词库快照",
              tool: "answers.load",
              status: "done",
              summary: `近 30 天 ${fmtNum(profile.last30)} 题作答 · 词库 ${fmtNum(t.total)} 词（已掌握 ${fmtNum(t.mastered)}）`,
              ms: step1ms,
            } satisfies StepPayload,
          });
        } else {
          send({
            type: "step",
            step: {
              seq: 1,
              key: "read",
              title: "读取词库快照与复习流水",
              tool: "vocab.snapshot",
              status: "done",
              summary: `词库 ${fmtNum(t.total)} 词 · 累计复习 ${fmtNum(t.logsTotal)} 次 · 今日到期 ${fmtNum(t.dueToday)} 词`,
              ms: step1ms,
            } satisfies StepPayload,
          });
        }

        /* ---------- 第 2 步：聚合统计 ---------- */
        const t2 = performance.now();
        send({
          type: "step",
          step: {
            seq: 2,
            key: scope === "insights" ? "aggregate" : "logs",
            title:
              scope === "insights" ? "汇总正确率、题型与到期压力" : "汇总复习正确率与连续天数",
            tool: scope === "insights" ? "stats.profile" : "vocab.logs",
            status: "run",
            summary: "",
            ms: 0,
          } satisfies StepPayload,
        });

        if (scope === "insights" && profile) {
          send({
            type: "step",
            step: {
              seq: 2,
              key: "aggregate",
              title: "汇总正确率、题型与到期压力",
              tool: "stats.profile",
              status: profile.answered >= 10 ? "done" : "warn",
              summary: `总正确率 ${fmtNum(profile.accuracy)}%（${fmtNum(profile.correct)}/${fmtNum(profile.answered)}）· ${fmtNum(profile.byType.length)} 类题型${
                profile.answered < 10 ? " · 样本偏少，结论仅供参考" : ""
              } · 今日待复习 ${fmtNum(vocab.totals.dueToday)} 词`,
              ms: Math.round(performance.now() - t2),
            } satisfies StepPayload,
          });
        } else {
          send({
            type: "step",
            step: {
              seq: 2,
              key: "logs",
              title: "汇总复习正确率与连续天数",
              tool: "vocab.logs",
              status: t.logsTotal >= 5 ? "done" : "warn",
              summary: `近 7 日正确率 ${t.accuracy7d == null ? "暂无记录" : `${fmtNum(t.accuracy7d)}%`}（样本 ${fmtNum(t.logsTotal)} 次）· 连续 ${fmtNum(t.streakDays)} 天 · 今日已复习 ${fmtNum(t.reviewedToday)} 次${
                t.logsTotal < 5 ? " · 样本偏少" : ""
              }`,
              ms: Math.round(performance.now() - t2),
            } satisfies StepPayload,
          });
        }

        /* ---------- 第 3 步：诊断 ---------- */
        const t3 = performance.now();
        send({
          type: "step",
          step: {
            seq: 3,
            key: scope === "insights" ? "diagnose" : "forecast",
            title:
              scope === "insights" ? "定位薄弱题型与错选陷阱" : "预测未来 7 天到期压力",
            tool: scope === "insights" ? "rules.diagnose" : "vocab.forecast",
            status: "run",
            summary: "",
            ms: 0,
          } satisfies StepPayload,
        });

        const forecastTotal = vocab.forecast.reduce((s, f) => s + f.count, 0);
        const forecastBusy = vocab.forecast.filter((f) => f.count > 0).length;
        const forecastMax = vocab.forecast.reduce((m, f) => Math.max(m, f.count), 0);

        if (scope === "insights" && profile) {
          const typed = profile.byType.filter((x) => x.answered > 0);
          const weakest = typed.length
            ? [...typed].sort((a, b) => a.accuracy - b.accuracy || b.answered - a.answered)[0]
            : null;
          const trap = profile.choiceTraps.find((x) => x.wrong > 0);
          send({
            type: "step",
            step: {
              seq: 3,
              key: "diagnose",
              title: "定位薄弱题型与错选陷阱",
              tool: "rules.diagnose",
              status: weakest ? "done" : "warn",
              summary: weakest
                ? `薄弱题型：${weakest.type}（${fmtNum(weakest.accuracy)}%，${fmtNum(weakest.correct)}/${fmtNum(weakest.answered)}）${
                    trap ? ` · 最易错选 ${trap.choice}（错 ${fmtNum(trap.wrong)} 次）` : " · 暂无错选陷阱"
                  }`
                : "暂无足够作答记录，先刷一套真题再来看诊断",
              ms: Math.round(performance.now() - t3),
            } satisfies StepPayload,
          });
        } else {
          send({
            type: "step",
            step: {
              seq: 3,
              key: "forecast",
              title: "预测未来 7 天到期压力",
              tool: "vocab.forecast",
              status: forecastTotal > 0 ? "done" : "warn",
              summary:
                forecastTotal > 0
                  ? `未来 7 天共 ${fmtNum(forecastTotal)} 词到期，${
                      forecastBusy === 1
                        ? "全部压在今天"
                        : `分布在 ${fmtNum(forecastBusy)} 天，最多一天 ${fmtNum(forecastMax)} 词`
                    }`
                  : "未来 7 天没有到期词，今天可以轻松过一遍旧词",
              ms: Math.round(performance.now() - t3),
            } satisfies StepPayload,
          });
        }

        /* ---------- 第 4 步：排计划 / 找难词 ---------- */
        const t4 = performance.now();
        const plan = profile ? buildStudyPlan(profile, vocab, days) : null;
        const hardest = vocab.hardest.slice(0, 3);

        if (scope === "insights" && profile && plan) {
          send({
            type: "step",
            step: {
              seq: 4,
              key: "plan",
              title: `生成 ${days} 天学习计划`,
              tool: "plan.build",
              status: plan.dataReady ? "done" : "warn",
              summary: `每天 ${fmtNum(plan.dailyVocab)} 词 / ${fmtNum(plan.dailyQuestions)} 题 · ${fmtNum(plan.tasks.length)} 项任务 · ${
                plan.atFloor ? "已按最低量起步" : plan.dataReady ? "数据充足" : "数据偏少"
              }`,
              ms: Math.round(performance.now() - t4),
            } satisfies StepPayload,
          });
        } else {
          send({
            type: "step",
            step: {
              seq: 4,
              key: "hardest",
              title: "找出最易遗忘的词",
              tool: "vocab.hardest",
              status: hardest.length ? "done" : "warn",
              summary: hardest.length
                ? `最易忘：${hardest
                    .map((w) => `${w.word}（忘 ${fmtNum(w.lapses)} 次）`)
                    .join("、")}`
                : "目前没有反复遗忘的词，保持住",
              ms: Math.round(performance.now() - t4),
            } satisfies StepPayload,
          });
        }

        /* ---------- 第 5 步：模型诊断（流式） ---------- */
        send({
          type: "step",
          step: {
            seq: 5,
            key: "advise",
            title: scope === "insights" ? "生成 AI 诊断结论" : "生成复习建议",
            tool: scope === "insights" ? "llm.diagnose" : "llm.coach",
            status: "run",
            summary: "正在综合以上结果撰写诊断…",
            ms: 0,
          } satisfies StepPayload,
        });

        let localText: string;
        let messages: ChatMessage[];

        if (scope === "insights" && profile && plan) {
          const context = buildPlanContext(plan, profile, vocab.totals);
          localText = plan.rationale;
          messages = [
            {
              role: "system",
              content: `你是一位四六级备考规划老师，正在给一名学生做学习诊断。你必须严格基于下面给出的真实数据说话，不要编造任何数据里没有的信息，也不要夸大进步。

${context}

写作要求：
1. 先用两三句话点明当前最要紧的问题（要引用具体数字）。
2. 再说明为什么这样安排优先级 —— 讲清"为什么先补这个、为什么是这个量"。
3. 最后给一句执行提醒，帮他应对状态不好的日子。
4. 全程中文，不用一级标题，不用表格，总长控制在 350 字以内。
5. 每日任务量已经由系统算好（每日 ${plan.dailyVocab} 词 / ${plan.dailyQuestions} 题），
   你可以解释这个量的依据，但不要改动它，也不要另外给出更激进的数字。
6. 如果数据样本不足（作答少于 10 题），要如实说明判断可能不准，不要假装确定。`,
            },
            { role: "user", content: "请基于上面的数据，输出你对我备考现状的分析与建议。" },
          ];
        } else {
          const masteredPct = t.total ? Math.round((t.mastered / t.total) * 100) : 0;
          const hardestText = hardest.length
            ? hardest.map((w) => `${w.word}（遗忘 ${w.lapses} 次 / 复习 ${w.reviewCount} 次）`).join("、")
            : "暂无反复遗忘的词";
          localText =
            t.total === 0
              ? "词库还是空的：先去导入一本词书，或者刷题时把不认识的词点进来。只要有过一次复习，这里就会开始给出针对你的建议。"
              : `当前词库 ${t.total} 词：已掌握 ${t.mastered} 词（${masteredPct}%），学习中 ${Math.max(t.learning - t.fresh, 0)} 词，未开始 ${t.fresh} 词。${
                  t.dueToday > 0
                    ? `今天有 ${t.dueToday} 个词到期，是现在最该处理的一批 —— 先把它们过完，再考虑新词。`
                    : "今天没有到期词，可以挑几个学习中但总记不住的词回炉。"
                }${
                  t.accuracy7d == null
                    ? "近 7 天复习记录还太少，正确率暂不下结论。"
                    : `近 7 天正确率 ${t.accuracy7d}%（样本 ${t.logsTotal} 次），${
                        t.accuracy7d >= 80 ? "说明大部分词已经稳了，可以适当拉长间隔。" : t.accuracy7d >= 55 ? "还有一部分词一隔久就忘，建议按到期顺序优先复习。" : "说明很多词还没进长期记忆，先把今日到期词分批过两遍。"
                      }`
                }未来 7 天共有 ${forecastTotal} 词到期，${
                  forecastBusy === 1
                    ? "全部压在今天 —— 今天这一轮过完，后面六天就没有积压了。"
                    : `分布在 ${forecastBusy} 天，最多一天 ${forecastMax} 词。`
                }${hardest.length ? `最容易忘的词是 ${hardest.map((w) => w.word).join("、")}，复习时多给它们一次回想机会。` : ""}`;

          messages = [
            {
              role: "system",
              content: `你是一位四六级单词记忆教练，正在给一名学生做单词复习诊断。严格基于下面给出的真实数据说话，不编造、不夸大。

词库总量：${t.total} 词
已掌握：${t.mastered} 词（${masteredPct}%）
学习中：${Math.max(t.learning - t.fresh, 0)} 词；未开始：${t.fresh} 词
今日待复习：${t.dueToday} 词；今日已复习：${t.reviewedToday} 次；连续复习：${t.streakDays} 天
近 7 日正确率：${t.accuracy7d == null ? "暂无记录" : `${t.accuracy7d}%`}（累计样本 ${t.logsTotal} 次）
未来 7 天到期：共 ${forecastTotal} 词，分布在 ${forecastBusy} 天，最多一天 ${forecastMax} 词
最易忘的词：${hardestText}

写作要求：
1. 先用两三句话点明今天最该处理什么（引用具体数字）。
2. 解释为什么这样排（结合到期量、正确率或反复遗忘的词）。
3. 给一条可执行的今日复习方法（例如分批、先回想再翻看）。
4. 全程中文，不用一级标题和表格，总长 300 字以内；样本不足要如实说明，不要建议不可能完成的量。`,
            },
            { role: "user", content: "请基于上面的数据，给我今天的单词复习建议。" },
          ];
        }

        let mode: "live" | "local" = config.enabled ? "live" : "local";
        let model = config.enabled ? config.model : "local-rule";
        let acc = "";

        const streamLocal = async () => {
          // 本地规则引擎：按小段推出，前端能看见「正在写」而不是整块砸下来
          const chunkSize = 16;
          for (let i = 0; i < localText.length; i += chunkSize) {
            const piece = localText.slice(i, i + chunkSize);
            acc += piece;
            if (!send({ type: "delta", text: piece })) return;
            await wake(18);
          }
        };

        if (config.enabled) {
          try {
            const upstream = await streamFromProvider(messages, config);
            const reader = upstream.getReader();
            const decoder = new TextDecoder();
            for (;;) {
              const { done, value } = await reader.read();
              if (done) break;
              const chunk = decoder.decode(value, { stream: true });
              if (!chunk) continue;
              acc += chunk;
              if (!send({ type: "delta", text: chunk })) break;
            }
          } catch (err) {
            console.error("[insights-agent] provider error:", err);
            if (!acc.trim()) {
              // 上游挂了还没吐字：退回真实数据驱动的本地结论，绝不白屏
              mode = "local";
              model = "local-rule";
              await streamLocal();
            }
          }
        } else {
          await streamLocal();
        }

        if (!acc.trim()) {
          mode = "local";
          model = "local-rule";
          await streamLocal();
        }

        send({
          type: "step",
          step: {
            seq: 5,
            key: "advise",
            title: scope === "insights" ? "生成 AI 诊断结论" : "生成复习建议",
            tool: scope === "insights" ? "llm.diagnose" : "llm.coach",
            status: mode === "live" ? "done" : "fallback",
            summary: `已生成 ${fmtNum(acc.length)} 字诊断（${mode === "live" ? model : "本地规则引擎"}）`,
            ms: elapsed(),
          } satisfies StepPayload,
        });

        // 一键执行芯片：模型动态规划（查数据 → emit_actions），失败回落静态映射
        const endFallback: AgentAction[] = [
          ...(scope === "insights" && plan
            ? planActions(plan)
            : vocabActions({ hardest })),
          ...execActions(scope === "insights" ? "导出诊断报告" : "导出复习建议"),
        ];
        const endPlanned = await planAgentActions({
          userId,
          scope: scope === "vocab" ? "vocab" : "insights",
          diagnosisSummary: acc,
          fallbackActions: endFallback,
        });
        send({ type: "actions", actions: endPlanned.actions });
        send({
          type: "done",
          data: {
            scope,
            days,
            mode,
            model,
            elapsedMs: elapsed(),
            chars: acc.length,
          },
        });
      } catch (error) {
        console.error("[insights-agent] failed:", error);
        send({ type: "error", message: "Agent 运行出错，请稍后重试" });
      } finally {
        try {
          controller.close();
        } catch {
          /* 已关闭 */
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
});
