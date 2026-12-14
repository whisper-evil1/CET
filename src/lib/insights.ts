import { prisma } from "./prisma";
import { startOfDay, weekKey, monthKey } from "./period";

/**
 * 「我的 / 收藏 / 排行榜」三页的分析数据装配。
 *
 * 与 vocab-analytics 同一条原则：每一格数字都能追到数据库记录。
 * 这些页面前期只有「计数」——已作答多少、收藏多少——没有形状。
 * 形状（趋势、分布、对比、分位）才是判断依据，所以在这里一次算好，
 * 页面只负责画。
 */

const DAY = 24 * 60 * 60 * 1000;

function dayKey(d: Date) {
  const m = `${d.getMonth() + 1}`.padStart(2, "0");
  const day = `${d.getDate()}`.padStart(2, "0");
  return `${m}-${day}`;
}

function ratio(part: number, whole: number) {
  return whole ? Math.round((part / whole) * 100) : 0;
}

/* ==================================================================
   我的：学习画像
   ================================================================== */

export type LevelStat = { level: string; answered: number; correct: number; accuracy: number };
export type TypeStat = { type: string; answered: number; correct: number; accuracy: number };
export type DayPoint = { key: string; label: string; total: number; correct: number };
/** 错选分布：选了这个选项且答错的次数 */
export type ChoiceTrap = { choice: string; wrong: number; total: number };

export type ProfileInsights = {
  answered: number;
  correct: number;
  accuracy: number;
  byLevel: LevelStat[];
  byType: TypeStat[];
  /** 错选分布：按选项聚合「选错了几次」。选项本身没有对错，只有「选了却错」才算陷阱。 */
  choiceTraps: ChoiceTrap[];
  trend30: DayPoint[];
  weekSpark: number[];
  today: number;
  last7: number;
  /** 近 30 天内的作答总数：用于判断趋势图是否真的为空 */
  last30: number;
  /**
   * 趋势窗口是否已回退到「最后一次活跃」的 30 天。
   * 为 true 时 trend30 画的不是最近 30 天，页面必须把窗口日期说清楚，
   * 否则读者会把一年前的柱子当成上周的数据。
   */
  trendAnchored: boolean;
  /** 趋势窗口的起止日（YYYY-MM-DD），供图表标题标注 */
  trendFrom: string | null;
  trendTo: string | null;
  /** 最近一次作答日期（YYYY-MM-DD）；没有作答为 null */
  lastAt: string | null;
  streakDays: number;
  activeDays30: number;
  favCount: number;
  vocabTotal: number;
  vocabMastered: number;
  latest: {
    number: number;
    paperTitle: string;
    isCorrect: boolean;
    createdAt: string;
  }[];
  rank: { level: string; period: "week" | "month"; rank: number | null; total: number }[];
};

