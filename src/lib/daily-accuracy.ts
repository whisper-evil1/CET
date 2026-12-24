/**
 * 逐日作答正确率（纯函数：不碰数据库、不读框架、不依赖服务器本地时区）。
 *
 * 口径（首页「近 7 天正确率」与 /api/stats/daily 共用同一份实现，保证页面与接口数字一致）：
 * - 数据源是 Answer 表：`@@unique([userId, questionId])`，重新作答会 upsert 覆盖，
 *   所以每行就是「该题最近一次作答」。这里按天的 isCorrect 汇总，不等于作答流水次数。
 * - 「一天」按固定时区切分，默认 UTC+8（用户所在时区）。容器/服务器本地时区可能是 UTC，
 *   直接用 setHours(0) 会把北京时间 00:00–08:00 的作答算到前一天，所以显式带偏移。
 * - 某天没有作答 → accuracy 为 null（前端画空柱 + 「—」），不补 0、不拿均值或邻居填充。
 * - 正确率 = Math.round(correct / answered * 100)。
 */

/** 日界时区偏移（分钟）：+480 = Asia/Shanghai（UTC+8） */
export const TZ_OFFSET_MINUTES = 480;

/** 一天毫秒数（不处理夏令时：中国无夏令时，固定偏移下恒定） */
export const DAY_MS = 86_400_000;

/** 接口与首页允许查询的最大天数 */
export const MAX_RANGE_DAYS = 30;

/** 首页「近 7 天正确率」柱图固定取 7 天 */
export const HOME_TREND_DAYS = 7;

export type DailyAccuracyDay = {
  /** 民用日期 YYYY-MM-DD（按 TZ_OFFSET_MINUTES 切分） */
  date: string;
  /** 0=周日 … 6=周六 */
  weekday: number;
  answered: number;
  correct: number;
  /** 0–100 的整数；当天 0 作答时为 null */
  accuracy: number | null;
  isToday: boolean;
};

export type DailyAccuracySummary = {
  days: DailyAccuracyDay[];
  answered: number;
  correct: number;
  /** 0–100；整窗 0 作答时为 null */
  accuracy: number | null;
};

export type DailyAnswerRow = {
  isCorrect: boolean;
  createdAt: Date | string | number;
};

function toMs(value: Date | string | number): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return value;
  return new Date(value).getTime();
}

/** 该时刻在目标时区的「整天序号」（相对 epoch 的天数），用于按天做差与比较 */
function civilDayIndex(ts: number, tzOffsetMinutes: number): number {
  const shifted = ts + tzOffsetMinutes * 60_000;
  return Math.floor(shifted / DAY_MS);
}

/** 整天序号 → 民用日期字符串 YYYY-MM-DD */
function dayIndexToKey(dayIndex: number): string {
  return new Date(dayIndex * DAY_MS).toISOString().slice(0, 10);
}

/** 日期字符串 YYYY-MM-DD → 整天序号 */
export function dayKeyToIndex(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / DAY_MS);
}

/** 该时刻落在哪个民用日期（YYYY-MM-DD） */
export function dayKeyOf(ts: number, tzOffsetMinutes = TZ_OFFSET_MINUTES): string {
  return dayIndexToKey(civilDayIndex(ts, tzOffsetMinutes));
}

/** 民用日期对应的星期几：0=周日 … 6=周六 */
export function weekdayOfDayKey(key: string): number {
  return new Date(dayKeyToIndex(key) * DAY_MS).getUTCDay();
}

/**
 * 窗口起点（含）：窗口最后一天是 now 所在民用日期，共 days 天。
 * 返回真实时间戳（毫秒），可直接用于 `createdAt: { gte: new Date(start) }`。
 */
export function windowStartMs(
  now: Date | number,
  days: number,
  tzOffsetMinutes = TZ_OFFSET_MINUTES,
): number {
  const tz = tzOffsetMinutes;
  const nowTs = now instanceof Date ? now.getTime() : now;
  const today = civilDayIndex(nowTs, tz);
  return (today - (days - 1)) * DAY_MS - tz * 60_000;
}

/** 校验并归一化 days 参数：非数字 / 越界一律回默认值 */
export function normalizeDays(raw: unknown, fallback = HOME_TREND_DAYS): number {
  const n = typeof raw === "number" ? raw : Number(raw);
  if (raw === null || raw === undefined || raw === "" || !Number.isFinite(n)) return fallback;
  if (n < 1 || n > MAX_RANGE_DAYS) return fallback;
  return Math.floor(n);
}

/**
 * 把作答记录按天聚合为窗口内逐日正确率，按日期升序（最早 → 今天）。
 * 窗口外的记录会被忽略（调用方通常已用 windowStartMs 过滤过，这里再做一层防御）。
 */
export function buildDailyAccuracy(
  rows: ReadonlyArray<DailyAnswerRow>,
  opts: { days?: number; now?: Date | number; tzOffsetMinutes?: number } = {},
): DailyAccuracySummary {
  const days = normalizeDays(opts.days ?? HOME_TREND_DAYS);
  const tz = opts.tzOffsetMinutes ?? TZ_OFFSET_MINUTES;
  const nowTs =
    opts.now instanceof Date ? opts.now.getTime() : typeof opts.now === "number" ? opts.now : Date.now();

  const todayIdx = civilDayIndex(nowTs, tz);
  const firstIdx = todayIdx - (days - 1);

  const buckets = new Map<number, { answered: number; correct: number }>();
  for (let idx = firstIdx; idx <= todayIdx; idx++) buckets.set(idx, { answered: 0, correct: 0 });

  let answered = 0;
  let correct = 0;
  for (const row of rows) {
    const ts = toMs(row.createdAt);
    if (!Number.isFinite(ts)) continue;
    const bucket = buckets.get(civilDayIndex(ts, tz));
    if (!bucket) continue;
    bucket.answered += 1;
    if (row.isCorrect) bucket.correct += 1;
    answered += 1;
    if (row.isCorrect) correct += 1;
  }

  const out: DailyAccuracyDay[] = [];
  for (let idx = firstIdx; idx <= todayIdx; idx++) {
    const bucket = buckets.get(idx)!;
    const date = dayIndexToKey(idx);
    out.push({
      date,
      weekday: weekdayOfDayKey(date),
      answered: bucket.answered,
      correct: bucket.correct,
      accuracy: bucket.answered ? Math.round((bucket.correct / bucket.answered) * 100) : null,
      isToday: idx === todayIdx,
    });
  }

  return {
    days: out,
    answered,
    correct,
    accuracy: answered ? Math.round((correct / answered) * 100) : null,
  };
}

/** 柱高（px）：与首页 `.ai-cols` 140px 高度预留（数值 10 + 间距 8 + 日 10 = 28）后的可用高度对齐 */
export const BAR_MAX_PX = 104;
export const BAR_EMPTY_PX = 4;

/** 某天正确率 → 柱高像素；无数据为 4px 占位，0% 为 6px 最小可见柱 */
export function barHeightPx(accuracy: number | null): number {
  if (accuracy === null) return BAR_EMPTY_PX;
  return Math.max(6, Math.round((Math.min(100, Math.max(0, accuracy)) / 100) * BAR_MAX_PX));
}
