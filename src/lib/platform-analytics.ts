import { prisma } from "./prisma";
import {
  activeUserIds,
  addDays,
  classifyUser,
  dailySeries,
  dayKey,
  daysAgoStart,
  parseRange,
  retentionD7,
  STATE_LABEL,
  type DailyPoint,
  type RangeDays,
  type Retention,
  type UserState,
} from "./admin-stats";

/**
 * 平台数据分析：唯一的聚合实现（服务端，确定性，读库）。
 *
 * 与 class-analytics.ts 的关系：
 *   - 班级学情回答「这个班怎样」；这里回答「整个平台怎样」。
 *   - 「活跃」的定义沿用 admin-stats.ts 的 behaviorsSince（作答 / 签到 / 生词 /
 *     收藏 / 创作任一），不另起口径 —— 否则首页 KPI 与这页大屏会互相打架。
 *
 * 边界：
 *   - 所有数字都来自本文件的查询；Agent 只做解释、决策与建议，不允许改数字。
 *   - 样本不足时用 thinData 标记，诊断必须如实说明，不得假装确定。
 */

export type PlatformTypeRow = {
  type: string;
  count: number;
  /** 占题库总量的百分比（保留 1 位小数），如 32.2 */
  share: number;
};

export type PlatformSnapshot = {
  rangeDays: number;
  generatedAt: string;
  users: {
    total: number;
    /** 窗口内新增注册 */
    newInRange: number;
    /** 上一个等长窗口的新增注册（环比用） */
    prevNew: number;
    active7: number;
    active30: number;
    /** 窗口内有任意行为的去重用户数 */
    activeInRange: number;
    /** 窗口活跃率：activeInRange / total，四舍五入整数百分比 */
    activeRate: number;
  };
  states: Record<UserState, number>;
  /** 逐日序列，长度 = rangeDays */
  series: DailyPoint[];
  retention: Retention;
  answers: {
    total: number;
    inRange: number;
    inRangeCorrect: number;
    /** 窗口内正确率（%）；窗口内无作答为 null */
    accuracyInRange: number | null;
    /** 全站累计正确率（%） */
    accuracyAll: number | null;
  };
  behaviors: {
    signIn: number;
    vocab: number;
    favorite: number;
    creation: number;
    answer: number;
  };
  /** 人均行为量（全站累计 ÷ 注册用户数）；用户数为 0 时为 null */
  perUser: {
    vocab: number | null;
    favorite: number | null;
    creation: number | null;
    signIn: number | null;
  };
  question: {
    total: number;
    typeCount: number;
    /** 按题量降序，取前 10 类 */
    top: PlatformTypeRow[];
    /** 前 10 之外的题量与占比 */
    tailCount: number;
    tailShare: number;
    /** 头部三类合计占比 */
    top3Share: number;
  };
  papers: { total: number; cet4: number; cet6: number };
  classes: { count: number; members: number; reports: number };
  /** 样本是否偏少：用户 < 20 或累计作答 < 100。为 true 时诊断必须声明仅供参考 */
  thinData: boolean;
};

const pct = (part: number, whole: number): number => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);