export async function loadProfileInsights(userId: string): Promise<ProfileInsights> {
  const now = new Date();
  const today = startOfDay(now);
  const since30 = new Date(today.getTime() - 29 * DAY);

  const [answers, favCount, vocabTotal, vocabMastered] = await Promise.all([
    prisma.answer.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 5000,
      select: {
        isCorrect: true,
        createdAt: true,
        choice: true,
        question: {
          select: {
            number: true,
            type: true,
            passage: { select: { paper: { select: { title: true, level: true } } } },
          },
        },
      },
    }),
    prisma.favorite.count({ where: { userId } }),
    prisma.vocabWord.count({ where: { userId } }),
    prisma.vocabWord.count({ where: { userId, status: "mastered" } }),
  ]);

  const answered = answers.length;
  const correct = answers.filter((a) => a.isCorrect).length;

  /* 按级别 / 题型 / 错选选项 */
  const levelMap = new Map<string, { answered: number; correct: number }>();
  const typeMap = new Map<string, { answered: number; correct: number }>();
  const choiceMap = new Map<string, { wrong: number; total: number }>();
  for (const a of answers) {
    const lv = a.question.passage.paper.level;
    const lvCell = levelMap.get(lv) ?? { answered: 0, correct: 0 };
    lvCell.answered += 1;
    if (a.isCorrect) lvCell.correct += 1;
    levelMap.set(lv, lvCell);

    const tp = a.question.type?.trim() || "未分类";
    const tpCell = typeMap.get(tp) ?? { answered: 0, correct: 0 };
    tpCell.answered += 1;
    if (a.isCorrect) tpCell.correct += 1;
    typeMap.set(tp, tpCell);

    // 选项陷阱：只统计「选了且答错」。正确作答时的选项不代表干扰力。
    const ch = (a.choice ?? "").trim().toUpperCase();
    if (ch) {
      const cell = choiceMap.get(ch) ?? { wrong: 0, total: 0 };
      cell.total += 1;
      if (!a.isCorrect) cell.wrong += 1;
      choiceMap.set(ch, cell);
    }
  }

  /*
   * 近 30 天趋势（补零）
   *
   * 窗口默认以今天为终点。但题库/演示数据存在「最近一次作答在很久以前」的情况，
   * 那时以今天为终点会画出 30 根空柱子 —— 图没坏，却什么也看不出。
   * 所以先在最近 30 天里数一遍，若为 0 且有历史作答，就把窗口锚到
   * 「最后一次作答」那天往前 30 天，画出来的仍是真实记录，只是窗口不同。
   */
  let winEnd = today;
  const probe = new Map<string, number>();
  for (let i = 0; i < 30; i++) {
    probe.set(dayKey(new Date(since30.getTime() + i * DAY)), 0);
  }
  let recentHits = 0;
  for (const a of answers) {
    const k = dayKey(a.createdAt);
    if (probe.has(k)) {
      probe.set(k, (probe.get(k) ?? 0) + 1);
      recentHits += 1;
    }
  }
  const trendAnchored = recentHits === 0 && answers.length > 0;
  if (trendAnchored) {
    winEnd = startOfDay(new Date(answers[0].createdAt));
  }
  const winStart = new Date(winEnd.getTime() - 29 * DAY);

  const trendMap = new Map<string, { total: number; correct: number }>();
  for (let i = 0; i < 30; i++) {
    trendMap.set(dayKey(new Date(winStart.getTime() + i * DAY)), { total: 0, correct: 0 });
  }
  let todayCount = 0;
  let last7 = 0;
  const since7 = new Date(today.getTime() - 6 * DAY);
  const activeSet = new Set<string>();
  for (const a of answers) {
    const cell = trendMap.get(dayKey(a.createdAt));
    if (cell) {
      cell.total += 1;
      if (a.isCorrect) cell.correct += 1;
    }
    if (a.createdAt >= today) todayCount += 1;
    if (a.createdAt >= since7) last7 += 1;
    activeSet.add(startOfDay(a.createdAt).toISOString());
  }
  const trend30: DayPoint[] = [...trendMap.entries()].map(([key, v]) => ({
    key,
    label: key,
    total: v.total,
    correct: v.correct,
  }));
  const weekSpark = trend30.slice(-7).map((p) => p.total);

  /* 连续活跃天数：从今天或昨天往回数 */
  let streakDays = 0;
  for (let i = 0; i < 400; i++) {
    const key = startOfDay(new Date(today.getTime() - i * DAY)).toISOString();
    if (activeSet.has(key)) streakDays++;
    else if (i === 0) continue;
    else break;
  }

  /* 排行榜名次：四级/六级 × 周/月 四格，只取我的真实名次 */
  const wKey = weekKey(now);
  const mKey = monthKey(now);
  const rank: ProfileInsights["rank"] = [];
  for (const level of ["CET4", "CET6"] as const) {
    for (const period of ["week", "month"] as const) {
      const periodKey = period === "week" ? wKey : mKey;
      const mine = await prisma.userStats.findUnique({
        where: {
          userId_level_periodType_periodKey: { userId, level, periodType: period, periodKey },
        },
        select: { totalScore: true },
      });
      if (!mine) {
        rank.push({ level, period, rank: null, total: 0 });
        continue;
      }
      const [ahead, total] = await Promise.all([
        prisma.userStats.count({
          where: { level, periodType: period, periodKey, totalScore: { gt: mine.totalScore } },
        }),
        prisma.userStats.count({ where: { level, periodType: period, periodKey } }),
      ]);
      rank.push({ level, period, rank: ahead + 1, total });
    }
  }

  return {
    answered,
    correct,
    accuracy: ratio(correct, answered),
    byLevel: [...levelMap.entries()]
      .map(([level, v]) => ({ level, ...v, accuracy: ratio(v.correct, v.answered) }))
      .sort((a, b) => b.answered - a.answered),
    byType: [...typeMap.entries()]
      .map(([type, v]) => ({ type, ...v, accuracy: ratio(v.correct, v.answered) }))
      .sort((a, b) => b.answered - a.answered),
    choiceTraps: [...choiceMap.entries()]
      .map(([choice, v]) => ({ choice, ...v }))
      .sort((a, b) => b.wrong - a.wrong),
    trend30,
    weekSpark,
    today: todayCount,
    last7,
    last30: trend30.reduce((s, p) => s + p.total, 0),
    trendAnchored,
    trendFrom: trend30[0]?.key ?? null,
    trendTo: trend30[trend30.length - 1]?.key ?? null,
    lastAt: answers[0]
      ? new Date(answers[0].createdAt).toLocaleDateString("zh-CN")
      : null,
    streakDays,
    activeDays30: trend30.filter((p) => p.total > 0).length,
    favCount,
    vocabTotal,
    vocabMastered,
    latest: answers.slice(0, 8).map((a) => ({
      number: a.question.number,
      paperTitle: a.question.passage.paper.title,
      isCorrect: a.isCorrect,
      createdAt: a.createdAt.toISOString(),
    })),
    rank,
  };
}

