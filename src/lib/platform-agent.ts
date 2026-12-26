import { prisma } from "./prisma";
import { generateText } from "./llm-text";
import {
  buildPlatformContext,
  derivePlatformSignals,
  loadPlatformSnapshot,
  type PlatformSignal,
  type PlatformSnapshot,
} from "./platform-analytics";

/**
 * 平台数据分析 Agent —— 与管理后台「数据分析」大屏配套的一条完整工作流：
 *
 *   collect   读全站计数与用户状态
 *   aggregate 聚合窗口内作答 / 活跃 / 题库 / 班级（确定性，读库）
 *   signals   识别平台信号（确定性规则）
 *   diagnose  大模型诊断（失败则规则引擎兜底，如实标注 mode）
 *   decide    形成 AI 决策（3~4 条，按优先级排序，带依据与预期影响）
 *   compose   组装结构化报告（结论 / 决策 / 建议 / 复查）
 *   verify    核对模型是否引用了真实数字、结构是否合法；不合格退回规则版
 *   persist   落库保存（保留最近 10 份），并输出可展示的 trace
 *
 * 边界（与班级 Agent 同一原则）：
 *   - 所有数字来自 platform-analytics 的确定性聚合；模型只做解释与排优先级，
 *     不允许改动数字，也不允许编造数据里没有的事实。
 *   - 模型不可用时退化为规则引擎，mode 如实标为 local，不冒充大模型。
 */

export type PlatformAction = {
  title: string;
  detail: string;
  /** 谁来执行：运营 / 教师 / 产品 / 管理员 */
  owner: string;
  /** high | normal */
  priority: string;
  /** 怎么衡量做完有没有用 */
  metric: string;
};

export type PlatformDecision = {
  title: string;
  /** 为什么做这个决策（引用数据） */
  rationale: string;
  /** 决策类型：促活 / 留存 / 内容 / 教学 / 结构 */
  type: string;
  /** 做了之后的预期影响 */
  impact: string;
};

export type PlatformReportData = {
  headline: string;
  summary: string;
  decisions: PlatformDecision[];
  actions: PlatformAction[];
  followUp: string;
};

export type PlatformAgentStep = {
  seq: number;
  key: "collect" | "aggregate" | "signals" | "diagnose" | "decide" | "compose" | "verify" | "persist";
  title: string;
  tool: string;
  /** done = 正常完成；fallback = 走了降级；warn = 有告警 */
  status: "done" | "fallback" | "warn";
  summary: string;
  ms: number;
};

export type PlatformAgentResult = {
  reportId: string;
  rangeDays: number;
  mode: "agent" | "local";
  model: string;
  createdAt: string;
  report: PlatformReportData;
  trace: PlatformAgentStep[];
  snapshot: PlatformSnapshot;
  elapsedMs: number;
};

