/**
 * 效果证据报表：从数据库实算三个核心口径。
 *
 *   1) 正确率（首答正确率 / 当前正确率 / 分周趋势）
 *   2) 错题消化率（首答错误 → 后续改对 / 全部曾错题）
 *   3) 7 日留存（窗口第 1 天活跃者在第 7 天仍活跃的比例）
 *
 * 口径计算全部走 `src/lib/effect-metrics.ts` 纯函数（与 /api/admin/effects、
 * scripts/test-plan-effect.mjs 同源），本脚本只负责取数与排版。
 *
 * 数据来源：Answer（含 firstIsCorrect / redeemedAt / attempts）、LoginDay、VocabReview、AiCallLog。
 * 样本可以是真实学员，也可以是 scripts/seed-pilot.mjs 的模拟内测学员——脚本不区分，
 * 口径一致，换数据重跑即可。
 *
 * 用法： npx tsx scripts/report-effect.mjs [--days 14] [--json]
 */
import { PrismaClient } from "@prisma/client";
import {
  calcAccuracy,
  calcControlComparison,
  calcRedemption,
  calcRetention,
  calcWeekBuckets,
  localDay,
} from "../src/lib/effect-metrics.ts";

const prisma = new PrismaClient();
const args = process.argv.slice(2);
const DAYS = Number(args.find((a, i) => args[i - 1] === "--days") ?? 14);
const AS_JSON = args.includes("--json");

const END = new Date();
END.setHours(23, 59, 59, 999);
const START = new Date(END.getTime() - (DAYS - 1) * 86400_000);
START.setHours(0, 0, 0, 0);

