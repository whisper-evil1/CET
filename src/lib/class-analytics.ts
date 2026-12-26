import { prisma } from "./prisma";
import { addDays, dayKey, daysAgoStart, startOfDay } from "./admin-stats";

/**
 * 班级学情聚合（唯一口径）。
 *
 * 为什么单独一个文件：
 *   班级页的 KPI、成员表、趋势图、AI 诊断、导出，五处都在回答「这个班现在学得怎么样」。
 *   只要各写一遍 SQL，五个地方的数字就会互相打架（典型现象：页面说正确率 43%，
 *   AI 说 52%）。所以「什么算一次作答」「活跃怎么算」只在这里定义一次。
 *
 * 与现有 admin-stats 同源：活跃口径沿用「作答 / 签到 / 生词 / 收藏 / 创作」任一行为。
 * 班级是「真实存在的学生集合」—— 教务班级、课程班级，名单由管理员手工维护。
 */

export const CLASS_RANGE_OPTIONS = [7, 30, 90] as const;
export type ClassRange = (typeof CLASS_RANGE_OPTIONS)[number];

export function parseClassRange(raw: string | number | undefined): ClassRange {
  const n = Number.parseInt(String(raw ?? ""), 10);
  return (CLASS_RANGE_OPTIONS as readonly number[]).includes(n) ? (n as ClassRange) : 30;
}

export type ClassMemberRow = {
  userId: string;
  email: string;
  name: string | null;
  joinedAt: string;
  /** 窗口内作答数 */
  answered: number;
  correct: number;
  /** 正确率；窗口内无作答为 null */
  accuracy: number | null;
  /** 窗口内活跃天数（有作答的天数） */
  activeDays: number;
  /** 窗口内新增生词 */
  newVocab: number;
  /** 最近一次作答时间（ISO） */
  lastAt: string | null;
};

export type ClassTypeStat = {
  type: string;
  answered: number;
  correct: number;
  accuracy: number;
  /** 该题型在全班作答中的占比（%） */
  share: number;
};

export type ClassDayPoint = {
  day: string;
  answered: number;
  correct: number;
};

export type ClassMemberState =
  | "stalled" // 入班后零作答
  | "inactive" // 有过作答，但窗口内无行为
  | "active"; // 窗口内有作答

export type ClassSnapshot = {
  /** 班级元信息 */
  classId: string;
  name: string;
  grade: string | null;
  note: string | null;
  createdAt: string;
  /** 聚合窗口（天） */
  rangeDays: number;
  /** 生成时间 ISO */
  generatedAt: string;

  /* ----- 规模 ----- */
  memberCount: number;
  /** 窗口内作答人数 */
  answeredMembers: number;
  /** 入班未作答人数 */
  neverAnsweredMembers: number;
  /** 窗口内活跃（任意行为）人数 */
  activeMembers: number;

  /* ----- 作答 ----- */
  answered: number;
  correct: number;
  /** 全班正确率；窗口内无作答为 null（不让 0% 冒充） */
  accuracy: number | null;

  /* ----- 参与度 ----- */
  /** 窗口内人均作答 */
  avgPerMember: number;
  /** 答过题的人均作答 */
  avgPerAnsweredMember: number;
  /** 窗口内人均活跃天数 */
  avgActiveDays: number;
  /** 有作答的成员里，活跃天数 < 3 的天数占比（参与不足的占比） */
  shallowLearners: number;
  /** 今日到期待复习词总数（全班子集词库） */
  dueToday: number;
  vocabTotal: number;
  vocabMastered: number;

  /* ----- 结构 ----- */
  byType: ClassTypeStat[];
  byLevel: { level: string; answered: number; correct: number; accuracy: number }[];
  /** 逐日作答量（固定 rangeDays 天，缺的补 0） */
  trend: ClassDayPoint[];
  /** 最高单日作答，图表归一用 */
  peakDay: number;
  /** 连续有作答的天数（从今天往前数） */
  streakDays: number;
  /** 窗口内每天都有至少一人作答的天数 */
  activeDaysInWindow: number;

  /* ----- 成员 ----- */
  members: ClassMemberRow[];

  /* ----- 数据可信度 ----- */
  /** 窗口内作答样本是否足够支撑结论（< 30 题时分析要提示样本不足） */
  sufficientSample: boolean;
  /** 一句人话总结数据规模，AI 与 UI 共用 */
  dataNote: string;
};

