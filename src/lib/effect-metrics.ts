/**
 * 效果证据口径 · 纯函数（不碰数据库、不碰时钟，可单测）。
 *
 * 与 `scripts/report-effect.mjs` / 管理端效果接口共用同一套判定，
 * 保证「报表、单测、线上看板」三处数字永远同源。
 *
 * 口径定义（与 docs/实测报告_效果证据_*.md 一致）：
 *   首答正确率 = firstIsCorrect=true / 有首答记录的作答
 *   当前正确率 = isCorrect=true / 全部作答（覆盖重做后状态）
 *   错题消化率 = redeemedAt 非空 / firstIsCorrect=false 的作答
 *     —— 仅「首答错 → 后续改对」计消化；首答对后改错再改对不计。
 */

export interface AnswerMetricRow {
  userId: string;
  isCorrect: boolean;
  firstIsCorrect: boolean | null | undefined;
  redeemedAt: Date | string | null | undefined;
  attempts: number | null | undefined;
  createdAt: Date;
  /** 题型，可空 */
  type?: string | null;
}

export interface LoginDayRow {
  userId: string;
  day: string; // YYYY-MM-DD，UTC+8 本地日
}

/** 百分比字符串；分母为 0 时返回 "—"，避免 0% 误导 */
export function pct(part: number, whole: number): string {
  if (!whole) return "—";
  return `${((part / whole) * 100).toFixed(1)}%`;
}

/** 数值比例（0~1）；分母为 0 时返回 null */
export function rate(part: number, whole: number): number | null {
  if (!whole) return null;
  return part / whole;
}

/** UTC+8 本地日 YYYY-MM-DD（与 LoginDay / PlanUsage 同口径） */
export function localDay(d: Date = new Date()): string {
  const t = new Date(d.getTime() + 8 * 3600_000);
  return t.toISOString().slice(0, 10);
}

export function hasFirstAnswer(a: Pick<AnswerMetricRow, "firstIsCorrect">): boolean {
  return a.firstIsCorrect !== null && a.firstIsCorrect !== undefined;
}

/** 是否计为「错题消化」：首答错 且 已由错转对 且 有翻转时间 */
export function isRedeemed(a: Pick<AnswerMetricRow, "firstIsCorrect" | "redeemedAt">): boolean {
  return a.firstIsCorrect === false && Boolean(a.redeemedAt);
}

/** 是否属于「曾错题」池（消化率分母） */
export function isEverWrong(a: Pick<AnswerMetricRow, "firstIsCorrect">): boolean {
  return a.firstIsCorrect === false;
}

export interface AccuracyBlock {
  current: { correct: number; total: number; rate: string };
  firstAttempt: { correct: number; total: number; rate: string };
  byType: { type: string; n: number; ok: number; rate: string }[];
}

export function calcAccuracy(answers: AnswerMetricRow[]): AccuracyBlock {
  const total = answers.length;
  const currentCorrect = answers.filter((a) => a.isCorrect).length;
  const withFirst = answers.filter(hasFirstAnswer);
  const firstCorrect = withFirst.filter((a) => a.firstIsCorrect).length;

  const byTypeMap = new Map<string, { n: number; ok: number }>();
  for (const a of answers) {
    const t = a.type?.trim() || "未分类";
    const b = byTypeMap.get(t) ?? { n: 0, ok: 0 };
    b.n++;
    if (a.isCorrect) b.ok++;
    byTypeMap.set(t, b);
  }

  return {
    current: { correct: currentCorrect, total, rate: pct(currentCorrect, total) },
    firstAttempt: {
      correct: firstCorrect,
      total: withFirst.length,
      rate: pct(firstCorrect, withFirst.length),
    },
    byType: [...byTypeMap.entries()]
      .map(([type, v]) => ({ type, n: v.n, ok: v.ok, rate: pct(v.ok, v.n) }))
      .sort((a, b) => b.n - a.n),
  };
}

export interface WeekBucket {
  key: string;
  n: number;
  ok: number;
  fn: number;
  fok: number;
  rate: string;
  firstRate: string;
}

/**
 * 分周学习效应：按作答时间把窗口均分成最多 3 周（W1/W2/W3）。
 * dayIndex = 从窗口起点起的第几天；week = floor(dayIndex/7)+1，封顶 W3。
 */