export class PlatformAgentError extends Error {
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

const SYSTEM_PROMPT = `你是英语学习平台的运营数据分析师与决策顾问。你会拿到整站某个统计窗口内的真实数据与已识别的信号，你的任务是给平台管理员一份可以直接执行的诊断、决策与建议。

硬性规则（违反即无效）：
1. 只能引用给定数据里出现过的数字，禁止编造任何数据、比例或名单。
2. 活跃率、正确率、D7 留存、注册人数、题量必须与给定数据完全一致（例如「活跃率 20%」不能写成「30%」）。
3. 结论要落到具体：哪个指标、多少人、什么时间范围；不要写「要继续努力」这类空话。
4. 决策要回答「做什么 + 为什么现在做 + 做完预期怎样」；建议要能在 1~2 周内落地：谁来做（运营 / 教师 / 产品 / 管理员）、做什么、怎么检查。
5. 样本不足时必须如实说明「样本偏少，结论仅供参考」，不得假装确定。
6. 班级功能已经上线：即使「班级：0 个」，也只能说「尚未建立班级 / 还没有人建班」，绝不能说「没有班级功能 / 不支持班级 / 缺乏班级功能」。
7. 只输出一个 JSON 对象，不要 markdown 代码块，不要解释文字。`;

function buildUserPrompt(s: PlatformSnapshot, signals: PlatformSignal[]): string {
  const ctx = buildPlatformContext(s);
  const signalJson = JSON.stringify(signals.map((x) => ({ code: x.code, level: x.level, text: x.text })), null, 2);
  return `${ctx}

【信号（JSON）】
${signalJson}

请严格按以下 JSON 结构输出（字段一个都不能少）：
{
  "headline": "一句话结论，不超过 45 字，必须引用至少一个平台真实数字",
  "summary": "2~3 段诊断性总结，段间用 \\n\\n 分隔。每段 70~140 字，讲清现状、主要原因、最需要优先解决的问题",
  "decisions": [
    { "title": "决策标题（≤18 字）", "rationale": "为什么做出这个决策（引用数据）", "type": "促活|留存|内容|教学|结构", "impact": "预期影响（可量化）" }
  ],
  "actions": [
    { "title": "建议标题（≤20 字）", "detail": "具体怎么做（谁做、做什么、什么时候完成）", "owner": "运营|教师|产品|管理员", "priority": "high|normal", "metric": "怎么验证有效果（可量化）" }
  ],
  "followUp": "一句复查建议：几天后看什么指标"
}
要求：
- decisions 3~4 条，按重要性降序，且必须覆盖至少两类：数据/样本、用户增长与活跃、内容与题型、班级教学。
- actions 4~6 条，至少 2 条 high 优先级，且覆盖「数据与样本」「用户动作」「内容/教学动作」中的至少两类。
- 活跃率固定为「窗口内活跃人数 / 注册用户总数」，数值已在【信号】里给出（如「活跃率 20%（1 / 5 人）」），引用时必须原样照抄，不得自己另算。
- 活跃率、正确率、D7 留存、注册人数、题量、题量占比六类数字只能来自本消息里的数据，禁止估算或换算；
- priority 字段只能填英文 high 或 normal，owner 字段只能填 运营 / 教师 / 产品 / 管理员，type 字段只能填 促活 / 留存 / 内容 / 教学 / 结构。
- 数据样本偏少（thin_data）时，summary 必须包含「样本偏少，仅供参考」的表述，且不得给出精确的百分比预测。`;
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

const str = (v: unknown, max = 400): string => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** 把模型 JSON 归一化成 PlatformReportData；结构不合法返回 null */
function normalizeReport(raw: unknown): PlatformReportData | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const headline = str(o.headline, 120);
  const summary = str(o.summary, 1400);
  if (!headline || !summary) return null;

  const decisions: PlatformDecision[] = Array.isArray(o.decisions)
    ? (o.decisions as unknown[])
        .map((d) => {
          const x = (d ?? {}) as Record<string, unknown>;
          return {
            title: str(x.title, 60),
            rationale: str(x.rationale, 260),
            type: str(x.type, 10) || "结构",
            impact: str(x.impact, 160),
          };
        })
        .filter((d) => d.title && d.rationale)
        .slice(0, 4)
    : [];
  const actions: PlatformAction[] = Array.isArray(o.actions)
    ? (o.actions as unknown[])
        .map((a) => {
          const x = (a ?? {}) as Record<string, unknown>;
          return {
            title: str(x.title, 60),
            detail: str(x.detail, 260),
            owner: str(x.owner, 10) || "运营",
            priority: x.priority === "high" ? "high" : "normal",
            metric: str(x.metric, 140),
          };
        })
        .filter((a) => a.title && a.detail)
        .slice(0, 6)
    : [];
  const followUp = str(o.followUp, 180);

  if (decisions.length < 2 || actions.length < 2) return null;
  return { headline, summary, decisions, actions, followUp };
}

/** 规则引擎生成的同结构报告：模型不可用时的诚实兜底 */
export function buildLocalReport(s: PlatformSnapshot, signals: PlatformSignal[]): PlatformReportData {
  const acc = s.answers.accuracyInRange === null ? "—" : `${s.answers.accuracyInRange}%`;
  const thin = s.thinData;

  const headline =
    s.users.activeInRange === 0
      ? `近 ${s.rangeDays} 天全站活跃 0 人（注册 ${s.users.total} 人），首要动作是促活`
      : `活跃率 ${s.users.activeRate}%，窗口正确率 ${acc}${thin ? "；样本偏少，仅供参考" : ""}`;

  const paras: string[] = [];
  paras.push(
    `统计窗口 ${s.rangeDays} 天内，全站 ${s.users.total} 名注册用户中有 ${s.users.activeInRange} 人产生行为，活跃率 ${s.users.activeRate}%；新增注册 ${s.users.newInRange} 人${
      s.users.prevNew > 0
        ? `（上期 ${s.users.prevNew} 人，环比 ${Math.round(((s.users.newInRange - s.users.prevNew) / s.users.prevNew) * 100)}%）`
        : "（上期无新增，无法计算环比）"
    }。${s.states.never > 0 ? `其中 ${s.states.never} 人入站以来一题未做、未产生任何行为，是首要需要拉动的群体。` : ""}`,
  );
  paras.push(
    `题库侧 ${s.question.total} 题覆盖 ${s.question.typeCount} 类题型，头部三类合计占 ${s.question.top3Share}%，结构健康；试卷 ${s.papers.total} 套（CET4 ${s.papers.cet4} / CET6 ${s.papers.cet6}）配比 ${
      s.papers.cet4 === s.papers.cet6 ? "均衡" : "有倾斜"
    }。${
      s.classes.count === 0
        ? "平台尚未建立班级，缺少班级维度的对比数据，是当前最大的观测盲区。"
        : `已建班级 ${s.classes.count} 个、成员 ${s.classes.members} 人。`
    }`,
  );
  if (thin) {
    paras.push(
      `需要明确：当前只有 ${s.users.total} 名用户、${s.answers.total} 道作答，样本偏少，上述比例类指标波动会很大，结论仅供参考；${s.retention.rate === null ? "D7 留存暂无可用队列。" : `D7 留存 ${s.retention.rate}% 仅来自 ${s.retention.cohort} 人的队列。`}`,
    );
  }

  const decisions: PlatformDecision[] = [];
  if (s.users.activeInRange === 0 || s.users.activeRate < 30) {
    decisions.push({
      title: "先解决「注册了不用」",
      rationale: `活跃率仅 ${s.users.activeRate}%（${s.users.activeInRange} / ${s.users.total} 人），${s.states.never} 人从未产生任何行为；促活在留存之前。`,
      type: "促活",
      impact: `目标：两周内窗口活跃率从 ${s.users.activeRate}% 提升到 40% 以上`,
    });
  }
  if (s.classes.count === 0) {
    decisions.push({
      title: "把班级体系用起来",
      rationale: `班级 0 个，平台只有个体数据、没有班级维度的对比与教学闭环，教师无法据此布置任务。`,
      type: "结构",
      impact: "至少建立 1 个班级并把注册邮箱加入，产生首份班级学情报告",
    });
  }
  if (s.answers.accuracyInRange !== null && s.answers.accuracyInRange < 65) {
    decisions.push({
      title: "按题型而不是按整套提正确率",
      rationale: `窗口正确率 ${s.answers.accuracyInRange}%（${s.answers.inRangeCorrect} / ${s.answers.inRange} 题），正确率偏低时应先定位失分题型再练量。`,
      type: "教学",
      impact: `目标：窗口正确率从 ${s.answers.accuracyInRange}% 提升 ${Math.min(15, Math.max(5, 70 - s.answers.accuracyInRange))} 个百分点`,
    });
  }
  if (s.question.total > 0) {
    decisions.push({
      title: "内容存量够用，别急着加题",
      rationale: `题库 ${s.question.total} 题、${s.question.typeCount} 类题型，头部三类占 ${s.question.top3Share}%；当前瓶颈在用题而不是有题。`,
      type: "内容",
      impact: "把资源从「加题」转向「把已有题推给需要的人」",
    });
  }
  if (decisions.length < 2) {
    decisions.push({
      title: "保持节奏，扩大样本",
      rationale: `当前活跃率 ${s.users.activeRate}%、累计作答 ${s.answers.total} 题${thin ? "，样本偏少" : ""}；这个阶段稳住周节奏比一次性加量更重要。`,
      type: "留存",
      impact: "连续 2 个窗口活跃率不下降，样本量翻倍后再看留存",
    });
  }

  const actions: PlatformAction[] = [];
  if (s.states.never > 0) {
    actions.push({
      title: "给从未使用的用户推第一道题",
      detail: `运营从用户明细筛出「未激活」的 ${s.states.never} 人，48 小时内通过站内信或邮件推送一套「5 题入门卷」，并告知 3 分钟可完成。`,
      owner: "运营",
      priority: "high",
      metric: `3 天内未激活用户从 ${s.states.never} 人降到 ${Math.max(0, s.states.never - 2)} 人`,
    });
  }
  if (s.users.activeInRange === 0) {
    actions.push({
      title: "唤醒沉默用户",
      detail: "管理员导出「近 30 天零行为」名单，由运营逐一触达，附上最近一次未完成的题目，降低回归门槛。",
      owner: "管理员",
      priority: "high",
      metric: `7 天内窗口活跃用户从 ${s.users.activeInRange} 人提升到 ${Math.max(2, Math.ceil(s.users.total * 0.4))} 人`,
    });
  }
  if (s.answers.inRange > 0) {
    actions.push({
      title: "每日 1 题保持节奏",
      detail: `面向已激活的 ${s.users.activeInRange} 名用户推「每日一题」，连续完成 7 天奖励一次错题复盘提醒。`,
      owner: "产品",
      priority: "normal",
      metric: `窗口活跃天数从 ${s.series.filter((d) => d.active > 0).length} 天提升到 ${Math.min(s.rangeDays, Math.max(6, Math.ceil(s.series.filter((d) => d.active > 0).length * 1.5)))} 天以上`,
    });
  }
  if (s.classes.count === 0) {
    actions.push({
      title: "建第一个班并跑一次学情分析",
      detail: "管理员在「班级学情」新建班级、把已注册邮箱加入，点击「运行 Agent 分析」生成首份班级报告；班级维度是平台级决策的对照组。",
      owner: "管理员",
      priority: "normal",
      metric: "班级数从 0 提升到 1，并产生 1 份 mode=agent 的报告",
    });
  }
  actions.push({
    title: "一周后回看数据分析大屏",
    detail: `管理员在本报告生成 7 天后回到数据分析页重新运行本分析，对比活跃率、正确率与新增注册三条线，检验动作是否有效；无变化则调整触达方式。`,
    owner: "管理员",
    priority: "normal",
    metric: "7 天后新报告与当前指标的差值",
  });

  return {
    headline,
    summary: paras.join("\n\n"),
    decisions: decisions.slice(0, 4),
    actions: actions.slice(0, 6),
    followUp: `建议 7 天后重新运行一次分析，重点看：活跃率是否从 ${s.users.activeRate}% 提升、未激活人数是否从 ${s.states.never} 人下降${thin ? "（当前样本偏少，先看趋势方向即可）" : ""}。`,
  };
}

/* ==================================================================
   校验：模型引用的数字必须与平台快照一致
   ================================================================== */

export type VerifyResult = {
  ok: boolean;
  issues: string[];
};

/** 「目标是 X%」不是「当前是 X%」：校验前先排除目标性表述 */
const TARGET_CONTEXT = /(?:达到|超过|突破|提升到|提升至|升至|高于|力争|目标|是否|降到|下降到)/;

function isTargetClaim(text: string, index: number): boolean {
  const before = text.slice(Math.max(0, index - 12), index);
  return TARGET_CONTEXT.test(before);
}

export function verifyReport(report: PlatformReportData, s: PlatformSnapshot): VerifyResult {
  const issues: string[] = [];
  const allText = [
    report.headline,
    report.summary,
    ...report.decisions.map((d) => `${d.title} ${d.rationale} ${d.impact}`),
    ...report.actions.map((a) => `${a.title} ${a.detail} ${a.metric}`),
  ].join("\n");

  // 1) 结构
  if (!report.headline.trim()) issues.push("缺少结论标题");
  if (report.summary.trim().length < 30) issues.push("诊断总结过短");
  if (report.decisions.length < 2) issues.push("决策少于 2 条");
  if (report.actions.length < 2) issues.push("建议少于 2 条");
  if (report.actions.filter((a) => a.priority === "high").length < 1) issues.push("没有高优先级建议");

  // 2) 活跃率必须等于快照值
  const ratePattern = /活跃率[^0-9%]{0,8}(\d{1,3})\s*%/g;
  let m: RegExpExecArray | null;
  while ((m = ratePattern.exec(allText)) !== null) {
    if (isTargetClaim(allText, m.index)) continue;
    const v = Number(m[1]);
    if (v !== s.users.activeRate) {
      issues.push(`引用的活跃率 ${v}% 与快照（${s.users.activeRate}%）不一致`);
      break;
    }
  }

  // 3) 正确率若出现，必须等于窗口正确率或累计正确率
  const accPattern = /(?:窗口|全站|累计|全班|整体|总)?正确率[^0-9%]{0,8}(\d{1,3})\s*%/g;
  while ((m = accPattern.exec(allText)) !== null) {
    if (isTargetClaim(allText, m.index)) continue;
    const v = Number(m[1]);
    const allowed = new Set<number>();
    if (s.answers.accuracyInRange !== null) allowed.add(s.answers.accuracyInRange);
    if (s.answers.accuracyAll !== null) allowed.add(s.answers.accuracyAll);
    if (allowed.size > 0 && !allowed.has(v)) {
      issues.push(`引用的正确率 ${v}% 与快照（窗口 ${s.answers.accuracyInRange ?? "—"}% / 累计 ${s.answers.accuracyAll ?? "—"}%）不一致`);
      break;
    }
  }

  // 4) D7 留存若出现，必须等于真实值
  const retPattern = /D7\s*留存[^0-9%]{0,8}(\d{1,3})\s*%/g;
  if (s.retention.rate !== null) {
    while ((m = retPattern.exec(allText)) !== null) {
      if (isTargetClaim(allText, m.index)) continue;
      const v = Number(m[1]);
      if (v !== s.retention.rate) {
        issues.push(`引用的 D7 留存 ${v}% 与快照（${s.retention.rate}%）不一致`);
        break;
      }
    }
  }

  // 5) 样本偏少时必须诚实声明
  if (s.thinData && !/样本偏少|样本不足|仅供参考/.test(allText)) {
    issues.push("样本偏少但正文没有声明「仅供参考」");
  }

  // 6) 「0 个班」不是「没有班级功能」：班级功能已上线，只是还没人建班。
  //    模型容易把「数据为空」说成「功能缺失」，这是事实错误，必须拦。
  if (/(?:无|没有|缺乏|缺少|不支持|不具备|并未|不提供)\s*班级(?:功能|管理|体系|模块)/.test(allText)) {
    issues.push("把「尚未建立班级」误写成「没有班级功能」；班级功能已上线，只是班级数为 0");
  }

  // 7) 关键数字至少出现一个，防止通篇空话
  const numbers = [String(s.users.total), String(s.users.activeInRange), String(s.users.activeRate)].filter(Boolean);
  if (!numbers.some((n) => allText.includes(n))) {
    issues.push("正文没有引用任何平台真实数字");
  }

  return { ok: issues.length === 0, issues };
}

/* ==================================================================
   主流程
   ================================================================== */

const MAX_REPORTS = 10;

/** 清理旧报告，只保留最近 N 份 */
async function pruneReports(): Promise<void> {
  const old = await prisma.platformReport.findMany({
    orderBy: { createdAt: "desc" },
    skip: MAX_REPORTS,
    select: { id: true },
  });
  if (old.length === 0) return;
  await prisma.platformReport.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });
}