/** 取班级成员 userId 集合（校验用） */
export async function classMemberIds(classId: string): Promise<string[]> {
  const rows = await prisma.classMember.findMany({
    where: { classId },
    select: { userId: true },
  });
  return rows.map((r) => r.userId);
}

type RawAnswer = {
  userId: string;
  isCorrect: boolean;
  createdAt: Date;
  question: { type: string | null; passage: { paper: { level: string } } };
};

/**
 * 聚合一个班级在窗口内的学情快照。
 *
 * 所有查询都以「班级成员」为范围；没有成员时返回可读的空快照（不抛错），
 * 页面与 Agent 拿到空快照都能给出「先加学生」的提示，而不是白屏。
 */
export async function loadClassSnapshot(
  classId: string,
  rangeDays: number = 30,
): Promise<ClassSnapshot | null> {
  const range = parseClassRange(rangeDays);
  const cls = await prisma.classRoom.findUnique({
    where: { id: classId },
    select: {
      id: true,
      name: true,
      grade: true,
      note: true,
      createdAt: true,
      members: {
        select: {
          userId: true,
          joinedAt: true,
          user: { select: { id: true, email: true, name: true } },
        },
        orderBy: { joinedAt: "asc" },
      },
    },
  });
  if (!cls) return null;

  const now = new Date();
  const since = daysAgoStart(range);
  const memberIds = cls.members.map((m) => m.userId);

  const empty: ClassSnapshot = {
    classId: cls.id,
    name: cls.name,
    grade: cls.grade,
    note: cls.note,
    createdAt: cls.createdAt.toISOString(),
    rangeDays: range,
    generatedAt: now.toISOString(),
    memberCount: memberIds.length,
    answeredMembers: 0,
    neverAnsweredMembers: memberIds.length,
    activeMembers: 0,
    answered: 0,
    correct: 0,
    accuracy: null,
    avgPerMember: 0,
    avgPerAnsweredMember: 0,
    avgActiveDays: 0,
    shallowLearners: 0,
    dueToday: 0,
    vocabTotal: 0,
    vocabMastered: 0,
    byType: [],
    byLevel: [],
    trend: [],
    peakDay: 0,
    streakDays: 0,
    activeDaysInWindow: 0,
    members: cls.members.map((m) => ({
      userId: m.userId,
      email: m.user.email,
      name: m.user.name,
      joinedAt: m.joinedAt.toISOString(),
      answered: 0,
      correct: 0,
      accuracy: null,
      activeDays: 0,
      newVocab: 0,
      lastAt: null,
    })),
    sufficientSample: false,
    dataNote: memberIds.length ? "班级还没有任何作答记录" : "班级还没有成员",
  };
  if (memberIds.length === 0) return empty;

  const [answers, vocabRows, behaviors] = await Promise.all([
    prisma.answer.findMany({
      where: { userId: { in: memberIds }, createdAt: { gte: since } },
      select: {
        userId: true,
        isCorrect: true,
        createdAt: true,
        question: { select: { type: true, passage: { select: { paper: { select: { level: true } } } } } },
      },
    }),
    prisma.vocabWord.findMany({
      where: { userId: { in: memberIds } },
      select: { userId: true, status: true, createdAt: true, dueAt: true },
    }),
    // 活跃口径与 admin-stats 一致：窗口内作答 / 签到 / 生词 / 收藏 / 创作任一
    Promise.all([
      prisma.answer.findMany({
        where: { userId: { in: memberIds }, createdAt: { gte: since } },
        select: { userId: true },
      }),
      prisma.signIn.findMany({
        where: { userId: { in: memberIds }, createdAt: { gte: since } },
        select: { userId: true },
      }),
      prisma.vocabWord.findMany({
        where: { userId: { in: memberIds }, createdAt: { gte: since } },
        select: { userId: true },
      }),
      prisma.favorite.findMany({
        where: { userId: { in: memberIds }, createdAt: { gte: since } },
        select: { userId: true },
      }),
      prisma.creation.findMany({
        where: { userId: { in: memberIds }, createdAt: { gte: since } },
        select: { userId: true },
      }),
    ]),
  ]);

  /* ---------- 逐成员 ---------- */
  const perUser = new Map<
    string,
    { answered: number; correct: number; days: Set<string>; lastAt: Date | null }
  >();
  for (const id of memberIds) perUser.set(id, { answered: 0, correct: 0, days: new Set(), lastAt: null });

  for (const a of answers as RawAnswer[]) {
    const e = perUser.get(a.userId);
    if (!e) continue;
    e.answered += 1;
    if (a.isCorrect) e.correct += 1;
    e.days.add(dayKey(a.createdAt));
    if (!e.lastAt || a.createdAt > e.lastAt) e.lastAt = a.createdAt;
  }

  const newVocabByUser = new Map<string, number>();
  let dueToday = 0;
  let vocabTotal = 0;
  let vocabMastered = 0;
  for (const v of vocabRows) {
    vocabTotal += 1;
    if (v.status === "mastered") vocabMastered += 1;
    if (v.dueAt && v.dueAt <= now && v.status !== "mastered") dueToday += 1;
    if (v.createdAt >= since) {
      newVocabByUser.set(v.userId, (newVocabByUser.get(v.userId) ?? 0) + 1);
    }
  }

  const members: ClassMemberRow[] = cls.members.map((m) => {
    const e = perUser.get(m.userId)!;
    return {
      userId: m.userId,
      email: m.user.email,
      name: m.user.name,
      joinedAt: m.joinedAt.toISOString(),
      answered: e.answered,
      correct: e.correct,
      accuracy: e.answered ? Math.round((e.correct / e.answered) * 100) : null,
      activeDays: e.days.size,
      newVocab: newVocabByUser.get(m.userId) ?? 0,
      lastAt: e.lastAt ? e.lastAt.toISOString() : null,
    };
  });

  /* ---------- 作答汇总 ---------- */
  const answered = answers.length;
  const correct = answers.filter((a) => a.isCorrect).length;
  const accuracy = answered ? Math.round((correct / answered) * 100) : null;

  const answeredMembers = members.filter((m) => m.answered > 0).length;
  const activeSet = new Set<string>();
  for (const arr of behaviors) for (const r of arr) activeSet.add(r.userId);

  /* ---------- 结构 ---------- */
  const typeMap = new Map<string, { answered: number; correct: number }>();
  const levelMap = new Map<string, { answered: number; correct: number }>();
  for (const a of answers as RawAnswer[]) {
    const t = a.question.type?.trim() || "未分题型";
    const te = typeMap.get(t) ?? { answered: 0, correct: 0 };
    te.answered += 1;
    if (a.isCorrect) te.correct += 1;
    typeMap.set(t, te);

    const lv = a.question.passage?.paper?.level || "未分级";
    const le = levelMap.get(lv) ?? { answered: 0, correct: 0 };
    le.answered += 1;
    if (a.isCorrect) le.correct += 1;
    levelMap.set(lv, le);
  }
  const byType: ClassTypeStat[] = [...typeMap.entries()]
    .map(([type, v]) => ({
      type,
      answered: v.answered,
      correct: v.correct,
      accuracy: Math.round((v.correct / v.answered) * 100),
      share: answered ? Math.round((v.answered / answered) * 100) : 0,
    }))
    .sort((a, b) => b.answered - a.answered);
  const byLevel = [...levelMap.entries()]
    .map(([level, v]) => ({
      level,
      answered: v.answered,
      correct: v.correct,
      accuracy: Math.round((v.correct / v.answered) * 100),
    }))
    .sort((a, b) => b.answered - a.answered);

  /* ---------- 趋势 ---------- */
  const dayMap = new Map<string, { answered: number; correct: number }>();
  for (const a of answers as RawAnswer[]) {
    const k = dayKey(a.createdAt);
    const e = dayMap.get(k) ?? { answered: 0, correct: 0 };
    e.answered += 1;
    if (a.isCorrect) e.correct += 1;
    dayMap.set(k, e);
  }
  const trend: ClassDayPoint[] = [];
  const start = startOfDay(since);
  for (let i = 0; i < range; i++) {
    const k = dayKey(addDays(start, i));
    const e = dayMap.get(k);
    trend.push({ day: k, answered: e?.answered ?? 0, correct: e?.correct ?? 0 });
  }
  const peakDay = Math.max(0, ...trend.map((t) => t.answered));
  const activeDaysInWindow = trend.filter((t) => t.answered > 0).length;

  let streakDays = 0;
  for (let i = trend.length - 1; i >= 0; i--) {
    if (trend[i].answered > 0) streakDays += 1;
    else break;
  }

  /* ---------- 参与度 ---------- */
  const avgPerMember = members.length ? Math.round((answered / members.length) * 10) / 10 : 0;
  const avgPerAnsweredMember = answeredMembers
    ? Math.round((answered / answeredMembers) * 10) / 10
    : 0;
  const avgActiveDays = members.length
    ? Math.round((members.reduce((s, m) => s + m.activeDays, 0) / members.length) * 10) / 10
    : 0;
  // 「浅度参与」：窗口内作答过，但活跃天数不到 3 天（一周七天里连三天都没凑齐）
  const shallowLearners = members.filter((m) => m.answered > 0 && m.activeDays < 3).length;

  const sufficientSample = answered >= 30;
  const dataNote = answered === 0
    ? "窗口内没有任何作答"
    : answered < 30
      ? `窗口内全班仅 ${answered} 题作答，样本偏少，结论仅供参考`
      : `窗口内作答 ${answered} 题，样本可支撑判断`;

  return {
    ...empty,
    memberCount: memberIds.length,
    answeredMembers,
    neverAnsweredMembers: members.length - answeredMembers,
    activeMembers: activeSet.size,
    answered,
    correct,
    accuracy,
    avgPerMember,
    avgPerAnsweredMember,
    avgActiveDays,
    shallowLearners,
    dueToday,
    vocabTotal,
    vocabMastered,
    byType,
    byLevel,
    trend,
    peakDay,
    streakDays,
    activeDaysInWindow,
    members,
    sufficientSample,
    dataNote,
  };
}

