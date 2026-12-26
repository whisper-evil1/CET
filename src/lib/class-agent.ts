import { prisma } from "./prisma";
import { generateText } from "./llm-text";
import {
  buildClassContext,
  deriveClassSignals,
  focusMembers,
  loadClassSnapshot,
  parseClassRange,
  type ClassSignal,
  type ClassSnapshot,
} from "./class-analytics";

/**
 * 班级学情 Agent —— 一条完整、可回放的工作流：
 *
 *   collect   拉班级与成员名单
 *   aggregate 聚合窗口内作答 / 词库 / 活跃（确定性，读库）
 *   signals   识别学情信号（确定性规则）
 *   diagnose  大模型诊断（失败则规则引擎兜底，如实标注 mode）
 *   compose   组装结构化报告（结论 / 优先级 / 行动项 / 复查）
 *   verify    核对模型是否引用了真实数字、结构是否合法；不合格就退回规则版
 *   persist   落库保存（保留最近 10 份），并输出可展示的 trace
 *
 * 边界（与个人版 /api/insights/analyze 同一原则）：
 *   - 所有数字来自 class-analytics 的确定性聚合；模型只做解释与排优先级，
 *     不允许改动数字，也不允许编造数据里没有的事实。
 *   - 模型不可用时退化为规则引擎，mode 如实标为 local，不冒充大模型。
 */

export type ReportPriority = { title: string; why: string; evidence: string };
export type ReportAction = {
  title: string;
  detail: string;
  /** 谁来执行：教师 / 学生 / 班委 */
  owner: string;
  /** high | normal */
  priority: string;
  /** 怎么衡量做完有没有用 */
  metric: string;
};
export type ClassReportData = {
  headline: string;
  summary: string;
  priorities: ReportPriority[];
  actions: ReportAction[];
  followUp: string;
};

export type AgentStep = {
  seq: number;
  key: "collect" | "aggregate" | "signals" | "diagnose" | "compose" | "verify" | "persist";
  title: string;
  tool: string;
  /** done = 正常完成；fallback = 走了降级；warn = 有告警 */
  status: "done" | "fallback" | "warn";
  summary: string;
  ms: number;
};

export type ClassAgentResult = {
  reportId: string;
  classId: string;
  rangeDays: number;
  mode: "agent" | "local";
  model: string;
  /** 落库时间（与 GET 返回的 StoredClassReport.createdAt 同名字段，面板直接可用） */
  createdAt: string;
  report: ClassReportData;
  trace: AgentStep[];
  snapshot: ClassSnapshot;
  elapsedMs: number;
};

export class ClassAgentError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

/* ==================================================================
   提示词
   ================================================================== */

const SYSTEM_PROMPT = `你是高校英语教研室的班级学情分析师。你会拿到一个班级在某个统计窗口内的真实学习数据与已识别的信号，你的任务是给任课教师一份可以直接执行的学情诊断与教学行动方案。

硬性规则（违反即无效）：
1. 只能引用给定数据里出现过的数字，禁止编造任何数据、比例或名单。
2. 正确率、人数、题量必须与给定数据完全一致（例如「正确率 43%」不能写成「52%」）。
3. 结论要落到具体：哪个题型、多少人、什么时间范围；不要写「同学们要继续努力」这类空话。
4. 行动项要能在 1 周内落地：谁来做（教师 / 学生 / 班委）、做什么、怎么检查。
5. 样本不足时要如实说明「样本偏少，结论仅供参考」，不得假装确定。
6. 只输出一个 JSON 对象，不要 markdown 代码块，不要解释文字。`;

