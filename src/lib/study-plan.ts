import type { ProfileInsights, TypeStat } from "./insights";
import type { VocabAnalytics } from "./vocab-analytics";

/**
 * 备考计划生成。
 *
 * 原则：每一个数字都必须能追回到数据库里的真实记录，绝不编造进度。
 * 没配 AI Key 时，这个文件就是分析的全部来源 —— 它输出的文字同样基于真实数据，
 * 不是"演示模式"的通用套话，所以线上没有 Key 也不会白屏、不会说假话。
 *
 * 配了 Key 时，这个文件负责算出结构化计划（任务量、优先级、直达链接），
 * AI 只负责把这些数字讲成人话 —— 数字仍由这里决定，AI 不能改。
 */

/** 计划周期：默认按 30 天冲刺估算，页面上可改；不假装知道具体考试日期 */
export const DEFAULT_PLAN_DAYS = 30;

/** 单日任务量的现实上限：给出做不到的计划等于没计划 */
const MAX_DAILY_VOCAB = 50;
const MAX_DAILY_QUESTIONS = 20;

export type StudyTaskKind = "vocab" | "reading" | "wrong" | "writing";

export type StudyTask = {
  id: string;
  kind: StudyTaskKind;
  title: string;
  detail: string;
  amount: number;
  unit: string;
  href: string;
  priority: "high" | "normal";
  /** 为什么排这一项 —— 必须引用真实数据，供用户核对 */
  reason: string;
};

export type StudyPlan = {
  /** 距考试天数；页面传入的周期 */
  daysLeft: number;
  dailyVocab: number;
  dailyQuestions: number;
  /** 待攻克题型，按优先级排序 */
  focusTypes: TypeStat[];
  /** 样本不足但正确率偏低的题型（先多练再判断，不当重点） */
  thinTypes: TypeStat[];
  tasks: StudyTask[];
  /** 计划是怎么算出来的，一段话交代清楚 */
  rationale: string;
  /**
   * 日配额是否已触底（词或题摊薄到每日 1 个单位）。
   *
   * 为什么需要它：剩余量固定时，天数越长日配额越小，但两者都用向上取整、
   * 且有下限 1，所以 60 天与 90 天会算出完全相同的每日量（实测 1 词 / 7 题）。
   * 数字没错，可用户切了两个周期看到一模一样的量，会以为切换没生效。
   * 页面据此给一行说明，把"触底"这件事讲明白，而不是让它看起来像坏了。
   */
  atFloor: boolean;
  /** 数据是否足够支撑计划：作答或生词都为 0 时，只能给"先开始"的建议 */
  dataReady: boolean;
};

/* ------------------------------------------------------------------
   工具
   ------------------------------------------------------------------ */

const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), hi);

/** 向上取整，但为 0 时保持 0 —— 没有剩余任务就不该硬派一个 1 */
const ceilOr0 = (n: number) => (n <= 0 ? 0 : Math.ceil(n));

/**
 * 找出该重点攻的题型。
 *
 * 判据是「正确率低」加上「样本够」：单看正确率会把只做过 1 题就错掉 0% 的题型
 * 排到最前面，那只是样本不足，不是真薄弱。所以要求至少 5 题。
 * 排序先按正确率升序，正确率相同则题量大的优先（影响面更大）。
 */
export function pickFocusTypes(byType: TypeStat[], limit = 3): TypeStat[] {
  return byType
    .filter((t) => t.answered >= 5 && t.accuracy < 70)
    .sort((a, b) => a.accuracy - b.accuracy || b.answered - a.answered)
    .slice(0, limit);
}

/**
 * 样本不足 5 题、但正确率明显偏低的题型。
 *
 * 单独列出来的理由：这些题型不能当"重点"（样本太小，可能是碰巧错），
 * 但也不能当作不存在 —— 实际数据里就出现过「7 题对 3 题，
 * 而所有题型都因不足 5 题被过滤掉，页面却显示无明显短板」这种误导。
 * 所以给它们一个低一级的说法：先多做题，再判断。
 */