export function calcWeekBuckets(answers: AnswerMetricRow[], start: Date, days: number): WeekBucket[] {
  const map = new Map<string, { n: number; ok: number; fn: number; fok: number }>();
  for (const a of answers) {
    const dayIdx = Math.floor((a.createdAt.getTime() - start.getTime()) / 86400_000);
    const w = `W${Math.min(3, Math.max(1, Math.floor(dayIdx / 7) + 1))}`;
    const b = map.get(w) ?? { n: 0, ok: 0, fn: 0, fok: 0 };
    b.n++;
    if (a.isCorrect) b.ok++;
    if (hasFirstAnswer(a)) {
      b.fn++;
      if (a.firstIsCorrect) b.fok++;
    }
    map.set(w, b);
  }
  return [...map.entries()]
    .sort((x, y) => x[0].localeCompare(y[0]))
    .map(([key, v]) => ({
      key,
      n: v.n,
      ok: v.ok,
      fn: v.fn,
      fok: v.fok,
      rate: pct(v.ok, v.n),
      firstRate: pct(v.fok, v.fn),
    }));
}

export interface RedemptionBlock {
  everWrong: number;
  redeemed: number;
  stillWrong: number;
  rate: string;
  redoAnswers: number;
}

export function calcRedemption(answers: AnswerMetricRow[]): RedemptionBlock {
  const everWrong = answers.filter(isEverWrong);
  const redeemed = everWrong.filter(isRedeemed);
  const redoAnswers = answers.filter((a) => (a.attempts ?? 1) > 1).length;
  return {
    everWrong: everWrong.length,
    redeemed: redeemed.length,
    stillWrong: everWrong.length - redeemed.length,
    rate: pct(redeemed.length, everWrong.length),
    redoAnswers,
  };
}

export interface RetentionBlock {
  cohortDay: string;
  cohortSize: number;
  d1: { day: string; retained: number; rate: string };
  d7: { day: string; retained: number; rate: string };
  avgDau: number;
  dauByDay: Record<string, number>;
}

/**
 * 留存：队列日（窗口第 1 天）有登录记录者中，D1 / D7 仍活跃的比例。
 * day0/day1/day7 由 windowDays 索引给出，不在此处读时钟。
 */
export function calcRetention(
  logins: LoginDayRow[],
  windowDays: string[],
): RetentionBlock {
  const day0 = windowDays[0] ?? "";
  const day1 = windowDays[1] ?? day0;
  const day7 = windowDays[Math.min(7, Math.max(0, windowDays.length - 1))];
  const cohort = new Set(logins.filter((l) => l.day === day0).map((l) => l.userId));
  const retained7 = [...cohort].filter((uid) =>
    logins.some((l) => l.userId === uid && l.day === day7),
  );
  const retained1 = [...cohort].filter((uid) =>
    logins.some((l) => l.userId === uid && l.day === day1),
  );
  const dauByDay: Record<string, number> = {};
  let sum = 0;
  for (const d of windowDays) {
    const n = logins.filter((l) => l.day === d).length;
    dauByDay[d] = n;
    sum += n;
  }
  return {
    cohortDay: day0,
    cohortSize: cohort.size,
    d1: { day: day1, retained: retained1.length, rate: pct(retained1.length, cohort.size) },
    d7: { day: day7, retained: retained7.length, rate: pct(retained7.length, cohort.size) },
    avgDau: Number((sum / Math.max(1, windowDays.length)).toFixed(1)),
    dauByDay,
  };
}

export interface DrillCandidate {
  questionId: string;
  paperId: string;
  attempts: number;
  firstWrongAt: Date | string;
}

/**
 * 「今日必做错题」抽样：在未消化的曾错题里优先派最少重做的、最近错的。
 *
 * 排序（稳定、确定性）：
 *   1) attempts 升序（没练过的先练）
 *   2) firstWrongAt 降序（新错题比陈年错题优先）
 *   3) questionId 升序（最终 tie-break，保证可复现）
 */
export function pickDailyDrill<T extends DrillCandidate>(candidates: T[], limit = 5): T[] {
  return [...candidates]
    .sort((a, b) => {
      const at = a.attempts ?? 1;
      const bt = b.attempts ?? 1;
      if (at !== bt) return at - bt;
      const ad = new Date(a.firstWrongAt).getTime();
      const bd = new Date(b.firstWrongAt).getTime();
      if (ad !== bd) return bd - ad;
      return a.questionId.localeCompare(b.questionId);
    })
    .slice(0, Math.max(0, limit));
}

/* ---------------- 对照组归因（无 AI 组 vs 有 AI 组） ---------------- */

