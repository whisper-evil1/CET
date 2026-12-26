import { prisma } from "@/lib/prisma";
import { getAdminIdentity } from "@/lib/admin";
import { Errors, ok, withApi } from "@/lib/api-helpers";
import {
  calcAccuracy,
  calcRedemption,
  calcRetention,
  calcWeekBuckets,
  localDay,
} from "@/lib/effect-metrics";

/**
 * GET /api/admin/effects —— 效果证据指标（管理端/校园版教师看板）。
 * 与 `scripts/report-effect.mjs` 共用 `effect-metrics` 纯函数，口径同源。
 *
 * Query: ?days=14（默认 14，范围 1~90）
 */
export const GET = withApi(async (request: Request) => {
  const admin = await getAdminIdentity();
  if (!admin) return Errors.forbidden();

  const url = new URL(request.url);
  const days = Math.min(90, Math.max(1, Number(url.searchParams.get("days") ?? 14) || 14));

  const END = new Date();
  END.setHours(23, 59, 59, 999);
  const START = new Date(END.getTime() - (days - 1) * 86400_000);
  START.setHours(0, 0, 0, 0);
  const window = { gte: START, lte: END };

  const [answers, loginDays] = await Promise.all([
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
  ]);

  const rows = answers.map((a) => ({
    userId: a.userId,
    isCorrect: a.isCorrect,
    firstIsCorrect: a.firstIsCorrect,
    redeemedAt: a.redeemedAt,
    attempts: a.attempts,
    createdAt: a.createdAt,
    type: a.question.type,
  }));

  const windowDays: string[] = [];
  for (let i = 0; i < days; i++) {
    windowDays.push(localDay(new Date(START.getTime() + i * 86400_000)));
  }

  return ok({
    window: {
      start: START.toISOString().slice(0, 10),
      end: END.toISOString().slice(0, 10),
      days,
    },
    sample: {
      users: new Set(rows.map((r) => r.userId)).size,
      answers: rows.length,
    },
    accuracy: calcAccuracy(rows),
    byWeek: calcWeekBuckets(rows, START, days),
    redemption: calcRedemption(rows),
    retention: calcRetention(loginDays, windowDays),
  });
});