/* ==================================================================
   题型二维视图：错题数 × 正确率
   ------------------------------------------------------------------
   错题本原表只有「错了几道」，看不出「这类题本来就少，所以错得少」。
   补上分母（该题型总作答）之后，才能分出四种情况：
   错得多+正确率低（重点突破）、错得多+正确率高（题量大）、
   错得少+正确率低（样本不足，先多练）、错得少+正确率高（已稳）。
   ================================================================== */

export type TypeCell = {
  type: string;
  answered: number;
  correct: number;
  wrong: number;
  accuracy: number;
};

export async function loadTypeCells(userId: string): Promise<TypeCell[]> {
  const answers = await prisma.answer.findMany({
    where: { userId },
    select: { isCorrect: true, question: { select: { type: true } } },
    take: 8000,
  });
  const map = new Map<string, { answered: number; correct: number }>();
  for (const a of answers) {
    const key = a.question.type?.trim() || "未分类";
    const cell = map.get(key) ?? { answered: 0, correct: 0 };
    cell.answered += 1;
    if (a.isCorrect) cell.correct += 1;
    map.set(key, cell);
  }
  return [...map.entries()]
    .map(([type, v]) => ({
      type,
      answered: v.answered,
      correct: v.correct,
      wrong: v.answered - v.correct,
      accuracy: ratio(v.correct, v.answered),
    }))
    .sort((a, b) => b.wrong - a.wrong);
}

/* ==================================================================
   收藏：结构分析
   ================================================================== */

export type FavoriteInsights = {
  total: number;
  done: number;
  pending: number;
  correctRate: number | null;
  byLevel: { level: string; count: number }[];
  byType: { type: string; count: number }[];
  byPaper: { paperId: string; title: string; level: string; count: number }[];
  timeline: DayPoint[];
  unseenCount: number;
};

export async function loadFavoriteInsights(userId: string): Promise<FavoriteInsights> {
  const now = new Date();
  const today = startOfDay(now);
  const since30 = new Date(today.getTime() - 29 * DAY);

  const rows = await prisma.favorite.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: {
      createdAt: true,
      question: {
        select: {
          id: true,
          type: true,
          answers: { where: { userId }, select: { isCorrect: true } },
          passage: {
            select: { paper: { select: { id: true, title: true, level: true } } },
          },
        },
      },
    },
  });

  let done = 0;
  let correctDone = 0;
  const levelMap = new Map<string, number>();
  const typeMap = new Map<string, number>();
  const paperMap = new Map<string, { paperId: string; title: string; level: string; count: number }>();
  const timelineMap = new Map<string, { total: number; correct: number }>();
  for (let i = 0; i < 30; i++) {
    timelineMap.set(dayKey(new Date(since30.getTime() + i * DAY)), { total: 0, correct: 0 });
  }

  for (const row of rows) {
    const q = row.question;
    const answered = q.answers.length > 0;
    if (answered) {
      done++;
      if (q.answers[0].isCorrect) correctDone++;
    }

    const lv = q.passage.paper.level;
    levelMap.set(lv, (levelMap.get(lv) ?? 0) + 1);

    const tp = q.type?.trim() || "未分类";
    typeMap.set(tp, (typeMap.get(tp) ?? 0) + 1);

    const paper = q.passage.paper;
    const cell = paperMap.get(paper.id) ?? {
      paperId: paper.id,
      title: paper.title,
      level: paper.level,
      count: 0,
    };
    cell.count += 1;
    paperMap.set(paper.id, cell);

    const tl = timelineMap.get(dayKey(row.createdAt));
    if (tl) {
      tl.total += 1;
      tl.correct += 1;
    }
  }

  return {
    total: rows.length,
    done,
    pending: rows.length - done,
    correctRate: done ? ratio(correctDone, done) : null,
    byLevel: [...levelMap.entries()]
      .map(([level, count]) => ({ level, count }))
      .sort((a, b) => b.count - a.count),
    byType: [...typeMap.entries()]
      .map(([type, count]) => ({ type, count }))
      .sort((a, b) => b.count - a.count),
    byPaper: [...paperMap.values()].sort((a, b) => b.count - a.count).slice(0, 8),
    timeline: [...timelineMap.entries()].map(([key, v]) => ({
      key,
      label: key,
      total: v.total,
      correct: 0,
    })),
    unseenCount: rows.length - done,
  };
}
