import { prisma } from "@/lib/prisma";
import { Errors, ok, withApi } from "@/lib/api-helpers";
import { currentUserId } from "@/lib/auth";
import {
  buildDailyAccuracy,
  normalizeDays,
  TZ_OFFSET_MINUTES,
  windowStartMs,
} from "@/lib/daily-accuracy";

export const dynamic = "force-dynamic";

/**
 * GET /api/stats/daily?days=7 —— 当前登录用户近 N 天逐日作答与正确率。
 *
 * 返回 data：
 *   { range: { from, to, days, tzOffsetMinutes }, days: DailyAccuracyDay[], answered, correct, accuracy }
 * 口径见 src/lib/daily-accuracy.ts（与首页服务端渲染共用同一函数，页面与接口不会出现两套数字）。
 *
 * days 参数：1–30 的整数；缺省、非数字、越界都回落到 7，不报错（看板调用方不必先校验）。
 */
export const GET = withApi(async (request: Request) => {
  const userId = await currentUserId();
  if (!userId) return Errors.unauthorized();

  const raw = new URL(request.url).searchParams.get("days");
  const days = normalizeDays(raw);

  const now = new Date();
  const rows = await prisma.answer.findMany({
    where: { userId, createdAt: { gte: new Date(windowStartMs(now, days)) } },
    select: { isCorrect: true, createdAt: true },
    orderBy: { createdAt: "asc" },
  });

  const summary = buildDailyAccuracy(rows, { days, now });
  const first = summary.days[0];
  const last = summary.days[summary.days.length - 1];

  return ok({
    range: {
      from: first?.date ?? null,
      to: last?.date ?? null,
      days,
      tzOffsetMinutes: TZ_OFFSET_MINUTES,
    },
    ...summary,
  });
});