export function pickThinTypes(byType: TypeStat[], limit = 3): TypeStat[] {
  return byType
    .filter((t) => t.answered > 0 && t.answered < 5 && t.accuracy < 70)
    .sort((a, b) => a.accuracy - b.accuracy || b.answered - a.answered)
    .slice(0, limit);
}

/* ------------------------------------------------------------------
   主流程
   ------------------------------------------------------------------ */

export function buildStudyPlan(
  profile: ProfileInsights,
  vocab: VocabAnalytics,
  daysLeft: number = DEFAULT_PLAN_DAYS,
): StudyPlan {
  const days = clamp(Math.floor(daysLeft) || DEFAULT_PLAN_DAYS, 1, 365);

  const v = vocab.totals;
  const remainingVocab = Math.max(v.total - v.mastered, 0);
  const focusTypes = pickFocusTypes(profile.byType);
  const thinTypes = pickThinTypes(profile.byType);

  const dataReady = profile.answered > 0 || v.total > 0;

  /* 每日词量：今天到期的先还，剩下按天摊；都没有就不派任务 */
  const vocabPerDay = ceilOr0(remainingVocab / days);
  /*
   * 关于 dueToday：它是「今天到期」的一次性欠账，不是长期日配额。
   * 实测数据里 dueToday=46、剩余也是 46，若写成 max(dueToday, vocabPerDay)，
   * 会得出"日均 46 词、日均 1 题"这种失衡配比 —— 词量顶到上限而题量是个位数。
   *
   * 所以这里只按「剩余量 ÷ 周期」摊派，dueToday 单独作为"今天先还"的提示放在任务卡里。
   * 日配额必须可持续，欠账是一次性的，两者不能混成一个数。
   */
  const dailyVocab = clamp(vocabPerDay, 0, MAX_DAILY_VOCAB);

  /*
   * 每日题量：以「把错题消化完」为基准摊到每天，再给薄弱题型加练。
   * 错题是已经发生的欠账，薄弱题型是预防性的 —— 两者都算进去，
   * 但不叠加到不现实的程度，统一压在上限内。
   */
  const wrongTotal = Math.max(profile.answered - profile.correct, 0);
  const baseDaily = ceilOr0(wrongTotal / days);
  const booster = focusTypes.length > 0 ? focusTypes.length * 2 : 0;
  const dailyQuestions = clamp(baseDaily + booster, 0, MAX_DAILY_QUESTIONS);

  const tasks: StudyTask[] = [];

  /* --- 任务 1：生词 --- */
  if (v.total > 0 && (dailyVocab > 0 || v.dueToday > 0)) {
    const urgent = v.dueToday > 0;
    tasks.push({
      id: "vocab",
      kind: "vocab",
      title: urgent ? `先还掉今天到期的 ${v.dueToday} 个词` : "按遗忘曲线推进生词",
      detail: urgent
        ? `这是一次性欠账，今天的优先清完；之后日均 ${dailyVocab} 词，${days} 天内把剩余 ${remainingVocab} 词过一遍`
        : `日均 ${dailyVocab} 词，${days} 天内可把剩余 ${remainingVocab} 词过一遍`,
      amount: urgent ? v.dueToday : dailyVocab,
      unit: "词",
      href: urgent ? "/arcade/vocab" : "/vocab",
      priority: urgent ? "high" : "normal",
      reason: `词库 ${v.total} 词，已掌握 ${v.mastered} 词，今日到期 ${v.dueToday} 词`,
    });
  } else if (v.total === 0) {
    tasks.push({
      id: "vocab-start",
      kind: "vocab",
      title: "先建起自己的生词本",
      detail: "阅读时点任意单词即可收进来，认识三次就算掌握",
      amount: 0,
      unit: "词",
      href: "/papers",
      priority: "normal",
      reason: "词库还是空的，没有数据就无法给出配比",
    });
  }

  /* --- 任务 2：缺口最大的题型 --- */
  for (const t of focusTypes) {
    tasks.push({
      id: `focus-${t.type}`,
      kind: "reading",
      title: `补「${t.type}」`,
      detail: `正确率 ${t.accuracy}%，在 ${t.answered} 题里错了 ${t.answered - t.correct} 题`,
      amount: 5,
      unit: "题",
      href: "/papers",
      priority: "high",
      reason: `低于 70% 且样本已达 ${t.answered} 题，不是偶然失手`,
    });
  }

  /* --- 任务 2b：正确率低但样本不足的题型，先攒样本 --- */
  if (focusTypes.length === 0 && thinTypes.length > 0) {
    const names = thinTypes.map((t) => `${t.type}（${t.answered} 题 / ${t.accuracy}%）`).join("、");
    tasks.push({
      id: "thin-types",
      kind: "reading",
      title: "先把这几类题的样本做够",
      detail: `${names} 目前都不足 5 题，正确率偏低但还不能下结论，各再做 5 题就能判断`,
      amount: thinTypes.length * 5,
      unit: "题",
      href: "/papers",
      priority: "high",
      reason: `这些题型正确率低于 70%，但样本不足 5 题，属于"看不清"而非"已确认"`,
    });
  }

  /* --- 任务 3：错题消化 --- */
  if (wrongTotal > 0) {
    tasks.push({
      id: "wrong",
      kind: "wrong",
      title: "错题回炉",
      detail: `累计 ${wrongTotal} 道错题，日均 ${Math.max(baseDaily, 1)} 道可在 ${days} 天内清完`,
      amount: Math.max(baseDaily, 1),
      unit: "道",
      href: "/mistakes",
      priority: focusTypes.length > 0 ? "normal" : "high",
      reason: `已作答 ${profile.answered} 题，答对 ${profile.correct} 题`,
    });
  }

  /* --- 任务 4：保持手感（数据够时才建议，否则全是负担） --- */
  if (profile.answered > 0 && dailyQuestions > 0) {
    tasks.push({
      id: "daily",
      kind: "reading",
      title: "每日定量刷题",
      detail: `每天 ${dailyQuestions} 题，重点题型优先`,
      amount: dailyQuestions,
      unit: "题",
      href: "/arcade/reading",
      priority: "normal",
      reason: `按 ${days} 天周期把你当前的 ${profile.answered} 题进度往前推`,
    });
  }

  /* 高优先级排前面，其余保持插入顺序 */
  tasks.sort((a, b) => (a.priority === b.priority ? 0 : a.priority === "high" ? -1 : 1));

  // 摊到每日不足 1 个单位时向上取整成 1，此时再拉长周期也不会变小
  const atFloor =
    (remainingVocab > 0 && vocabPerDay <= 1) || (wrongTotal > 0 && baseDaily <= 1);

  return {
    daysLeft: days,
    dailyVocab,
    dailyQuestions,
    focusTypes,
    thinTypes,
    tasks,
    rationale: buildRationale(profile, v, days, focusTypes, thinTypes, dailyVocab, dailyQuestions),
    atFloor,
    dataReady,
  };
}