function buildUserPrompt(s: ClassSnapshot, signals: ClassSignal[]): string {
  const ctx = buildClassContext(s);
  const signalJson = JSON.stringify(signals.map((x) => ({ code: x.code, level: x.level, text: x.text })), null, 2);
  return `${ctx}

【信号（JSON）】
${signalJson}

请严格按以下 JSON 结构输出（字段一个都不能少）：
{
  "headline": "一句话结论，不超过 45 字，必须引用至少一个班级真实数字",
  "summary": "2~3 段诊断性总结，段间用 \\n\\n 分隔。每段 70~140 字，讲清现状、主要原因、最需要优先解决的问题",
  "priorities": [
    { "title": "优先级标题（≤18 字）", "why": "为什么它是第一/第二优先级（引用数据）", "evidence": "关键证据数字" }
  ],
  "actions": [
    { "title": "行动项标题（≤20 字）", "detail": "具体怎么做（谁做、做什么、什么时候完成）", "owner": "教师|学生|班委", "priority": "high|normal", "metric": "怎么验证有效果（可量化）" }
  ],
  "followUp": "一句复查建议：几天后看什么指标"
}
要求：
- priorities 3~4 条，按重要性降序；actions 4~6 条，至少 2 条 high 优先级，且覆盖「教学动作」「学生任务」「过程监督」三类中的至少两类。
- 参与率的定义固定为「窗口内作答人数 / 班级成员总数」，数值已在【已识别的信号】里给出（如「参与率 50%（1 / 2 人作答）」），引用时必须原样照抄，不得自己另算。
- 正确率、参与率、题量、人数四类数字只能来自本消息里的数据，禁止估算或换算；
- priority 字段只能填英文 high 或 normal，owner 字段只能填 教师 / 学生 / 班委。`;
}

/* ==================================================================
   模型输出解析与本地规则兜底
   ================================================================== */

/** 从模型返回文本里抠出 JSON 对象（容忍 markdown 代码块与前后废话） */
export function extractJsonObject(raw: string): unknown {
  const text = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try {
    return JSON.parse(text) as unknown;
  } catch {
    /* 继续尝试截取 */
  }
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start >= 0 && end > start) {
    try {
      return JSON.parse(text.slice(start, end + 1)) as unknown;
    } catch {
      return null;
    }
  }
  return null;
}

const str = (v: unknown, max = 400): string =>
  typeof v === "string" ? v.trim().slice(0, max) : "";

/** 把模型 JSON 归一化成 ClassReportData；结构不合法返回 null */
function normalizeReport(raw: unknown): ClassReportData | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const headline = str(o.headline, 120);
  const summary = str(o.summary, 1200);
  if (!headline || !summary) return null;

  const priorities: ReportPriority[] = Array.isArray(o.priorities)
    ? (o.priorities as unknown[])
        .map((p) => {
          const x = (p ?? {}) as Record<string, unknown>;
          return { title: str(x.title, 60), why: str(x.why, 240), evidence: str(x.evidence, 120) };
        })
        .filter((p) => p.title && p.why)
        .slice(0, 4)
    : [];
  const actions: ReportAction[] = Array.isArray(o.actions)
    ? (o.actions as unknown[])
        .map((a) => {
          const x = (a ?? {}) as Record<string, unknown>;
          return {
            title: str(x.title, 60),
            detail: str(x.detail, 240),
            owner: str(x.owner, 10) || "教师",
            priority: x.priority === "high" ? "high" : "normal",
            metric: str(x.metric, 120),
          };
        })
        .filter((a) => a.title && a.detail)
        .slice(0, 6)
    : [];
  const followUp = str(o.followUp, 160);

  if (priorities.length < 2 || actions.length < 2) return null;
  return { headline, summary, priorities, actions, followUp };
}

