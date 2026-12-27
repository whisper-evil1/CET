/**
 * 连续登录天数（真实数据，服务端读写）。
 *
 * 纯函数口径（UTC+8 切日、今天/昨天起算、断签归零）在 login-streak-core.ts，
 * 由 _test_login_streak.mjs 单测；这里只负责落库与查询：
 * - recordLoginDay：登录成功时记一行（同一天重复调用无副作用，唯一键兜底）
 * - backfillLoginDays：老用户历史登录日回填（LoginDay 表是这一版才加的，用历史真实记录补记）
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

/** YYYY-MM-DD 格式校验（SignIn.day 是历史遗留下来的字符串列） */
const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 记一次登录日（同一天重复调用无副作用）；失败不影响登录本身 */
export async function recordLoginDay(userId: string, now: Date = new Date()): Promise<void> {
  try {
    const day = loginDayKey(now);
    // upsert：并发进首页时 create 会撞 (userId, day) 唯一键并打出 prisma:error 日志
    await prisma.loginDay.upsert({
      where: { userId_day: { userId, day } },
      create: { userId, day },
      update: {},
    });
  } catch {
    /* 其它错误也只是少记一个登录日，不影响登录 */
  }
}

/**
 * 历史登录日回填（幂等：只补缺，已有行一律原样保留，不删不改）。
 *
 * 为什么需要：LoginDay 表是「首页连续登录天数」这一版才加的，之前没有记录过登录日。
 * 如果只从今天开始记，线上老用户第一次进首页只会被记上「今天」，一律显示「连续 1 天」，
 * 把他们真实来过的历史抹掉了。
 *
 * 口径：那天只要做过「必须登录才能产生」的真实行为，就算那天登录过——
 *   注册当天（User.createdAt）、每日签到（SignIn.day）、作答（Answer）、每日一练（Checkin）、
 *   评论（Comment）、加生词（VocabWord）、复习流水（VocabReview）、收藏（Favorite）、创作（Creation）。
 *   时间戳一律折算成 UTC+8 自然日（与 streak 同口径）；晚于今天的记录丢弃（防时钟偏差）。
 * 今天刚注册的账号没有「更早的历史」可补，直接返回 0——避免它每次进首页都白查一遍。
 *
 * 返回新写入的行数。与 scripts/backfill-login-days.mjs（全量批量版）口径一致。
 */
export async function backfillLoginDays(userId: string, now: Date = new Date()): Promise<number> {
  const todayKey = loginDayKey(now);
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { createdAt: true } });
  if (!user) return 0;
  const regKey = loginDayKey(user.createdAt);
  if (regKey >= todayKey) return 0;

  const [signIns, answers, checkins, comments, words, reviews, favorites, creations] = await Promise.all([
    prisma.signIn.findMany({ where: { userId }, select: { day: true } }),
    prisma.answer.findMany({ where: { userId }, select: { createdAt: true } }),
    prisma.checkin.findMany({ where: { userId }, select: { date: true } }),
    prisma.comment.findMany({ where: { userId }, select: { createdAt: true } }),
    prisma.vocabWord.findMany({ where: { userId }, select: { createdAt: true } }),
    prisma.vocabReview.findMany({ where: { userId }, select: { createdAt: true } }),
    prisma.favorite.findMany({ where: { userId }, select: { createdAt: true } }),
    prisma.creation.findMany({ where: { userId }, select: { createdAt: true } }),
  ]);

  const days = new Set<string>([regKey]);
  for (const r of signIns) {
    if (DAY_KEY_RE.test(r.day) && r.day <= todayKey) days.add(r.day);
  }
  const times = [
    ...answers.map((r) => r.createdAt),
    ...checkins.map((r) => r.date),
    ...comments.map((r) => r.createdAt),
    ...words.map((r) => r.createdAt),
    ...reviews.map((r) => r.createdAt),
    ...favorites.map((r) => r.createdAt),
    ...creations.map((r) => r.createdAt),
  ];
  for (const t of times) {
    const k = loginDayKey(t);
    if (k <= todayKey) days.add(k);
  }

  const existing = await prisma.loginDay.findMany({ where: { userId }, select: { day: true } });
  const have = new Set(existing.map((r) => r.day));
  const fresh = [...days].filter((d) => !have.has(d)).sort();
  if (fresh.length === 0) return 0;
  try {
    const res = await prisma.loginDay.createMany({ data: fresh.map((day) => ({ userId, day })) });
    return res.count;
  } catch {
    // 并发请求同时回填时唯一键冲突会让整批失败：另一路已经写进去了，按已补齐处理；下次进首页还能再补
    return 0;
  }
}

/**
 * 取当前用户的连续登录天数，并顺带把「今天」补记为登录日：
 * 会话有效期 30 天，用户不重新输密码也会每天打开首页，这种「带登录态进站」同样算今天来过。
 *
 * 老用户第一次取数（或启动补记没跑成）时，LoginDay 里还没有任何早于今天的行，
 * 先用历史真实记录补记一次；补完该用户至少有「注册日」一行早于今天，所以只会补一次。
 */
export async function getLoginStreak(userId: string, now: Date = new Date()): Promise<number> {
  const todayIdx = loginDayIndex(now);
  const todayKey = loginDayKeyOfIndex(todayIdx);
  try {
    const older = await prisma.loginDay.count({ where: { userId, day: { lt: todayKey } } });
    if (older === 0) await backfillLoginDays(userId, now);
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