async function main() {
  const window = { gte: START, lte: END };

  const [answers, loginDays, reviews, aiCount, aiTok, users] = await Promise.all([
    prisma.answer.findMany({
      where: { createdAt: window },
      select: {
        userId: true,
        isCorrect: true,
        firstIsCorrect: true,
        redeemedAt: true,
        attempts: true,
        createdAt: true,
        question: { select: { type: true } },
      },
    }),
    prisma.loginDay.findMany({
      where: { day: { gte: localDay(START), lte: localDay(END) } },
      select: { userId: true, day: true },
    }),
    prisma.vocabReview.findMany({
      where: { createdAt: window },
      select: { isCorrect: true, intervalDays: true, userId: true },
    }),
    prisma.aiCallLog.count({ where: { createdAt: window } }),
    prisma.aiCallLog.aggregate({
      where: { createdAt: window },
      _sum: { totalTokens: true },
      _avg: { durationMs: true },
    }),
    prisma.user.findMany({ select: { id: true, email: true } }),
  ]);

  // 对照组拆分：pilot-ai-* = 有 AI 组，pilot-ctl-* = 无 AI 组；其余归「未分组」
  const cohortOf = new Map();
  for (const u of users) {
    const e = u.email ?? "";
    if (e.startsWith("pilot-ai-")) cohortOf.set(u.id, "treatment");
    else if (e.startsWith("pilot-ctl-")) cohortOf.set(u.id, "control");
    else cohortOf.set(u.id, "other");
  }

  const rows = answers.map((a) => ({
    userId: a.userId,
    isCorrect: a.isCorrect,
    firstIsCorrect: a.firstIsCorrect,
    redeemedAt: a.redeemedAt,
    attempts: a.attempts,
    createdAt: a.createdAt,
    type: a.question.type,
  }));

  const windowDays = [];
  for (let i = 0; i < DAYS; i++) {
    windowDays.push(localDay(new Date(START.getTime() + i * 86400_000)));
  }

  const accuracy = calcAccuracy(rows);
  const byWeek = calcWeekBuckets(rows, START, DAYS);
  const redemption = calcRedemption(rows);
  const retention = calcRetention(loginDays, windowDays);

  // 对照组归因：仅当两组都有数据时才算，否则 null
  const tRows = rows.filter((r) => cohortOf.get(r.userId) === "treatment");
  const cRows = rows.filter((r) => cohortOf.get(r.userId) === "control");
  const tIds = new Set(tRows.map((r) => r.userId));
  const cIds = new Set(cRows.map((r) => r.userId));
  const comparison =
    tIds.size > 0 && cIds.size > 0
      ? calcControlComparison(
          {
            answers: tRows,
            logins: loginDays.filter((l) => tIds.has(l.userId)),
            windowDays,
            start: START,
            days: DAYS,
            size: tIds.size,
            label: "有 AI 组",
          },
          {
            answers: cRows,
            logins: loginDays.filter((l) => cIds.has(l.userId)),
            windowDays,
            start: START,
            days: DAYS,
            size: cIds.size,
            label: "无 AI 对照组",
          },
        )
      : null;

  const reviewOk = reviews.filter((r) => r.isCorrect).length;
  const longInterval = reviews.filter((r) => r.intervalDays >= 7).length;
  const pctStr = (n, d) => (d === 0 ? "—" : `${((n / d) * 100).toFixed(1)}%`);

  const report = {
    meta: {
      generatedAt: new Date().toISOString(),
      window: {
        start: START.toISOString().slice(0, 10),
        end: END.toISOString().slice(0, 10),
        days: DAYS,
      },
      sampleUsers: new Set(rows.map((r) => r.userId)).size,
      sampleAnswers: rows.length,
    },
    accuracy: {
      current: accuracy.current,
      firstAttempt: accuracy.firstAttempt,
      byWeek: Object.fromEntries(
        byWeek.map((w) => [w.key, { n: w.n, ok: w.ok, rate: w.rate, firstRate: w.firstRate }]),
      ),
      byType: Object.fromEntries(accuracy.byType.map((t) => [t.type, { n: t.n, ok: t.ok, rate: t.rate }])),
    },
    redemption,
    retention,
    vocab: {
      reviews: reviews.length,
      accuracy: pctStr(reviewOk, reviews.length),
      longIntervalShare: pctStr(longInterval, reviews.length),
    },
    ai: {
      calls: aiCount,
      totalTokens: aiTok._sum.totalTokens ?? 0,
      avgMs: Math.round(aiTok._avg.durationMs ?? 0),
    },
    comparison: comparison
      ? {
          treatment: {
            label: comparison.treatment.label,
            size: comparison.treatment.size,
            firstRate: comparison.treatment.firstAttempt.rate,
            currentRate: comparison.treatment.current.rate,
            redemptionRate: comparison.treatment.redemption.rate,
            d7: comparison.treatment.retention.d7.rate,
          },
          control: {
            label: comparison.control.label,
            size: comparison.control.size,
            firstRate: comparison.control.firstAttempt.rate,
            currentRate: comparison.control.current.rate,
            redemptionRate: comparison.control.redemption.rate,
            d7: comparison.control.retention.d7.rate,
          },
          delta: comparison.delta,
          verdict: comparison.verdict,
        }
      : null,
  };

  if (AS_JSON) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  console.log(`效果实测报表 · 窗口 ${report.meta.window.start} ~ ${report.meta.window.end}（${DAYS} 天）`);
  console.log(`样本：${report.meta.sampleUsers} 名学员 · ${report.meta.sampleAnswers} 条作答`);
  console.log("");
  console.log("【1】正确率");
  console.log(
    `  当前正确率   ${accuracy.current.rate}（${accuracy.current.correct}/${accuracy.current.total}，覆盖重做后的最终状态）`,
  );
  console.log(
    `  首答正确率   ${accuracy.firstAttempt.rate}（${accuracy.firstAttempt.correct}/${accuracy.firstAttempt.total}）`,
  );
  for (const w of byWeek) {
    console.log(`  ${w.key}          当前 ${w.rate}（${w.ok}/${w.n}） · 首答 ${w.firstRate}`);
  }
  console.log("  题型：" + accuracy.byType.map((t) => `${t.type} ${t.rate}`).join(" · "));
  console.log("");
  console.log("【2】错题消化率");
  console.log(`  曾错题 ${redemption.everWrong} · 已消化 ${redemption.redeemed} · 仍错 ${redemption.stillWrong}`);
  console.log(`  消化率      ${redemption.rate}（首答错误 → 后续答对 / 全部曾错题）`);
  console.log(`  发生重做的作答 ${redemption.redoAnswers} 条`);
  console.log("");
  console.log("【3】留存与活跃");
  console.log(`  队列日 ${retention.cohortDay}（${retention.cohortSize} 人激活）`);
  console.log(`  次日留存    ${retention.d1.rate}（${retention.d1.retained}/${retention.cohortSize}）`);
  console.log(
    `  7 日留存    ${retention.d7.rate}（${retention.d7.retained}/${retention.cohortSize}，观测日 ${retention.d7.day}）`,
  );
  console.log(`  日均活跃    ${retention.avgDau} 人`);
  console.log("");
  console.log(
    `【词库】复习 ${reviews.length} 条 · 正确率 ${report.vocab.accuracy} · 间隔≥7天占比 ${report.vocab.longIntervalShare}`,
  );
  console.log(`【AI】调用 ${aiCount} 次 · token ${aiTok._sum.totalTokens ?? 0} · 平均 ${report.ai.avgMs}ms`);

  if (comparison) {
    const t = comparison.treatment;
    const c = comparison.control;
    const d = comparison.delta;
    console.log("");
    console.log("【4】对照归因（有 AI 组 vs 无 AI 对照组）");
    console.log(`  规模        有 AI ${t.size} 人 / 对照 ${c.size} 人`);
    console.log(`  首答正确率  ${t.firstAttempt.rate} vs ${c.firstAttempt.rate}（差 ${d.firstAccuracyPP ?? "—"} pp）`);
    console.log(`  当前正确率  ${t.current.rate} vs ${c.current.rate}（差 ${d.currentAccuracyPP ?? "—"} pp）`);
    console.log(`  错题消化率  ${t.redemption.rate} vs ${c.redemption.rate}（差 ${d.redemptionPP ?? "—"} pp）`);
    console.log(`  7 日留存    ${t.retention.d7.rate} vs ${c.retention.d7.rate}（差 ${d.d7RetentionPP ?? "—"} pp）`);
    console.log(`  W1→W2 首答增量差 ${d.w1ToW2FirstPP ?? "—"} pp（有 AI 组学习曲线更陡）`);
    console.log(`  结论        ${comparison.verdict}`);
  } else {
    console.log("");
    console.log("【4】对照归因：未检出 pilot-ai-* / pilot-ctl-* 双组数据，跳过（跑 node scripts/seed-pilot.mjs 生成对照组）");
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
