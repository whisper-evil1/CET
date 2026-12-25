/**
 * 连续登录天数（真实数据，服务端读写）。
 *
 * 纯函数口径（UTC+8 切日、今天/昨天起算、断签归零）在 login-streak-core.ts，
 * 由 _test_login_streak.mjs 单测；这里只负责落库与查询：
 * - recordLoginDay：登录成功时记一行（同一天重复调用无副作用，唯一键兜底）
 * - getLoginStreak：首页取数，顺带把「今天」补记为登录日并算连续天数
 *
 * 记录落在 LoginDay 表（userId + day 唯一），只查最近 370 天。
 */
import { prisma } from "./prisma";
import {
  LOGIN_TZ_OFFSET_MINUTES,
  calcLoginStreak,
  loginDayIndex,
  loginDayKey,
  loginDayKeyOfIndex,
} from "./login-streak-core";

export { LOGIN_TZ_OFFSET_MINUTES, calcLoginStreak, loginDayIndex, loginDayKey, loginDayKeyOfIndex };

/** 连续天数最多回看一年，没必要为了一行装饰数据全表扫描 */
const LOOKBACK_DAYS = 370;

/** 记一次登录日（同一天重复调用无副作用）；失败不影响登录本身 */
export async function recordLoginDay(userId: string, now: Date = new Date()): Promise<void> {
  try {
    await prisma.loginDay.create({ data: { userId, day: loginDayKey(now) } });
  } catch {
    /* 唯一键冲突 = 今天已记过；其它错误也只是少记一个登录日，不影响登录 */
  }
}

/**
 * 取当前用户的连续登录天数，并顺带把「今天」补记为登录日：
 * 会话有效期 30 天，用户不重新输密码也会每天打开首页，这种「带登录态进站」同样算今天来过。
 */
export async function getLoginStreak(userId: string, now: Date = new Date()): Promise<number> {
  const todayIdx = loginDayIndex(now);
  try {
    await recordLoginDay(userId, now);
    const rows = await prisma.loginDay.findMany({
      where: { userId, day: { gte: loginDayKeyOfIndex(todayIdx - LOOKBACK_DAYS) } },
      select: { day: true },
      orderBy: { day: "desc" },
    });
    return calcLoginStreak(
      rows.map((r) => r.day),
      todayIdx,
    );
  } catch {
    // 表还没建好 / 数据库抖动时不让首页挂掉：首页本身要求已登录，今天这 1 天是真实的
    return 1;
  }
}