export async function loadPlatformSnapshot(rangeRaw?: string | number): Promise<PlatformSnapshot> {
  const range: RangeDays = typeof rangeRaw === "number" ? parseRange(String(rangeRaw)) : parseRange(rangeRaw);
  const now = new Date();
  const periodStart = daysAgoStart(range);
  const prevStart = daysAgoStart(range * 2);

  const [
    users,
    totalUsers,
    newInRange,
    prevNew,
    active7,
    active30,
    activeInRange,
    series,
    retention,
    answerTotal,
    answerInRange,
    answerCorrectInRange,
    answerCorrectAll,
    signInTotal,
    vocabTotal,
    favoriteTotal,
    creationTotal,
    typeGroups,
    questionTotal,
    paperGroups,
    classCount,
    memberCount,
    reportCount,
  ] = await Promise.all([
    prisma.user.findMany({
      select: {
        id: true,
        _count: { select: { answers: true, vocab: true, favorites: true, signIns: true, creations: true } },
      },
    }),
    prisma.user.count(),
    prisma.user.count({ where: { createdAt: { gte: periodStart } } }),
    prisma.user.count({ where: { createdAt: { gte: prevStart, lt: periodStart } } }),
    activeUserIds(daysAgoStart(7)),
    activeUserIds(daysAgoStart(30)),
    activeUserIds(periodStart),
    dailySeries(range),
    retentionD7(),
    prisma.answer.count(),
    prisma.answer.count({ where: { createdAt: { gte: periodStart } } }),
    prisma.answer.count({ where: { createdAt: { gte: periodStart }, isCorrect: true } }),
    prisma.answer.count({ where: { isCorrect: true } }),
    prisma.signIn.count(),
    prisma.vocabWord.count(),
    prisma.favorite.count(),
    prisma.creation.count(),
    prisma.question.groupBy({ by: ["type"], _count: { _all: true }, orderBy: { _count: { type: "desc" } } }),
    prisma.question.count(),
    prisma.paper.groupBy({ by: ["level"], _count: { _all: true } }),
    prisma.classRoom.count(),
    prisma.classMember.count(),
    prisma.classReport.count(),
  ]);

  const states: Record<UserState, number> = { active: 0, dormant: 0, churned: 0, never: 0 };
  for (const u of users) {
    const n = u._count.answers + u._count.vocab + u._count.favorites + u._count.signIns + u._count.creations;
    states[classifyUser(n, active7, active30, u.id)] += 1;
  }

  const byType: PlatformTypeRow[] = typeGroups
    .map((g) => ({ type: g.type ?? "未分类", count: g._count._all, share: pct(g._count._all, questionTotal) }))
    .sort((a, b) => b.count - a.count);
  const top = byType.slice(0, 10);
  const tailCount = byType.slice(10).reduce((a, t) => a + t.count, 0);

  const cet4 = paperGroups.find((x) => x.level === "CET4")?._count._all ?? 0;
  const cet6 = paperGroups.find((x) => x.level === "CET6")?._count._all ?? 0;

  const perUser = (n: number): number | null => (totalUsers > 0 ? Math.round((n / totalUsers) * 10) / 10 : null);

  return {
    rangeDays: range,
    generatedAt: now.toISOString(),
    users: {
      total: totalUsers,
      newInRange,
      prevNew,
      active7: active7.size,
      active30: active30.size,
      activeInRange: activeInRange.size,
      activeRate: totalUsers > 0 ? Math.round((activeInRange.size / totalUsers) * 100) : 0,
    },
    states,
    series,
    retention,
    answers: {
      total: answerTotal,
      inRange: answerInRange,
      inRangeCorrect: answerCorrectInRange,
      accuracyInRange: answerInRange > 0 ? Math.round((answerCorrectInRange / answerInRange) * 100) : null,
      accuracyAll: answerTotal > 0 ? Math.round((answerCorrectAll / answerTotal) * 100) : null,
    },
    behaviors: {
      signIn: signInTotal,
      vocab: vocabTotal,
      favorite: favoriteTotal,
      creation: creationTotal,
      answer: answerTotal,
    },
    perUser: {
      vocab: perUser(vocabTotal),
      favorite: perUser(favoriteTotal),
      creation: perUser(creationTotal),
      signIn: perUser(signInTotal),
    },
    question: {
      total: questionTotal,
      typeCount: byType.length,
      top,
      tailCount,
      tailShare: pct(tailCount, questionTotal),
      top3Share: pct(
        top.slice(0, 3).reduce((a, t) => a + t.count, 0),
        questionTotal,
      ),
    },
    papers: { total: cet4 + cet6, cet4, cet6 },
    classes: { count: classCount, members: memberCount, reports: reportCount },
    thinData: totalUsers < 20 || answerTotal < 100,
  };
}