/* ------------------------------------------------------------------
   文字叙事（无 AI Key 时的降级输出，也作为 AI 的输入摘要）
   ------------------------------------------------------------------ */

function buildRationale(
  profile: ProfileInsights,
  v: VocabAnalytics["totals"],
  days: number,
  focus: TypeStat[],
  thin: TypeStat[],
  dailyVocab: number,
  dailyQuestions: number,
): string {
  if (profile.answered === 0 && v.total === 0) {
    return "还没有作答与生词记录，暂时无法给出配比。先随便刷一套真题、把不认识的词点进来，这里就会开始长数据。";
  }

  const parts: string[] = [];

  // 现状
  const acc =
    profile.answered > 0
      ? `已作答 ${profile.answered} 题，正确率 ${profile.accuracy}%`
      : "还没有作答记录";
  const vocabLine =
    v.total > 0
      ? `词库 ${v.total} 词、已掌握 ${v.mastered} 词`
      : "词库还是空的";
  parts.push(`当前${acc}，${vocabLine}。`);

  // 判断：正确率档位
  if (profile.answered >= 10) {
    if (profile.accuracy >= 80) {
      parts.push("正确率已在 80% 以上，重点从补短板转向保持题感与稳住速度。");
    } else if (profile.accuracy >= 60) {
      parts.push("正确率在 60–80% 之间，属于最值得投入的阶段：方法已经对了，缺的是题型上的针对性。");
    } else {
      parts.push("正确率低于 60%，先把基础题型的错因弄清楚，比盲目刷量更有效。");
    }
  } else if (profile.answered > 0) {
    parts.push(`样本只有 ${profile.answered} 题，判断还不够可靠，建议先多做几套再按这里的配比执行。`);
  }

  // 薄弱题型
  if (focus.length > 0) {
    parts.push(
      `最该先补的是 ${focus.map((f) => `${f.type}（${f.accuracy}%）`).join("、")} —— 都低于 70% 且样本已够。`,
    );
  } else if (thin.length > 0) {
    /*
     * 这里绝不能说"没有明显短板"。实测数据里出现过：7 题只对 3 题，
     * 但每一类题型都不足 5 题，若按"样本够才算薄弱"的规则，结论会变成
     * "各题型都在 70% 以上" —— 7 题错 4 题却报无短板，直接误导。
     */
    parts.push(
      `${thin.map((t) => `${t.type}（${t.answered} 题错 ${t.answered - t.correct} 题）`).join("、")} 的正确率偏低，` +
        `但样本都不足 5 题，还不能算已确认的短板 —— 建议先把这几类题各做够 5 题再判断。`,
    );
  } else if (profile.answered >= 10) {
    parts.push("各题型正确率都还在 70% 以上，没有明显短板，按日定量推进即可。");
  }

  // 配比
  if (dailyVocab > 0 || dailyQuestions > 0) {
    parts.push(
      `按 ${days} 天周期折算，每天约 ${dailyVocab} 个词、${dailyQuestions} 道题是当前数据下够得着的量；` +
        `若某天时间紧，优先保住生词复习，阅读量可以往后挪 —— 记忆曲线断了要重来，题可以补。`,
    );
  }

  return parts.join("");
}

