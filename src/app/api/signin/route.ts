import { prisma } from "@/lib/prisma";
import { Errors, ok, withApi } from "@/lib/api-helpers";
import { currentUserId } from "@/lib/auth";
import { getAdminEmails } from "@/lib/admin";
import { addDays, dateKey, startOfDay } from "@/lib/period";
import { SIGN_IN_EGGS, eggIndexForDay, type SignInEgg } from "@/lib/signin-eggs";

/**
 * 每日签到。
 *
 * 与 /api/checkin 的分工：那边是「做题 ≥5 道」的自动统计，供排行榜使用；
 * 这里是用户主动按下的签到，只服务进站弹窗、连续天数与每日彩蛋。
 * 两张表互不写入，排行榜口径不受影响。
 */

export const dynamic = "force-dynamic";

export type SignInWeek = {
  day: string;
  /** 周几，单字：一二三四五六日 */
  label: string;
  signed: boolean;
  isToday: boolean;
};

export type SignInState = {
  signedToday: boolean;
  /** 连续签到天数：今天签了从今天数，没签则保留到昨天为止的连续 */
  streak: number;
  totalDays: number;
  day: string;
  week: SignInWeek[];
  egg: SignInEgg & { index: number };
};

const WEEK_LABEL = ["日", "一", "二", "三", "四", "五", "六"];

async function snapshot(userId: string): Promise<SignInState> {
  const today = startOfDay(new Date());
  const todayKey = dateKey(today);

  // 一次取最近 60 天足够算 streak 与近 7 天；总量单独 count，避免把全表拉进内存
  const rows = await prisma.signIn.findMany({
    where: { userId },
    orderBy: { day: "desc" },
    take: 60,
    select: { day: true, egg: true },
  });
  const days = new Set(rows.map((r) => r.day));
  const totalDays = await prisma.signIn.count({ where: { userId } });

  let cursor = days.has(todayKey) ? today : addDays(today, -1);
  let streak = 0;
  while (days.has(dateKey(cursor))) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }

  const week: SignInWeek[] = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(today, i - 6);
    const key = dateKey(d);
    return {
      day: key,
      label: WEEK_LABEL[d.getDay()] ?? "",
      signed: days.has(key),
      isToday: key === todayKey,
    };
  });

  const todayRow = rows.find((r) => r.day === todayKey);
  const index = todayRow ? todayRow.egg : eggIndexForDay(todayKey);
  const egg = SIGN_IN_EGGS[index] ?? SIGN_IN_EGGS[0];

  return {
    signedToday: days.has(todayKey),
    streak,
    totalDays,
    day: todayKey,
    week,
    egg: { index, ...egg },
  };
}

/**
 * 管理员不签到。
 *
 * 两层都要拦：前端（site-header）已经不给他签到入口，但那只是藏按钮 ——
 * 直接打这个接口照样能写进 SignIn 表。管理员是运维身份，他的签到混进
 * 「学生签到率 / 连续天数」就是脏数据，而且没人会去追查是谁多签了。
 *
 * 判据用邮箱查白名单而不是看 User 行有没有 role 字段：这个站的管理员身份
 * 就只存在 ADMIN_EMAILS 里（见 lib/admin.ts 顶部那段解释），对齐同一个来源。
 */
async function adminGuard(): Promise<Response | null> {
  const userId = await currentUserId();
  if (!userId) return null;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
  const email = (user?.email ?? "").trim().toLowerCase();
  if (!email) return null;
  if (!getAdminEmails().has(email)) return null;
  return Errors.forbidden();
}

/** GET /api/signin —— 今日是否已签、连续天数、近 7 天、今日彩蛋 */
export const GET = withApi(async () => {
  const userId = await currentUserId();
  if (!userId) return Errors.unauthorized();
  const blocked = await adminGuard();
  if (blocked) return blocked;
  return ok(await snapshot(userId));
});

/** POST /api/signin —— 签一次；重复调用不会重复记天数 */
export const POST = withApi(async () => {
  const userId = await currentUserId();
  if (!userId) return Errors.unauthorized();

  const blocked = await adminGuard();
  if (blocked) return blocked;

  const day = dateKey(new Date());
  let isNew = false;
  try {
    await prisma.signIn.create({ data: { userId, day, egg: eggIndexForDay(day) } });
    isNew = true;
  } catch {
    // @@unique([userId, day]) 命中：今天已经签过，按成功返回当前状态
  }

  const state = await snapshot(userId);
  return ok({ ...state, isNew }, isNew ? "签到成功" : "今天已经签过了");
});