/* ==================================================================
   信号（确定性规则）—— Agent 的第三步只读这里的产出
   ================================================================== */

export type PlatformSignal = {
  code: string;
  level: "critical" | "warn" | "info" | "ok";
  text: string;
};

export function derivePlatformSignals(s: PlatformSnapshot): PlatformSignal[] {
  const out: PlatformSignal[] = [];

  // 样本不足永远放在第一条：后面的所有比例都要被它限定解读
  if (s.thinData) {
    out.push({
      code: "thin_data",
      level: "warn",
      text: `样本偏少：全站 ${s.users.total} 名用户、累计 ${s.answers.total} 道作答，比例类指标波动大，结论仅供参考`,
    });
  }

  // 活跃
  if (s.users.total > 0 && s.users.activeInRange === 0) {
    out.push({
      code: "no_active_in_range",
      level: "critical",
      text: `近 ${s.rangeDays} 天没有任何用户产生行为（活跃 0 人 / 共 ${s.users.total} 人）`,
    });
  } else if (s.users.total > 0) {
    out.push({
      code: "active_rate",
      level: s.users.activeRate < 30 ? "warn" : "info",
      text: `近 ${s.rangeDays} 天活跃 ${s.users.activeInRange} 人，活跃率 ${s.users.activeRate}%（${s.users.activeInRange} / ${s.users.total} 人）`,
    });
  }

  // 新增注册环比
  if (s.users.prevNew > 0) {
    const d = Math.round(((s.users.newInRange - s.users.prevNew) / s.users.prevNew) * 100);
    out.push({
      code: "registration_delta",
      level: d >= 0 ? "ok" : "warn",
      text: `窗口内新增注册 ${s.users.newInRange} 人，上期 ${s.users.prevNew} 人，环比 ${d >= 0 ? "+" : ""}${d}%`,
    });
  } else if (s.users.newInRange > 0) {
    out.push({
      code: "registration_delta",
      level: "info",
      text: `窗口内新增注册 ${s.users.newInRange} 人，上期无新增，无法计算环比`,
    });
  }

  // 用户状态
  const never = s.states.never;
  if (s.users.total > 0 && never / s.users.total >= 0.3) {
    out.push({
      code: "never_activated",
      level: "warn",
      text: `${STATE_LABEL.never} ${never} 人，占注册用户 ${Math.round((never / s.users.total) * 100)}%`,
    });
  }

  // D7 留存
  if (s.retention.rate === null) {
    out.push({
      code: "retention_empty",
      level: "info",
      text: `D7 留存暂无可用队列（注册在 7~14 天前的用户 0 人）`,
    });
  } else {
    out.push({
      code: "retention_d7",
      level: s.retention.rate < 25 ? "warn" : "ok",
      text: `D7 留存 ${s.retention.rate}%（队列 ${s.retention.cohort} 人，回访 ${s.retention.returned} 人）`,
    });
  }

  // 作答与正确率
  if (s.answers.inRange === 0) {
    out.push({
      code: "no_answer_in_range",
      level: "warn",
      text: `近 ${s.rangeDays} 天没有任何作答记录`,
    });
  } else {
    out.push({
      code: "accuracy_in_range",
      level: s.answers.accuracyInRange !== null && s.answers.accuracyInRange < 50 ? "warn" : "info",
      text: `窗口内作答 ${s.answers.inRange} 题，答对 ${s.answers.inRangeCorrect} 题，正确率 ${s.answers.accuracyInRange}%`,
    });
  }

  // 题库结构
  if (s.question.total > 0) {
    out.push({
      code: "question_structure",
      level: s.question.top3Share >= 60 ? "ok" : "info",
      text: `题库 ${s.question.total} 题、${s.question.typeCount} 类题型，头部三类占 ${s.question.top3Share}%`,
    });
  }

  // 班级
  if (s.classes.count === 0) {
    out.push({
      code: "no_class",
      level: "info",
      text: `尚未建立班级（班级 0 个），平台缺少班级维度的对比数据`,
    });
  } else {
    out.push({
      code: "class_present",
      level: "info",
      text: `已建班级 ${s.classes.count} 个、成员 ${s.classes.members} 人、历史分析 ${s.classes.reports} 份`,
    });
  }

  return out;
}

