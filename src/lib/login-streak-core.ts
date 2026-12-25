/**
 * 连续登录天数：纯函数部分（不依赖数据库，可在 node 里直接 import 做单测）。
 *
 * 口径：
 * - 一个「登录日」= 用户成功登录（密码 / 验证码任一路），或带着登录态打开首页的那一天；
 *   日期按固定 UTC+8 切分（与 daily-accuracy 同口径，不依赖服务器本地时区）。
 * - 连续天数 = 从今天往前连续有登录日的天数；今天还没记录时从昨天往前数
 *   （今天还没过完，不提前算断签）；昨天也没有则为 0。
 *
 * 读写数据库的 recordLoginDay / getLoginStreak 在同目录 login-streak.ts。
 */

export const LOGIN_TZ_OFFSET_MINUTES = 480;
const DAY_MS = 86_400_000;

/** UTC+8 的日期序号：自 1970-01-01 起的天数 */
export function loginDayIndex(now: Date): number {
  return Math.floor((now.getTime() + LOGIN_TZ_OFFSET_MINUTES * 60_000) / DAY_MS);
}

/** 日期序号 → YYYY-MM-DD */
export function loginDayKeyOfIndex(idx: number): string {
  return new Date(idx * DAY_MS).toISOString().slice(0, 10);
}

/** UTC+8 日期键 YYYY-MM-DD */
export function loginDayKey(now: Date): string {
  return loginDayKeyOfIndex(loginDayIndex(now));
}

/**
 * 由「有登录记录的日期集合」算连续天数。
 * todayIdx 是今天（UTC+8）的日期序号；今天有记录从今天数，没有但从昨天起连续则从昨天数。
 */
export function calcLoginStreak(days: Iterable<string>, todayIdx: number): number {
  const set = new Set(days);
  let cursor = set.has(loginDayKeyOfIndex(todayIdx)) ? todayIdx : todayIdx - 1;
  let streak = 0;
  while (set.has(loginDayKeyOfIndex(cursor))) {
    streak += 1;
    cursor -= 1;
  }
  return streak;
}