/** 规则引擎生成的同结构报告：模型不可用时的诚实兜底 */
export function buildLocalReport(s: ClassSnapshot, signals: ClassSignal[]): ClassReportData {
  const acc = s.accuracy === null ? "暂无" : `${s.accuracy}%`;
  const participation = s.memberCount ? Math.round((s.answeredMembers / s.memberCount) * 100) : 0;

  const weak = s.byType.filter((t) => t.answered >= 5 && t.accuracy < 60).slice(0, 2);
  const strong = s.byType.filter((t) => t.answered >= 5 && t.accuracy >= 75).slice(0, 2);

  const headline =
    s.answered === 0
      ? `班级 ${s.memberCount} 人，窗口内暂无作答记录`
      : `全班正确率 ${acc}，参与率 ${participation}%（${s.answeredMembers} / ${s.memberCount} 人）`;

  const paras: string[] = [];
  if (s.answered === 0) {
    paras.push(
      `统计窗口 ${s.rangeDays} 天内，${s.memberCount} 名成员没有任何作答记录。此时无法判断正确率与题型短板，第一步是先让学生真正开始练：把第一套真题布置下去，再观察参与情况。`,
    );
  } else {
    paras.push(
      `统计窗口 ${s.rangeDays} 天内，全班 ${s.memberCount} 人中有 ${s.answeredMembers} 人作答，累计 ${s.answered} 题，答对 ${s.correct} 题，正确率 ${acc}。${
        s.accuracy !== null && s.accuracy < 50
          ? "整体正确率处于低位，说明多数学生还没有建立基本的答题方法，而非个别疏忽。"
          : s.accuracy !== null && s.accuracy < 65
            ? "正确率处于中等水平，有明确的提升空间，适合按题型集中突破。"
            : "正确率处于较好水平，重点应转向保持节奏与攻克个别题型。"
      }${s.sufficientSample ? "" : `（当前样本 ${s.answered} 题，偏少，结论仅供参考。）`}`,
    );
    const paceBits = [
      `窗口内只有 ${s.activeDaysInWindow} / ${s.rangeDays} 天有人作答`,
      `人均作答 ${s.avgPerMember} 题`,
      `人均活跃 ${s.avgActiveDays} 天`,
      s.shallowLearners > 0 ? `${s.shallowLearners} 人活跃不足 3 天` : "",
    ].filter(Boolean);
    if (s.neverAnsweredMembers > 0 || s.shallowLearners > 0 || s.activeDaysInWindow < Math.floor(s.rangeDays * 0.5)) {
      paras.push(
        `${paceBits.join("，")}。${s.neverAnsweredMembers > 0 ? `其中 ${s.neverAnsweredMembers} 人入班以来一题未做，属于需要单独跟进的群体；` : ""}练习不连续是当前最影响效果的因素 —— 集中刷一天、再停三天，记忆曲线断裂，效果会打折扣。`,
      );
    }
    if (weak.length > 0 && strong.length > 0) {
      paras.push(
        `分题型看，${weak.map((t) => `${t.type}正确率仅 ${t.accuracy}%（${t.answered} 题）`).join("、")}，是当前最明确的短板；${strong.map((t) => `${t.type} ${t.accuracy}%`).join("、")}相对稳定。短期内应把练习时间向短板题型倾斜，稳定题型只做保持性练习即可。`,
      );
    } else if (weak.length > 0) {
      paras.push(
        `分题型看，${weak.map((t) => `${t.type}正确率仅 ${t.accuracy}%（${t.answered} 题）`).join("、")}，是当前最明确的短板，建议优先安排集中讲解与针对性练习。`,
      );
    } else if (strong.length > 0) {
      paras.push(
        `${strong.map((t) => `${t.type} ${t.accuracy}%`).join("、")} 相对稳定。${
          s.byType.some((t) => t.answered > 0 && t.answered < 5)
            ? "其余题型样本不足 5 题，暂不作为结论，但可以先安排少量练习把数据做扎实。"
            : "没有出现明显短板的题型，按日定量保持即可。"
        }`,
      );
    }
  }

  const priorities: ReportPriority[] = [];
  if (s.neverAnsweredMembers > 0) {
    priorities.push({
      title: "先把未参与的学生拉回课堂",
      why: `${s.neverAnsweredMembers} 人入班以来一题未做，参与率只有 ${participation}%；没有作答就无法被诊断，这是最靠前的问题。`,
      evidence: `${s.neverAnsweredMembers} / ${s.memberCount} 人零作答`,
    });
  }
  if (s.answered > 0 && s.accuracy !== null && s.accuracy < 65) {
    priorities.push({
      title: weak.length ? `集中补齐「${weak[0].type}」` : "整卷正确率偏低，先补答题方法",
      why: weak.length
        ? `${weak[0].type}正确率 ${weak[0].accuracy}%（${weak[0].answered} 题），是全班正确率最低、且样本足够的题型。`
        : `全班正确率 ${s.accuracy}%，多数题目错在同一类方法问题上，需要先讲方法再练量。`,
      evidence: weak.length ? `${weak[0].accuracy}% · ${weak[0].answered} 题` : `${s.accuracy}% · ${s.answered} 题`,
    });
  }
  if (s.answered > 0 && (s.shallowLearners > 0 || s.activeDaysInWindow < Math.floor(s.rangeDays * 0.5))) {
    priorities.push({
      title: "把练习节奏从「突击」改为「每天定量」",
      why: `近 ${s.rangeDays} 天只有 ${s.activeDaysInWindow} 天有人作答，${s.shallowLearners} 人活跃不足 3 天；断断续续的练习留不住记忆。`,
      evidence: `活跃 ${s.activeDaysInWindow} / ${s.rangeDays} 天 · 连续 ${s.streakDays} 天`,
    });
  }
  if (s.dueToday > 0) {
    priorities.push({
      title: "先清掉到期的生词复习",
      why: `全班有 ${s.dueToday} 个词已到复习时间，记忆曲线上的复习债拖得越久，重新记的成本越高。`,
      evidence: `待复习 ${s.dueToday} 词 · 已掌握 ${s.vocabMastered} / ${s.vocabTotal}`,
    });
  }
  if (priorities.length < 2) {
    priorities.push({
      title: "保持节奏并扩大练习样本",
      why: `当前正确率 ${acc}，参与率 ${participation}%。在样本量还不够大的阶段，维持每周稳定作答比一次性加量更重要。`,
      evidence: `${s.answered} 题 · 参与 ${s.answeredMembers} 人`,
    });
  }

  const actions: ReportAction[] = [];
  if (s.neverAnsweredMembers > 0) {
    actions.push({
      title: "逐一提醒零作答学生",
      detail: `教师从成员表筛出「零作答」的 ${s.neverAnsweredMembers} 名学生，在 48 小时内逐个私聊提醒，并下发第一套必做真题（先做 15 题以上，让系统能产生诊断数据）。`,
      owner: "教师",
      priority: "high",
      metric: `3 天内班级参与率从 ${participation}% 提升到 80% 以上`,
    });
  }
  if (weak.length > 0) {
    actions.push({
      title: `针对「${weak[0].type}」开一节专项课`,
      detail: `教师用 1 课时集中讲解「${weak[0].type}」的解题步骤，讲完后随堂布置 10 道同题型练习；班委在当天收齐完成截图。讲解重点放在「为什么选 A 不选 B」的排除过程，而不是只对答案。`,
      owner: "教师",
      priority: "high",
      metric: `工作台该题型正确率从 ${weak[0].accuracy}% 提升到 60% 以上`,
    });
  }
  if (s.answered > 0) {
    actions.push({
      title: "执行每日定量任务",
      detail: `学生每天完成系统「学习看板」给出的每日任务：${s.dueToday > 0 ? `先清 ${Math.min(s.dueToday, s.memberCount * 5)} 个到期词，` : ""}再做 10~15 道题；当天没完成的，第二天由班委在班级群点名提醒。`,
      owner: "学生",
      priority: "normal",
      metric: `窗口内活跃天数从 ${s.activeDaysInWindow} 天提升到 ${Math.min(s.rangeDays, Math.max(4, Math.ceil(s.activeDaysInWindow * 1.5)))} 天以上`,
    });
  }
  if (s.accuracy !== null && s.accuracy < 65) {
    actions.push({
      title: "错题当天订正，隔天复盘",
      detail: "学生每做完一套题，把错题加入「错题本」，并逐题看「答案与解析」弄清错因；班委每周统计错题本新增数，教师抽查错得最多的题型。",
      owner: "班委",
      priority: "normal",
      metric: `近 ${s.rangeDays} 天全班正确率提升 ${Math.min(15, Math.max(5, 70 - s.accuracy))} 个百分点`,
    });
  }
  actions.push({
    title: "一周后回看学情大屏",
    detail: `教师在本报告生成 7 天后回到班级学情页重新运行本分析，对比正确率、参与率与活跃天数三条曲线，检验上述动作是否有效；若某项没有变化，再调整任务量。`,
    owner: "教师",
    priority: "normal",
    metric: `7 天后本页自动生成的新报告与当前指标的差值`,
  });

  return {
    headline,
    summary: paras.join("\n\n"),
    priorities: priorities.slice(0, 4),
    actions: actions.slice(0, 6),
    followUp: `建议 7 天后（${s.rangeDays} 天窗口仍在滚动）重新运行一次分析，重点看：参与率是否超过 80%、全班正确率是否提升 5 个百分点以上。`,
  };
}

