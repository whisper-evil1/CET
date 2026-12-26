import { prisma } from "@/lib/prisma";
import { Errors, ok, withApi } from "@/lib/api-helpers";
import { currentUserId } from "@/lib/auth";
import { periodKey, type PeriodType } from "@/lib/period";
import type { LeaderboardEntry } from "@/lib/types";

/**
 * GET /api/leaderboard?level=CET4&period=week[&full=1]
 * level: CET4 | CET6
 * period: week | month
 * full: 默认只回前 50（首页榜单用）；full=1 回全部上榜者（/leaderboard/all 总排名用）
 * 返回：榜单 + 我的排名 + 全体分布摘要
 *
 * 分布摘要（insight）与榜单同源：榜单本身默认只取 50 条，
 * 但「我超过了多少人」必须看全表，所以另跑一遍全量聚合。
 */
export const GET = withApi(async (request: Request) => {
  const meId = await currentUserId();
  if (!meId) return Errors.unauthorized();

  const url = new URL(request.url);
  const level = url.searchParams.get("level") ?? "CET4";
  const period = (url.searchParams.get("period") ?? "week") as PeriodType;
  const full = url.searchParams.get("full") === "1" || url.searchParams.get("full") === "true";

  if (level !== "CET4" && level !== "CET6") return Errors.badRequest("level 必须是 CET4 或 CET6");
  if (period !== "week" && period !== "month") return Errors.badRequest("period 必须是 week 或 month");

  const key = periodKey(period, new Date());

  const [rows, all, myRow] = await Promise.all([
    prisma.userStats.findMany({
      where: { level, periodType: period, periodKey: key },
      orderBy: { totalScore: "desc" },
      ...(full ? {} : { take: 50 }),
      include: { user: { select: { name: true, email: true } } },
    }),
    prisma.userStats.findMany({
      where: { level, periodType: period, periodKey: key },
      select: {
        userId: true,
        totalScore: true,
        accuracy: true,
        checkinDays: true,
        questionCount: true,
      },
      orderBy: { totalScore: "desc" },
    }),
    prisma.userStats.findUnique({
      where: {
        userId_level_periodType_periodKey: {
          userId: meId,
          level,
          periodType: period,
          periodKey: key,
        },
      },
    }),
  ]);

  const list: LeaderboardEntry[] = rows.map((r, i) => ({
    userId: r.userId,
    userName: r.user.name ?? r.user.email ?? "匿名",
    avatar: null,
    totalScore: r.totalScore,
    checkinDays: r.checkinDays,
    accuracy: r.accuracy,
    newVocab: r.newVocab,
    questionCount: r.questionCount,
    rank: i + 1,
  }));

  let me: (LeaderboardEntry & { rank: number | null }) | null = null;
  if (myRow) {
    const ahead = all.filter((r) => r.totalScore > myRow.totalScore).length;
    me = {
      userId: myRow.userId,
      userName: "我",
      avatar: null,
      totalScore: myRow.totalScore,
      checkinDays: myRow.checkinDays,
      accuracy: myRow.accuracy,
      newVocab: myRow.newVocab,
      questionCount: myRow.questionCount,
      rank: ahead + 1,
    };
  }

  /* ---------- 全体分布：分数分位 + 均值中位数 + 我的位置 ---------- */
  const scores = all.map((r) => r.totalScore);
  const total = scores.length;
  const top = scores[0] ?? 0;
  /*
   * 分箱数按人数收敛：固定 6 档在只有 4 个人时会画出 2 个空档，
   * 那两条浅线与「0 人」的刻度读起来像图坏了。人少就少分几档，
   * 保证每档都有意义；档数上限仍是 6。
   */
  const BINS = Math.max(2, Math.min(6, total));
  const span = top > 0 ? top / BINS : 1;
  // 档名取区间下界；分箱按 [lo, hi) 归入，最高分归最后一档
  const bins = Array.from({ length: BINS }).map((_, i) => ({
    key: `b${i}`,
    label: `${Math.round(span * i)}`,
    count: 0,
    mine: false,
    /** 末档含最高分，标个 + 说明上限是开口的 */
    hint: i === BINS - 1 ? "+" : "",
  }));
  for (const s of scores) {
    const idx = Math.min(BINS - 1, Math.floor(s / span));
    bins[idx].count += 1;
  }
  const myBin = myRow && top > 0 ? Math.min(BINS - 1, Math.floor(myRow.totalScore / span)) : null;

  const sorted = [...scores].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length
    ? sorted.length % 2
      ? sorted[mid]
      : (sorted[mid - 1] + sorted[mid]) / 2
    : 0;

  const insight = {
    total,
    top: Math.round(top),
    avg: total ? Math.round(scores.reduce((s, x) => s + x, 0) / total) : 0,
    median: Math.round(median),
    bins: bins.map((b, i) => ({ ...b, mine: myBin === i })),
    /** 我超过了百分之多少的人；未上榜为 null */
    percentile: me?.rank ? Math.max(0, Math.round(((total - me.rank) / total) * 100)) : null,
    /** 距离上一名还差多少分；已是第一则为 0 */
    gapToUp: (() => {
      if (!myRow) return null;
      const better = all.filter((r) => r.totalScore > myRow.totalScore);
      if (better.length === 0) return 0;
      return Math.max(0, Math.round(better[better.length - 1].totalScore - myRow.totalScore));
    })(),
    avgAccuracy: total ? Math.round(all.reduce((s, r) => s + r.accuracy, 0) / total) : 0,
    avgCheckin: total
      ? Math.round((all.reduce((s, r) => s + r.checkinDays, 0) / total) * 10) / 10
      : 0,
    activeUsers: all.filter((r) => r.questionCount > 0).length,
  };

  return ok({ list, me, insight });
});