/* ==================================================================
   信号识别（确定性规则）
   ------------------------------------------------------------------
   这些信号是「AI 诊断」的弹药：AI 不允许自己读原始记录下结论，
   只能对这些已算好的信号做解释、排优先级。signal 的 code 是固定词表，
   方便 UI 做成标签，也方便后面做测试。
   ================================================================== */

export type ClassSignal = {
  code: string;
  /** 一句话事实（含数字） */
  text: string;
  /** info | warn | critical */
  level: "info" | "warn" | "critical";
};

export function deriveClassSignals(s: ClassSnapshot): ClassSignal[] {
  const signals: ClassSignal[] = [];
  if (s.memberCount === 0) return signals;

  if (s.answered === 0) {
    signals.push({ code: "no_data", text: `班级 ${s.memberCount} 人，但完全没有任何作答记录`, level: "warn" });
    return signals;
  }

  // 参与率：作答过的人数 / 总人数
  const participation = Math.round((s.answeredMembers / s.memberCount) * 100);
  if (s.answeredMembers === 0) {
    signals.push({ code: "no_participation", text: `班级 ${s.memberCount} 人中没有任何人答过题`, level: "critical" });
  } else if (participation < 60) {
    signals.push({
      code: "low_participation",
      text: `参与率 ${participation}%（${s.answeredMembers} / ${s.memberCount} 人作答），${s.memberCount - s.answeredMembers} 人入班后一题未做`,
      level: participation < 30 ? "critical" : "warn",
    });
  } else {
    signals.push({
      code: "participation_ok",
      text: `参与率 ${participation}%（${s.answeredMembers} / ${s.memberCount} 人作答）`,
      level: "info",
    });
  }

  // 正确率分档
  if (s.accuracy !== null) {
    if (s.accuracy < 50) {
      signals.push({ code: "low_accuracy", text: `全班正确率 ${s.accuracy}%（${s.correct} / ${s.answered}），处于低位`, level: "critical" });
    } else if (s.accuracy < 65) {
      signals.push({ code: "mid_accuracy", text: `全班正确率 ${s.accuracy}%（${s.correct} / ${s.answered}），有较大提升空间`, level: "warn" });
    } else {
      signals.push({ code: "good_accuracy", text: `全班正确率 ${s.accuracy}%（${s.correct} / ${s.answered}）`, level: "info" });
    }
  }

  // 薄弱题型：样本 ≥ 5 且正确率 < 60
  const weakTypes = s.byType.filter((t) => t.answered >= 5 && t.accuracy < 60);
  if (weakTypes.length) {
    signals.push({
      code: "weak_types",
      text: `薄弱题型：${weakTypes.map((t) => `${t.type} ${t.accuracy}%（${t.answered} 题）`).join("、")}`,
      level: "warn",
    });
  }
  const strongTypes = s.byType.filter((t) => t.answered >= 5 && t.accuracy >= 75);
  if (strongTypes.length) {
    signals.push({
      code: "strong_types",
      text: `相对稳定的题型：${strongTypes.map((t) => `${t.type} ${t.accuracy}%`).join("、")}`,
      level: "info",
    });
  }
  // 样本不足的题型单独提：别把「做了 2 题」当结论
  const thinTypes = s.byType.filter((t) => t.answered > 0 && t.answered < 5);
  if (thinTypes.length) {
    signals.push({
      code: "thin_types",
      text: `样本不足 5 题的题型：${thinTypes.map((t) => `${t.type}（${t.answered} 题）`).join("、")}，暂不宜作为结论`,
      level: "info",
    });
  }

  // 趋势：把窗口切两半比一比
  if (s.trend.length >= 10 && s.answered >= 10) {
    const mid = Math.floor(s.trend.length / 2);
    const first = s.trend.slice(0, mid).reduce((a, d) => a + d.answered, 0);
    const second = s.trend.slice(mid).reduce((a, d) => a + d.answered, 0);
    if (first >= 5 && second < first * 0.6) {
      signals.push({
        code: "declining",
        text: `作答量下滑：窗口前半段 ${first} 题，后半段 ${second} 题`,
        level: "warn",
      });
    } else if (first >= 5 && second > first * 1.4) {
      signals.push({
        code: "improving",
        text: `作答量上升：窗口前半段 ${first} 题，后半段 ${second} 题`,
        level: "info",
      });
    }
  }

  // 活跃天数
  if (s.activeDaysInWindow < Math.max(1, Math.floor(s.rangeDays * 0.3))) {
    signals.push({
      code: "low_frequency",
      text: `近 ${s.rangeDays} 天里只有 ${s.activeDaysInWindow} 天有人作答，练习不连续`,
      level: "warn",
    });
  }
  if (s.streakDays >= 7) {
    signals.push({
      code: "streak",
      text: `全班已连续 ${s.streakDays} 天保持作答`,
      level: "info",
    });
  }

  // 浅度参与：作答过，但活跃天数 < 3
  if (s.shallowLearners > 0 && s.answeredMembers > 0) {
    signals.push({
      code: "shallow",
      text: `${s.shallowLearners} 人窗口内作答过但活跃不足 3 天（浅度参与）`,
      level: "warn",
    });
  }

  // 入班未答
  if (s.neverAnsweredMembers > 0) {
    signals.push({
      code: "never_answered",
      text: `${s.neverAnsweredMembers} 人入班以来一题未做`,
      level: "warn",
    });
  }

  // 到期复习压力
  if (s.dueToday > 0) {
    signals.push({
      code: "vocab_due",
      text: `全班待复习词 ${s.dueToday} 个（已掌握 ${s.vocabMastered} / ${s.vocabTotal}）`,
      level: s.dueToday > s.memberCount * 5 ? "warn" : "info",
    });
  }

  // 样本不足的明确警告
  if (!s.sufficientSample) {
    signals.push({
      code: "small_sample",
      text: s.dataNote,
      level: "info",
    });
  }

  return signals;
}