/** 给模型的上下文：所有可引用的数字都在这里，禁止它自己换算 */
export function buildPlatformContext(s: PlatformSnapshot): string {
  const top = s.question.top
    .map((t, i) => `${i + 1}. ${t.type} ${t.count} 题（${t.share}%）`)
    .join("\n");

  return `【平台数据快照 · 统计窗口 ${s.rangeDays} 天 · 生成于 ${s.generatedAt.slice(0, 16).replace("T", " ")}】

一、用户
- 注册用户总数：${s.users.total} 人
- 窗口内新增注册：${s.users.newInRange} 人；上一个等长窗口新增：${s.users.prevNew} 人
- 近 7 天活跃：${s.users.active7} 人；近 30 天活跃：${s.users.active30} 人
- 窗口内活跃：${s.users.activeInRange} 人，活跃率 ${s.users.activeRate}%（${s.users.activeInRange} / ${s.users.total} 人）
- 用户状态分布：${STATE_LABEL.active} ${s.states.active} 人 / ${STATE_LABEL.dormant} ${s.states.dormant} 人 / ${STATE_LABEL.churned} ${s.states.churned} 人 / ${STATE_LABEL.never} ${s.states.never} 人
- D7 留存：${s.retention.rate === null ? "暂无队列（—）" : `${s.retention.rate}%（队列 ${s.retention.cohort} 人，回访 ${s.retention.returned} 人）`}

二、作答与题库
- 累计作答：${s.answers.total} 题；窗口内作答：${s.answers.inRange} 题，答对 ${s.answers.inRangeCorrect} 题，窗口正确率 ${s.answers.accuracyInRange === null ? "—" : `${s.answers.accuracyInRange}%`}
- 全站累计正确率：${s.answers.accuracyAll === null ? "—" : `${s.answers.accuracyAll}%`}
- 题库：${s.question.total} 题，${s.question.typeCount} 类题型
- 题型 TOP 10（题量 / 占比）：
${top}
- 前 10 之外：${s.question.tailCount} 题（${s.question.tailShare}%）；头部三类合计 ${s.question.top3Share}%

三、资源与行为
- 试卷：${s.papers.total} 套（CET4 ${s.papers.cet4} 套 / CET6 ${s.papers.cet6} 套）
- 学习行为累计：签到 ${s.behaviors.signIn} 次 / 新增生词 ${s.behaviors.vocab} 词 / 收藏 ${s.behaviors.favorite} 条 / 创作 ${s.behaviors.creation} 篇 / 作答 ${s.behaviors.answer} 题
- 人均：生词 ${s.perUser.vocab ?? "—"} 词 / 收藏 ${s.perUser.favorite ?? "—"} 条 / 创作 ${s.perUser.creation ?? "—"} 篇 / 签到 ${s.perUser.signIn ?? "—"} 次

四、班级
- 班级：${s.classes.count} 个，成员 ${s.classes.members} 人，历史分析报告 ${s.classes.reports} 份
- 重要事实：班级功能已经上线（管理员可新建班级、加入成员、运行学情分析），此处 0 个仅表示还没有人建立班级，不得说成「没有班级功能 / 不支持班级」

五、样本提示
- ${s.thinData ? "样本偏少（用户 < 20 或作答 < 100），任何比例结论都必须声明「样本偏少，仅供参考」" : "样本量充足，可以按常规口径下结论"}`;
}