export interface CohortInput {
  answers: AnswerMetricRow[];
  logins: LoginDayRow[];
  windowDays: string[];
  start: Date;
  days: number;
  /** 队列人数（留存分母用登录口径，这里给规模做展示） */
  size: number;
  /** 队列名（treatment=用了 AI / control=没用 AI） */
  label: string;
}

export interface CohortSummary {
  label: string;
  size: number;
  firstAttempt: { correct: number; total: number; rate: string };
  current: { correct: number; total: number; rate: string };
  redemption: RedemptionBlock;
  retention: RetentionBlock;
  weeks: WeekBucket[];
}

/** 把一个队列的原始流水汇总成可比指标块（复用上面同口径函数） */
export function summarizeCohort(input: CohortInput): CohortSummary {
  const acc = calcAccuracy(input.answers);
  return {
    label: input.label,
    size: input.size,
    firstAttempt: acc.firstAttempt,
    current: acc.current,
    redemption: calcRedemption(input.answers),
    retention: calcRetention(input.logins, input.windowDays),
    weeks: calcWeekBuckets(input.answers, input.start, input.days),
  };
}

export interface ControlComparison {
  treatment: CohortSummary;
  control: CohortSummary;
  /** 差值 = 处理组 − 对照组，单位百分点（pp）；分母为 0 时给 null */
  delta: {
    firstAccuracyPP: number | null;
    currentAccuracyPP: number | null;
    redemptionPP: number | null;
    d7RetentionPP: number | null;
    w1ToW2FirstPP: number | null;
  };
  /** 一句话归因结论（确定性文案，不调模型） */
  verdict: string;
}

/** 从 "12.3%" 解析出 12.3；"—" 或空返回 null */
function parsePct(s: string): number | null {
  const m = /^([\d.]+)%$/.exec((s ?? "").trim());
  return m ? Number(m[1]) : null;
}

function pp(a: string, b: string): number | null {
  const x = parsePct(a);
  const y = parsePct(b);
  if (x === null || y === null) return null;
  return Number((x - y).toFixed(1));
}

/**
 * 对照组归因：有 AI 组（treatment）对无 AI 组（control）的指标差。
 * 纯函数 —— 同输入同输出；差值只报 pp 不报因果，结论文案写清观察口径。
 */
export function calcControlComparison(
  treatment: CohortInput,
  control: CohortInput,
): ControlComparison {
  const t = summarizeCohort(treatment);
  const c = summarizeCohort(control);

  // W1→W2 首答提升（组内学习曲线），两组各自算再相减
  const w1 = t.weeks.find((w) => w.key === "W1");
  const w2 = t.weeks.find((w) => w.key === "W2");
  const cw1 = c.weeks.find((w) => w.key === "W1");
  const cw2 = c.weeks.find((w) => w.key === "W2");
  const tRise = w1 && w2 ? pp(w2.firstRate, w1.firstRate) : null;
  const cRise = cw1 && cw2 ? pp(cw2.firstRate, cw1.firstRate) : null;
  const w1ToW2FirstPP =
    tRise !== null && cRise !== null ? Number((tRise - cRise).toFixed(1)) : null;

  const delta = {
    firstAccuracyPP: pp(t.firstAttempt.rate, c.firstAttempt.rate),
    currentAccuracyPP: pp(t.current.rate, c.current.rate),
    redemptionPP: pp(t.redemption.rate, c.redemption.rate),
    d7RetentionPP: pp(t.retention.d7.rate, c.retention.d7.rate),
    w1ToW2FirstPP,
  };

  const positive = [
    delta.firstAccuracyPP !== null && delta.firstAccuracyPP > 0,
    delta.redemptionPP !== null && delta.redemptionPP > 0,
    delta.d7RetentionPP !== null && delta.d7RetentionPP > 0,
    delta.w1ToW2FirstPP !== null && delta.w1ToW2FirstPP > 0,
  ].filter(Boolean).length;

  const verdict =
    positive >= 3
      ? `有 AI 组在 ${positive}/4 项指标上高于无 AI 组，差异方向一致；样本为观察性对比，未随机分组，结论按相关性表述。`
      : positive >= 1
        ? `有 AI 组仅 ${positive}/4 项指标高于无 AI 组，优势不一致；需扩大样本或改随机分组后再判。`
        : "两组指标无一致优势，当前样本不足以支持 AI 干预有效；需扩大样本或延长窗口。";

  return { treatment: t, control: c, delta, verdict };
}