/* ==================================================================
   校验：模型引用的「全班正确率 X%」必须与快照一致
   ================================================================== */

export type VerifyResult = {
  ok: boolean;
  /** 发现的问题；空数组表示通过 */
  issues: string[];
};

/** 「目标是 X%」不是「当前是 X%」：校验前先排除目标性表述，否则复查建议里的目标值会被误判成编数据 */
const TARGET_CONTEXT = /(?:达到|超过|突破|提升到|提升至|升至|高于|力争|目标|是否)/;

function isTargetClaim(text: string, index: number): boolean {
  const before = text.slice(Math.max(0, index - 12), index);
  return TARGET_CONTEXT.test(before);
}

export function verifyReport(report: ClassReportData, s: ClassSnapshot): VerifyResult {
  const issues: string[] = [];
  // 注意：followUp 是「几天后看什么指标」的目标（如「参与率是否达到 80%」），
  // 不是对当前值的陈述，不参与数字一致性校验。
  const allText = [
    report.headline,
    report.summary,
    ...report.priorities.map((p) => `${p.title} ${p.why} ${p.evidence}`),
    ...report.actions.map((a) => `${a.title} ${a.detail} ${a.metric}`),
  ].join("\n");

  // 1) 结构
  if (!report.headline.trim()) issues.push("缺少结论标题");
  if (report.summary.trim().length < 30) issues.push("诊断总结过短");
  if (report.priorities.length < 2) issues.push("优先级少于 2 条");
  if (report.actions.length < 2) issues.push("行动项少于 2 条");
  if (report.actions.filter((a) => a.priority === "high").length < 1) issues.push("没有高优先级行动项");

  // 2) 「全班正确率 X%」若出现，必须等于快照值
  const accPattern = /(?:全班|整体|总)?正确率[^0-9%]{0,6}(\d{1,3})\s*%/g;
  let m: RegExpExecArray | null;
  while ((m = accPattern.exec(allText)) !== null) {
    if (isTargetClaim(allText, m.index)) continue;
    const v = Number(m[1]);
    const allowed = new Set<number>();
    if (s.accuracy !== null) allowed.add(s.accuracy);
    for (const l of s.byLevel) allowed.add(l.accuracy);
    if (allowed.size > 0 && !allowed.has(v)) {
      issues.push(`引用的正确率 ${v}% 与快照（${s.accuracy}%）不一致`);
      break;
    }
  }

  // 3) 参与率若出现，必须等于真实参与率
  const partPattern = /参与率[^0-9%]{0,6}(\d{1,3})\s*%/g;
  const realPart = s.memberCount ? Math.round((s.answeredMembers / s.memberCount) * 100) : 0;
  while ((m = partPattern.exec(allText)) !== null) {
    if (isTargetClaim(allText, m.index)) continue;
    const v = Number(m[1]);
    if (v !== realPart) {
      issues.push(`引用的参与率 ${v}% 与快照（${realPart}%）不一致`);
      break;
    }
  }

  // 4) 关键数字至少出现一个，防止通篇空话
  const numbers = [String(s.answered), String(s.memberCount), String(s.accuracy ?? "")].filter(Boolean);
  if (numbers.length && !numbers.some((n) => allText.includes(n))) {
    issues.push("正文没有引用任何班级真实数字");
  }

  return { ok: issues.length === 0, issues };
}