/** 成员的状态分类：给成员表打标签用，也用于「需要关注的人」名单 */
export function classifyClassMember(m: ClassMemberRow, rangeDays: number): ClassMemberState {
  if (m.answered === 0) return "stalled";
  if (m.answered > 0) return "active";
  return "inactive";
}

/**
 * 需要重点关注的学生名单。
 *
 * 判据（确定性、可解释）：
 *   - 零作答（入班后没动）
 *   - 或窗口内作答 ≥ 3 且正确率 < 50
 * 返回前 8 个，带一句原因。
 */
export function focusMembers(s: ClassSnapshot): { email: string; name: string | null; reason: string }[] {
  const out: { email: string; name: string | null; reason: string }[] = [];
  for (const m of s.members) {
    if (m.answered === 0) {
      out.push({ email: m.email, name: m.name, reason: "入班后零作答" });
    } else if (m.answered >= 3 && m.accuracy !== null && m.accuracy < 50) {
      out.push({
        email: m.email,
        name: m.name,
        reason: `作答 ${m.answered} 题，正确率仅 ${m.accuracy}%`,
      });
    }
  }
  return out.slice(0, 8);
}

/** 给 AI 的上下文：只给事实与已算好的信号，不让它自己猜数据 */
export function buildClassContext(s: ClassSnapshot): string {
  const signalLines = deriveClassSignals(s).map((x) => `- [${x.level}] ${x.text}`);
  const typeLines = s.byType
    .slice(0, 8)
    .map((t) => `- ${t.type}：${t.answered} 题，正确率 ${t.accuracy}%（全班的 ${t.share}%）`);
  const levelLines = s.byLevel
    .map((l) => `- ${l.level}：${l.answered} 题，正确率 ${l.accuracy}%`);
  const focus = focusMembers(s);
  return `【班级】${s.name}${s.grade ? `（${s.grade}）` : ""} · 统计窗口 ${s.rangeDays} 天
【规模】成员 ${s.memberCount} 人；窗口内作答 ${s.answeredMembers} 人；入班未作答 ${s.neverAnsweredMembers} 人
【作答】累计 ${s.answered} 题，答对 ${s.correct} 题，全班正确率 ${s.accuracy === null ? "（无）" : `${s.accuracy}%`}
【节奏】窗口内有人作答的天数 ${s.activeDaysInWindow} / ${s.rangeDays} 天；连续 ${s.streakDays} 天；人均 ${s.avgPerMember} 题；答过题的人均 ${s.avgPerAnsweredMember} 题；人均活跃 ${s.avgActiveDays} 天；浅度参与（<3 天）${s.shallowLearners} 人
【词库】生词 ${s.vocabTotal} 个，已掌握 ${s.vocabMastered}，今日到期 ${s.dueToday}
【分级表现】
${levelLines.join("\n") || "（无）"}
【分题型表现】
${typeLines.join("\n") || "（无）"}
【已识别的信号】
${signalLines.join("\n") || "（无）"}
【需要关注的学生】
${focus.map((f) => `- ${f.name ?? f.email}：${f.reason}`).join("\n") || "（无）"}`;
}

/** 只用来给 UI 画趋势图/题型条时的缩放基准 */
export function classAccuracyTone(acc: number | null): "correct" | "accent" | "wrong" {
  if (acc === null) return "accent";
  if (acc >= 70) return "correct";
  if (acc >= 50) return "accent";
  return "wrong";
}