/**
 * 给 AI 的上下文摘要：只给事实与已算好的量，不给结论。
 * AI 若被要求"分析"，它的依据必须先是这些数字，才不会跑偏。
 */
export function buildPlanContext(plan: StudyPlan, profile: ProfileInsights, v: VocabAnalytics["totals"]) {
  const typeLines = profile.byType
    .slice(0, 8)
    .map((t) => `- ${t.type}：作答 ${t.answered} 题，正确 ${t.correct} 题，正确率 ${t.accuracy}%`)
    .join("\n");

  const levelLines = profile.byLevel
    .map((l) => `- ${l.level}：作答 ${l.answered} 题，正确率 ${l.accuracy}%`)
    .join("\n");

  return `【学生的真实学习数据】
- 距考试 ${plan.daysLeft} 天
- 累计作答 ${profile.answered} 题，答对 ${profile.correct} 题，总正确率 ${profile.accuracy}%
- 近 7 天作答 ${profile.last7} 题，连续活跃 ${profile.streakDays} 天，近 30 天活跃 ${profile.activeDays30} 天
- 生词库 ${v.total} 词：已掌握 ${v.mastered}、学习中 ${v.learning}、未开始 ${v.fresh}、今日到期 ${v.dueToday}
- 近 7 日单词正确率 ${v.accuracy7d == null ? "（无记录）" : `${v.accuracy7d}%`}

【分级表现】
${levelLines || "（无）"}

【分题型表现】
${typeLines || "（无）"}

【系统已算出的每日量】
- 每日单词 ${plan.dailyVocab} 词
- 每日题目 ${plan.dailyQuestions} 题
- 优先攻克 ${plan.focusTypes.map((f) => `${f.type}(${f.accuracy}%)`).join("、") || "（无明显短板）"}`;
}