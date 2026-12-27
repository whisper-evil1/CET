import { prisma } from "@/lib/prisma";

/**
 * 订阅档位与每日配额（免费 / 会员 / 校园版）。
 *
 * 设计原则：
 * 1. 真题、词库、错题本、学习计划永远免费——学习主链路不设墙。
 * 2. 配额只管 AI 生成类入口（答疑、解析、拍照搜题、创作），
 *    既是成本护栏，也是档位差异化的抓手。
 * 3. 计数口径为「本地日（UTC+8）每天每个入口」，与 LoginDay 一致。
 * 4. 超限返回结构化的 429 信息，前端可直接展示「今日已用 x/y」。
 */

export type PlanId = "free" | "member" | "campus";

/** 受配额管理的功能入口 */
export type QuotaSurface = "ai_assistant" | "ai_chat" | "photo_solve" | "creation" | "word_image";

export type PlanLimits = Record<QuotaSurface, number>;

export interface PlanDef {
  id: PlanId;
  name: string;
  /** 展示用价格文案 */
  price: string;
  /** 折合每月成本（元），年付/学期付折算 */
  monthlyCny: number;
  /** 每日配额；-1 = 不限 */
  limits: PlanLimits;
  perks: string[];
}

export const PLANS: Record<PlanId, PlanDef> = {
  free: {
    id: "free",
    name: "免费版",
    price: "¥0",
    monthlyCny: 0,
    limits: {
      ai_assistant: 10,
      ai_chat: 20,
      photo_solve: 5,
      creation: 1,
      word_image: 3,
    },
    perks: [
      "68 套真题不限量练习",
      "错题本 / 词库 / 学习计划完整功能",
      "AI 答疑 10 次/日（含联网检索与引用）",
      "题目 AI 解析 20 次/日",
      "拍照搜题 5 次/日",
      "词卡 AI 配图 3 次/日",
    ],
  },
  member: {
    id: "member",
    name: "会员版",
    price: "¥18/月 · ¥168/年",
    monthlyCny: 14,
    limits: {
      ai_assistant: 100,
      ai_chat: 200,
      photo_solve: 50,
      creation: 10,
      word_image: 50,
    },
    perks: [
      "免费版全部功能",
      "AI 答疑 100 次/日",
      "题目 AI 解析 200 次/日",
      "拍照搜题 50 次/日",
      "创作工坊 10 次/日",
      "词卡 AI 配图 50 次/日",
      "优先排队（高峰期限流更宽松）",
    ],
  },
  campus: {
    id: "campus",
    name: "校园版",
    price: "¥9,800/年/校（≤500 席）",
    monthlyCny: 1.63,
    limits: {
      ai_assistant: 500,
      ai_chat: 500,
      photo_solve: 200,
      creation: 50,
      word_image: 200,
    },
    perks: [
      "会员版全部功能",
      "班级学情 / 教师看板 / 月报导出",
      "AI 调用审计与用量报表",
      "校内数据隔离部署可选",
      "专属对接与培训",
    ],
  },
};

/** 档位过期回落到免费版 */
export function effectivePlanId(plan: string | null | undefined, expiresAt: Date | null | undefined): PlanId {
  if (plan === "member" || plan === "campus") {
    if (!expiresAt || expiresAt.getTime() > Date.now()) return plan;
  }
  return "free";
}

export function planOf(plan: string | null | undefined, expiresAt: Date | null | undefined): PlanDef {
  return PLANS[effectivePlanId(plan, expiresAt)];
}

/**
 * 演示账号白名单：全部 AI 入口不限量。
 * 比赛 / 演示场合高频点按不被配额拦截，页面上的额度面板显示「不限」。
 */
const DEMO_EMAILS = new Set(["demo@cet.local", "admin@cet.local", "alice@cet.local"]);

const UNLIMITED_LIMITS: PlanLimits = {
  ai_assistant: -1,
  ai_chat: -1,
  photo_solve: -1,
  creation: -1,
  word_image: -1,
};

export function isDemoEmail(email: string | null | undefined): boolean {
  return !!email && DEMO_EMAILS.has(email.trim().toLowerCase());
}

/** 演示账号的档位：不限量，展示名「演示版」 */
function demoPlan(): PlanDef {
  return {
    id: "free",
    name: "演示版",
    price: "演示不限量",
    monthlyCny: 0,
    limits: UNLIMITED_LIMITS,
    perks: ["演示账号 · 全部 AI 入口不限量"],
  };
}

/** 按用户解析档位：演示账号一律不限量，其余按订阅档位/有效期 */
export function planForUser(user: {
  plan?: string | null;
  planExpiresAt?: Date | null;
  email?: string | null;
}): PlanDef {
  if (isDemoEmail(user?.email)) return demoPlan();
  return planOf(user?.plan, user?.planExpiresAt);
}

/** UTC+8 本地日 YYYY-MM-DD（与 LoginDay / SignIn 同口径） */
export function localDay(d = new Date()): string {
  const t = new Date(d.getTime() + 8 * 3600_000);
  return t.toISOString().slice(0, 10);
}

export interface QuotaState {
  plan: PlanDef;
  surface: QuotaSurface;
  used: number;
  limit: number;
  remaining: number;
  unlimited: boolean;
}

/** 只读查询今日已用量（不扣减） */
export async function peekQuota(userId: string, surface: QuotaSurface): Promise<QuotaState> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { plan: true, planExpiresAt: true, email: true },
  });
  const plan = planForUser(user ?? {});
  const limit = plan.limits[surface];
  const day = localDay();
  const row = await prisma.planUsage.findUnique({
    where: { userId_day_surface: { userId, day, surface } },
    select: { count: true },
  });
  const used = row?.count ?? 0;
  return {
    plan,
    surface,
    used,
    limit,
    remaining: limit < 0 ? Number.MAX_SAFE_INTEGER : Math.max(0, limit - used),
    unlimited: limit < 0,
  };
}

/**
 * 扣减一次配额。返回是否放行；
 * 超限时不扣减并返回当前状态，由调用方决定 429 文案。
 */
export async function consumeQuota(
  userId: string,
  surface: QuotaSurface,
): Promise<{ ok: boolean; state: QuotaState }> {
  const state = await peekQuota(userId, surface);
  if (state.unlimited || state.remaining > 0) {
    await prisma.planUsage.upsert({
      where: { userId_day_surface: { userId, day: localDay(), surface } },
      create: { userId, day: localDay(), surface, count: 1 },
      update: { count: { increment: 1 } },
    });
    return { ok: true, state: { ...state, used: state.used + 1, remaining: Math.max(0, state.remaining - 1) } };
  }
  return { ok: false, state };
}

/** 超限提示文案（前端/接口共用） */
export function quotaExceededMessage(state: QuotaState): string {
  return `今日「${surfaceLabel(state.surface)}」次数已用完（${state.used}/${state.limit}）。${state.plan.name}明日重置，升级会员可提高额度。`;
}

export function surfaceLabel(surface: QuotaSurface): string {
  switch (surface) {
    case "ai_assistant":
      return "AI 答疑";
    case "ai_chat":
      return "AI 解析";
    case "photo_solve":
      return "拍照搜题";
    case "creation":
      return "创作工坊";
    case "word_image":
      return "词卡 AI 配图";
    default:
      return surface;
  }
}