/* ==================================================================
   主流程
   ================================================================== */

const MAX_REPORTS_PER_CLASS = 10;

/** 清理旧报告，只保留最近 N 份 */
async function pruneReports(classId: string): Promise<void> {
  const old = await prisma.classReport.findMany({
    where: { classId },
    orderBy: { createdAt: "desc" },
    skip: MAX_REPORTS_PER_CLASS,
    select: { id: true },
  });
  if (old.length === 0) return;
  await prisma.classReport.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });
}

/**
 * 运行班级学情 Agent。
 *
 * @throws ClassAgentError 班级不存在时抛错，由 API 路由转成 404
 */
export async function runClassAgent(classId: string, rangeRaw?: number | string): Promise<ClassAgentResult> {
  const startedAt = Date.now();
  const trace: AgentStep[] = [];
  let t = Date.now();
  const push = (
    key: AgentStep["key"],
    title: string,
    tool: string,
    status: AgentStep["status"],
    summary: string,
  ) => {
    const now = Date.now();
    trace.push({ seq: trace.length + 1, key, title, tool, status, summary, ms: now - t });
    t = now;
  };

  /* 1. collect */
  const cls = await prisma.classRoom.findUnique({
    where: { id: classId },
    select: { id: true, name: true, grade: true, members: { select: { userId: true } } },
  });
  if (!cls) throw new ClassAgentError("班级不存在", 404);
  push("collect", "拉取班级与成员名单", "class.load", "done", `班级「${cls.name}」· ${cls.members.length} 名成员`);

  /* 2. aggregate */
  const snap = await loadClassSnapshot(classId, parseClassRange(rangeRaw));
  if (!snap) throw new ClassAgentError("班级不存在", 404);
  push(
    "aggregate",
    "聚合窗口内作答、词库与活跃",
    "class.aggregate",
    "done",
    snap.memberCount === 0
      ? "班级暂无成员，生成空快照"
      : `${snap.rangeDays} 天窗口：${snap.answered} 题作答 · 正确率 ${snap.accuracy === null ? "—" : `${snap.accuracy}%`} · 参与 ${snap.answeredMembers} / ${snap.memberCount} 人`,
  );

  /* 3. signals */
  const signals = deriveClassSignals(snap);
  const crit = signals.filter((x) => x.level === "critical").length;
  const warn = signals.filter((x) => x.level === "warn").length;
  push(
    "signals",
    "识别学情信号",
    "rules.signals",
    "done",
    `识别 ${signals.length} 条信号${crit ? `（${crit} 条严重）` : ""}${warn ? `，${warn} 条需关注` : ""}`,
  );

  /* 4. diagnose */
  let report: ClassReportData | null = null;
  let mode: "agent" | "local" = "local";
  let model = "local-rules";
  let diagnoseFallback = false;
  let fallbackReason = "";

  if (signals.length > 0 && snap.memberCount > 0) {
    try {
      const userPrompt = buildUserPrompt(snap, signals);
      const gen = await generateText(SYSTEM_PROMPT, userPrompt);
      let parsed = normalizeReport(extractJsonObject(gen.text));
      let candidateModel = gen.model;
      // 首轮被校验拦下时，把问题清单回传给模型重写一次（受约束重试），
      // 仍然不通过才降级到规则引擎 —— 不因为一次笔误就丢掉整份 AI 诊断。
      if (parsed) {
        const firstVerify = verifyReport(parsed, snap);
        if (!firstVerify.ok) {
          const retryPrompt = `${userPrompt}

【上一版报告未通过校验，请只修正以下问题后重新输出完整的 JSON】
${firstVerify.issues.map((x) => `- ${x}`).join("\n")}
注意：参与率只能写【已识别的信号】里给出的数值，不要自行计算；priority 只能是 high 或 normal。`;
          const retry = await generateText(SYSTEM_PROMPT, retryPrompt);
          const retried = normalizeReport(extractJsonObject(retry.text));
          if (retried && verifyReport(retried, snap).ok) {
            parsed = retried;
            candidateModel = retry.model;
          }
        }
      }
      if (!parsed) {
        diagnoseFallback = true;
        fallbackReason = "模型输出不是合法 JSON 结构";
      } else {
        report = parsed;
        mode = "agent";
        model = candidateModel;
      }
    } catch (error) {
      diagnoseFallback = true;
      fallbackReason = error instanceof Error ? error.message.slice(0, 80) : "模型调用失败";
    }
  } else {
    diagnoseFallback = true;
    fallbackReason = "班级无成员或无信号，规则引擎直接归纳";
  }

  if (!report) {
    report = buildLocalReport(snap, signals);
    mode = "local";
    model = "local-rules";
  }
  push(
    "diagnose",
    mode === "agent" ? "AI 诊断与方案生成" : "规则引擎诊断（兜底）",
    mode === "agent" ? "llm.analyze" : "rules.analyze",
    diagnoseFallback ? "fallback" : "done",
    mode === "agent"
      ? `模型 ${model} 产出 ${report.priorities.length} 条优先级、${report.actions.length} 条行动项`
      : `本地规则归纳完成${fallbackReason ? `（${fallbackReason}）` : ""}`,
  );

  /* 5. compose */
  // 把「需要关注的学生」固定挂上（来自确定性信号，不让模型编名单）
  const focus = focusMembers(snap);
  push(
    "compose",
    "组装结构化报告",
    "report.compose",
    "done",
    `结论 + ${report.priorities.length} 条优先级 + ${report.actions.length} 条行动项${focus.length ? ` + ${focus.length} 名重点关注学生` : ""}`,
  );

  /* 6. verify */
  let verify = verifyReport(report, snap);
  if (!verify.ok && mode === "agent") {
    // 模型引用了对不上的数字或结构不合格 → 直接用规则版，不让错误结论进库
    const local = buildLocalReport(snap, signals);
    const localVerify = verifyReport(local, snap);
    report = local;
    mode = "local";
    model = "local-rules";
    verify = localVerify;
    push(
      "verify",
      "校验数字与数据一致性",
      "report.verify",
      "fallback",
      `模型报告未通过校验（${verify.issues.join("；") || "结构不合格"}），已改用规则引擎报告`,
    );
  } else {
    push(
      "verify",
      "校验数字与数据一致性",
      "report.verify",
      verify.ok ? "done" : "warn",
      verify.ok ? "数字与快照一致，结构合法" : `通过但有提示：${verify.issues.join("；")}`,
    );
  }

  /* 7. persist */
  const saved = await prisma.classReport.create({
    data: {
      classId,
      rangeDays: snap.rangeDays,
      snapshot: JSON.stringify(snap),
      trace: JSON.stringify(trace),
      report: JSON.stringify({ ...report, focus, signals }),
      mode,
      model,
    },
    select: { id: true, createdAt: true },
  });
  await pruneReports(classId);
  push("persist", "落库保存报告", "report.save", "done", `报告 #${saved.id.slice(0, 8)} 已保存（保留最近 ${MAX_REPORTS_PER_CLASS} 份）`);

  return {
    reportId: saved.id,
    classId,
    rangeDays: snap.rangeDays,
    mode,
    model,
    createdAt: saved.createdAt.toISOString(),
    report,
    trace,
    snapshot: snap,
    elapsedMs: Date.now() - startedAt,
  };
}

/* ==================================================================
   报告读取（页面渲染用）
   ================================================================== */

export type StoredClassReport = {
  id: string;
  rangeDays: number;
  mode: string;
  model: string;
  createdAt: string;
  report: ClassReportData & {
    focus?: { email: string; name: string | null; reason: string }[];
    signals?: ClassSignal[];
  };
  trace: AgentStep[];
  snapshot: ClassSnapshot;
};

export async function loadLatestReport(classId: string): Promise<StoredClassReport | null> {
  const row = await prisma.classReport.findFirst({
    where: { classId },
    orderBy: { createdAt: "desc" },
    select: { id: true, rangeDays: true, mode: true, model: true, createdAt: true, report: true, trace: true, snapshot: true },
  });
  if (!row) return null;
  try {
    return {
      id: row.id,
      rangeDays: row.rangeDays,
      mode: row.mode,
      model: row.model,
      createdAt: row.createdAt.toISOString(),
      report: JSON.parse(row.report) as StoredClassReport["report"],
      trace: JSON.parse(row.trace) as AgentStep[],
      snapshot: JSON.parse(row.snapshot) as ClassSnapshot,
    };
  } catch {
    return null;
  }
}