/**
 * 运行平台数据分析 Agent。
 *
 * @throws PlatformAgentError 参数非法时抛错，由 API 路由转成 400
 */
export async function runPlatformAgent(
  rangeRaw?: number | string,
  onProgress?: (step: PlatformAgentStep) => void,
): Promise<PlatformAgentResult> {
  const startedAt = Date.now();
  const trace: PlatformAgentStep[] = [];
  let t = Date.now();
  const push = (
    key: PlatformAgentStep["key"],
    title: string,
    tool: string,
    status: PlatformAgentStep["status"],
    summary: string,
  ) => {
    const now = Date.now();
    const step: PlatformAgentStep = { seq: trace.length + 1, key, title, tool, status, summary, ms: now - t };
    trace.push(step);
    t = now;
    try {
      onProgress?.(step);
    } catch {
      /* 进度回调失败不影响工作流本身 */
    }
  };

  /* 1. collect */
  const [totalUsers, totalAnswers, totalQuestions] = await Promise.all([
    prisma.user.count(),
    prisma.answer.count(),
    prisma.question.count(),
  ]);
  push(
    "collect",
    "读取全站计数与数据窗口",
    "platform.load",
    "done",
    `${totalUsers} 名用户 · ${totalAnswers} 道作答 · ${totalQuestions} 道题库`,
  );

  /* 2. aggregate */
  const snap = await loadPlatformSnapshot(rangeRaw);
  push(
    "aggregate",
    "聚合窗口内活跃、作答、题库与班级",
    "platform.aggregate",
    "done",
    `${snap.rangeDays} 天窗口：${snap.users.activeInRange} 人活跃（活跃率 ${snap.users.activeRate}%）· 窗口作答 ${snap.answers.inRange} 题 · 正确率 ${
      snap.answers.accuracyInRange ?? "—"
    }%`,
  );

  /* 3. signals */
  const signals = derivePlatformSignals(snap);
  const crit = signals.filter((x) => x.level === "critical").length;
  const warn = signals.filter((x) => x.level === "warn").length;
  push(
    "signals",
    "识别平台信号",
    "rules.signals",
    "done",
    `识别 ${signals.length} 条信号${crit ? `（${crit} 条严重）` : ""}${warn ? `，${warn} 条需关注` : ""}`,
  );

  /* 4. diagnose + 5. decide */
  let report: PlatformReportData | null = null;
  let mode: "agent" | "local" = "local";
  let model = "local-rules";
  let diagnoseFallback = false;
  let fallbackReason = "";

  if (signals.length > 0) {
    try {
      const userPrompt = buildUserPrompt(snap, signals);
      const gen = await generateText(SYSTEM_PROMPT, userPrompt, 2400);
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
注意：活跃率只能写【信号】里给出的数值，不要自行计算；priority 只能是 high 或 normal；数据样本偏少时必须写明「样本偏少，仅供参考」。`;
          const retry = await generateText(SYSTEM_PROMPT, retryPrompt, 2400);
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
    fallbackReason = "没有任何可分析信号，规则引擎直接归纳";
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
      ? `模型 ${model} 产出 ${report.decisions.length} 条决策、${report.actions.length} 条建议`
      : `本地规则归纳完成${fallbackReason ? `（${fallbackReason}）` : ""}`,
  );

  push(
    "decide",
    "AI 决策与优先级排序",
    "decision.rank",
    "done",
    `${report.decisions.length} 条决策` +
      (report.decisions.length ? `：${report.decisions.map((d) => `${d.title}（${d.type}）`).join(" / ")}` : ""),
  );

  /* 6. compose */
  push(
    "compose",
    "组装结构化报告",
    "report.compose",
    "done",
    `结论 + ${report.decisions.length} 条决策 + ${report.actions.length} 条建议`,
  );

  /* 7. verify */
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

  /* 8. persist */
  // 先建行拿到 id，再把「保存」这一步写进 trace 并回写库；
  // 否则落库的 trace 只有前 7 步，页面刷新回显时会少最后一步（与实时运行不一致）。
  const saved = await prisma.platformReport.create({
    data: {
      rangeDays: snap.rangeDays,
      snapshot: JSON.stringify(snap),
      trace: JSON.stringify(trace),
      report: JSON.stringify({ ...report, signals }),
      mode,
      model,
    },
    select: { id: true, createdAt: true },
  });
  push("persist", "落库保存报告", "report.save", "done", `报告 #${saved.id.slice(0, 8)} 已保存（保留最近 ${MAX_REPORTS} 份）`);
  await prisma.platformReport.update({
    where: { id: saved.id },
    data: { trace: JSON.stringify(trace) },
  });
  await pruneReports();

  return {
    reportId: saved.id,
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

export type StoredPlatformReport = {
  id: string;
  rangeDays: number;
  mode: string;
  model: string;
  createdAt: string;
  report: PlatformReportData & { signals?: PlatformSignal[] };
  trace: PlatformAgentStep[];
  snapshot: PlatformSnapshot;
};

export async function loadLatestPlatformReport(): Promise<StoredPlatformReport | null> {
  const row = await prisma.platformReport.findFirst({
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
      report: JSON.parse(row.report) as StoredPlatformReport["report"],
      trace: JSON.parse(row.trace) as PlatformAgentStep[],
      snapshot: JSON.parse(row.snapshot) as PlatformSnapshot,
    };
  } catch {
    return null;
  }
}
