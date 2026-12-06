import { prisma } from "./prisma";

/**
 * 后台统计口径（唯一实现）。
 *
 * 为什么把口径集中在一个文件：
 *   首页 KPI、趋势图、用户列表的状态标签、详情页的活跃条，
 *   四处都在回答「这个用户算不算活跃」。只要各写一遍，四个地方的数字
 *   就会互相打架（典型现象：KPI 说 8 人活跃，列表只标出 6 个）。
 *   所以「什么算一次行为」「活跃窗口从哪天算起」只在这里定义一次。
 */

/** 后台可选的时间窗（天）。7 是用户最关心的默认值 */
export const RANGE_OPTIONS = [7, 30, 90] as const;
export type RangeDays = (typeof RANGE_OPTIONS)[number];

export function parseRange(raw: string | undefined): RangeDays {
  const n = Number.parseInt(raw ?? "", 10);
  return (RANGE_OPTIONS as readonly number[]).includes(n) ? (n as RangeDays) : 7;
}

/** 当天 00:00（服务器本地时区），用于和 SignIn.day 的「本地日」对齐 */
export function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

/** 本地日历日 YYYY-MM-DD。SignIn.day 用的就是这个格式，不能换成 toISOString() */
export function dayKey(d: Date): string {
  const m = `${d.getMonth() + 1}`.padStart(2, "0");
  const day = `${d.getDate()}`.padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

/** n 天前的 00:00（含当天） */
export function daysAgoStart(n: number): Date {
  const d = startOfDay(new Date());
  d.setDate(d.getDate() - (n - 1));
  return d;
}

export function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

/**
 * 「活跃」的定义：窗口内产生过任意一种可观测行为。
 *   - 作答 Answer
 *   - 签到 SignIn
 *   - 新增生词 VocabWord
 *   - 收藏 Favorite
 *   - 创作 Creation
 *
 * 刻意不把「登录」算进来：这个站的会话是 JWT，登录不落库，
 * 所以拿不到登录流水；用行为代替登录，是这里唯一可靠的近似。
 * 口径要改（比如加收藏），只改这个函数，四个页面自动一致。
 */
type BehaviorRow = { userId: string; createdAt: Date };

async function behaviorsSince(since: Date): Promise<BehaviorRow[]> {
  const [answers, signIns, vocab, favorites, creations] = await Promise.all([
    prisma.answer.findMany({
      where: { createdAt: { gte: since } },
      select: { userId: true, createdAt: true },
    }),
    prisma.signIn.findMany({
      where: { createdAt: { gte: since } },
      select: { userId: true, createdAt: true },
    }),
    prisma.vocabWord.findMany({
      where: { createdAt: { gte: since } },
      select: { userId: true, createdAt: true },
    }),
    prisma.favorite.findMany({
      where: { createdAt: { gte: since } },
      select: { userId: true, createdAt: true },
    }),
    prisma.creation.findMany({
      where: { createdAt: { gte: since } },
      select: { userId: true, createdAt: true },
    }),
  ]);
  return [...answers, ...signIns, ...vocab, ...favorites, ...creations];
}

/** 窗口内活跃用户集合 */
export async function activeUserIds(since: Date): Promise<Set<string>> {
  const rows = await behaviorsSince(since);
  return new Set(rows.map((r) => r.userId));
}

export type DailyPoint = {
  /** YYYY-MM-DD */
  day: string;
  /** 当天新增注册 */
  registered: number;
  /** 当天有行为的去重用户数 */
  active: number;
};

/**
 * 近 N 天逐日序列（含今天，长度固定 N，缺失的日期补 0）。
 *
 * 固定长度很重要：图表按索引画，缺日期会让柱子整体左移，
 * 看起来像「最近几天没人注册」，实际只是数组被压缩了。
 */
export async function dailySeries(days: number): Promise<DailyPoint[]> {
  const start = daysAgoStart(days);
  const [users, behaviors] = await Promise.all([
    prisma.user.findMany({
      where: { createdAt: { gte: start } },
      select: { createdAt: true },
    }),
    behaviorsSince(start),
  ]);

  const buckets: DailyPoint[] = [];
  const index = new Map<string, number>();
  for (let i = 0; i < days; i++) {
    const key = dayKey(addDays(start, i));
    index.set(key, i);
    buckets.push({ day: key, registered: 0, active: 0 });
  }

  for (const u of users) {
    const i = index.get(dayKey(u.createdAt));
    if (i !== undefined) buckets[i].registered += 1;
  }

  // 同一天同一用户多条行为只算一个活跃，用 day|userId 去重
  const seen = new Set<string>();
  for (const b of behaviors) {
    const key = dayKey(b.createdAt);
    const marker = `${key}|${b.userId}`;
    if (seen.has(marker)) continue;
    seen.add(marker);
    const i = index.get(key);
    if (i !== undefined) buckets[i].active += 1;
  }

  return buckets;
}

export type Retention = {
  /** 观察窗口内的注册用户数（分母） */
  cohort: number;
  /** 其中注册后 1~7 天内又回来过的（分子） */
  returned: number;
  /** 百分比；分母为 0 时为 null，界面显示「—」而不是误导性的 0% */
  rate: number | null;
};

/**
 * D7 留存：注册在 7~14 天前的用户，在注册后第 1~7 天里是否回来过。
 *
 * 为什么排除注册当天：注册那一刻必然会做点什么，算进去就接近 100%，
 * 这个指标就失去意义了。所以只认「隔天之后」的回访。
 * 为什么只取 7~14 天前：更早的会被 30 天窗口截断，更晚的观察期不满 7 天。
 */
export async function retentionD7(): Promise<Retention> {
  const now = new Date();
  const from = addDays(startOfDay(now), -14);
  const to = addDays(startOfDay(now), -7);

  const cohortUsers = await prisma.user.findMany({
    where: { createdAt: { gte: from, lt: to } },
    select: { id: true, createdAt: true },
  });
  if (cohortUsers.length === 0) return { cohort: 0, returned: 0, rate: null };

  const ids = cohortUsers.map((u) => u.id);
  const rows = await behaviorsSince(from);
  const byUser = new Map<string, Date[]>();
  for (const r of rows) {
    if (!ids.includes(r.userId)) continue;
    const list = byUser.get(r.userId) ?? [];
    list.push(r.createdAt);
    byUser.set(r.userId, list);
  }

  const DAY = 24 * 60 * 60 * 1000;
  let returned = 0;
  for (const u of cohortUsers) {
    const gapOk = (byUser.get(u.id) ?? []).some((t) => {
      const gap = t.getTime() - u.createdAt.getTime();
      return gap >= DAY && gap <= 7 * DAY;
    });
    if (gapOk) returned += 1;
  }

  return {
    cohort: cohortUsers.length,
    returned,
    rate: Math.round((returned / cohortUsers.length) * 100),
  };
}

/** 环比：本期 vs 上期，上期为 0 时返回 null（避免「+∞%」） */
export function delta(current: number, previous: number): number | null {
  if (!previous) return null;
  return Math.round(((current - previous) / previous) * 100);
}

/**
 * 用户生命周期状态。判定顺序即优先级，先命中先返回：
 *   未激活（never）→ 活跃（7 天内）→ 沉默（30 天内）→ 流失（30 天以上）
 *
 * 「未激活」放最前是刻意的：一个注册后一次都没用过的账号，
 * 说它「沉默」会掩盖真正的问题（注册流程过了、产品没留住）。
 */
export type UserState = "never" | "active" | "dormant" | "churned";

export const STATE_LABEL: Record<UserState, string> = {
  never: "未激活",
  active: "活跃",
  dormant: "沉默",
  churned: "流失",
};

export function classifyUser(
  behaviorCount: number,
  active7: Set<string>,
  active30: Set<string>,
  userId: string,
): UserState {
  if (behaviorCount === 0) return "never";
  if (active7.has(userId)) return "active";
  if (active30.has(userId)) return "dormant";
  return "churned";
}
