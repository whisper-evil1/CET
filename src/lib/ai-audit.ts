import { prisma } from "@/lib/prisma";
import { flagsToJson, estimateTokens, type SafetyFlag } from "@/lib/ai-safety";
import { consumeFallbackEvents, type FallbackEvent } from "@/lib/ai";

/**
 * AI 调用审计：每次模型调用（含降级）落一条 AiCallLog。
 *
 * 字段口径：
 *   surface     调用入口（chat / assistant / grade / eval …）
 *   mode        live=真实模型  mock=模拟流  local=本地规则  fallback=降级
 *   status      ok | error | blocked（输入被拦） | moderated（输出被审）
 *   tokens      优先取上游 usage；缺失时用 estimateTokens(chars) 估算
 *
 * 降级事件（ai.ts 的 fallbackConfig 接力）会单独落 surface="ai-fallback"、
 * mode="fallback" 的审计行，errorMsg 记 from→to 与原因，管理端可见降级频次。
 *
 * logAiCall 永不抛错：审计失败不能影响答疑主链路。
 */

export type AiCallAuditInput = {
  surface: string;
  userId?: string | null;
  provider: string;
  model: string;
  mode?: "live" | "mock" | "local" | "fallback";
  status?: "ok" | "error" | "blocked" | "moderated";
  durationMs?: number;
  promptTokens?: number;
  completionTokens?: number;
  toolCalls?: number;
  inputChars?: number;
  outputChars?: number;
  safetyFlags?: SafetyFlag[];
  errorCode?: string | null;
  errorMsg?: string | null;
  requestId?: string | null;
};

/** 降级事件落审计：每条一行，surface=ai-fallback / mode=fallback */
async function flushFallbackAudit(userId?: string | null): Promise<void> {
  const events: FallbackEvent[] = consumeFallbackEvents();
  for (const e of events) {
    try {
      await prisma.aiCallLog.create({
        data: {
          userId: userId || null,
          surface: "ai-fallback",
          provider: e.from.split("/")[0].slice(0, 32),
          model: e.from.slice(0, 64),
          mode: "fallback",
          status: "ok",
          durationMs: 0,
          errorMsg: `${e.kind} ${e.from} → ${e.to}：${e.reason}`.slice(0, 300),
          requestId: String(e.at),
        },
      });
    } catch {
      /* 审计失败静默 */
    }
  }
}

export async function logAiCall(input: AiCallAuditInput): Promise<void> {
  await flushFallbackAudit(input.userId);
  try {
    const promptTokens =
      input.promptTokens && input.promptTokens > 0
        ? input.promptTokens
        : estimateTokens(input.inputChars ?? 0);
    const completionTokens =
      input.completionTokens && input.completionTokens > 0
        ? input.completionTokens
        : estimateTokens(input.outputChars ?? 0);

    await prisma.aiCallLog.create({
      data: {
        userId: input.userId || null,
        surface: input.surface.slice(0, 32),
        provider: input.provider.slice(0, 32),
        model: input.model.slice(0, 64),
        mode: input.mode ?? "live",
        status: input.status ?? "ok",
        durationMs: Math.max(0, Math.round(input.durationMs ?? 0)),
        promptTokens,
        completionTokens,
        totalTokens: promptTokens + completionTokens,
        toolCalls: Math.max(0, Math.round(input.toolCalls ?? 0)),
        inputChars: Math.max(0, Math.round(input.inputChars ?? 0)),
        outputChars: Math.max(0, Math.round(input.outputChars ?? 0)),
        safetyFlags: flagsToJson(input.safetyFlags ?? []),
        errorCode: input.errorCode?.slice(0, 64) || null,
        errorMsg: input.errorMsg?.slice(0, 300) || null,
        requestId: input.requestId?.slice(0, 64) || null,
      },
    });
  } catch {
    // 审计写入失败静默：绝不拖垮答疑
  }
}

/** 最近若干条审计（管理端/评测脚本用） */
export async function recentAiCalls(limit = 50) {
  return prisma.aiCallLog.findMany({
    orderBy: { createdAt: "desc" },
    take: Math.min(Math.max(limit, 1), 200),
  });
}

/** 按入口聚合的简要统计（近 N 天） */
export async function aiCallStats(days = 7) {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const rows = await prisma.aiCallLog.findMany({
    where: { createdAt: { gte: since } },
    select: {
      surface: true,
      status: true,
      mode: true,
      durationMs: true,
      totalTokens: true,
      safetyFlags: true,
    },
  });
  const bySurface = new Map<string, { count: number; ms: number; tokens: number; errors: number; safety: number }>();
  for (const r of rows) {
    const cur = bySurface.get(r.surface) ?? { count: 0, ms: 0, tokens: 0, errors: 0, safety: 0 };
    cur.count += 1;
    cur.ms += r.durationMs;
    cur.tokens += r.totalTokens;
    if (r.status === "error") cur.errors += 1;
    if (r.safetyFlags && r.safetyFlags !== "[]") cur.safety += 1;
    bySurface.set(r.surface, cur);
  }
  return {
    since,
    total: rows.length,
    bySurface: [...bySurface.entries()].map(([surface, v]) => ({
      surface,
      count: v.count,
      avgMs: v.count ? Math.round(v.ms / v.count) : 0,
      tokens: v.tokens,
      errors: v.errors,
      safetyHits: v.safety,
    })),
  };
}

/**
 * AI 反馈入参净化（纯函数）：白名单 rating / reason / surface，长度截断。
 * 路由把 request.json() 的结果丢进来，出问题的输入直接被归到安全默认值。
 */
export const FEEDBACK_RATINGS = ["helpful", "problem"] as const;
export const FEEDBACK_REASONS = ["wrong", "unsafe", "irrelevant", "other"] as const;
export const FEEDBACK_SURFACES = ["assistant", "chat", "grade", "word-image", "agent", "other"] as const;

export type NormalizedFeedback = {
  surface: string;
  rating: "helpful" | "problem";
  reason: "wrong" | "unsafe" | "irrelevant" | "other" | null;
  comment: string | null;
  callId: string | null;
};

export function normalizeAiFeedback(raw: unknown): NormalizedFeedback | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const ratingRaw = typeof o.rating === "string" ? o.rating.trim() : "";
  if (!(FEEDBACK_RATINGS as readonly string[]).includes(ratingRaw)) return null;
  const rating = ratingRaw as NormalizedFeedback["rating"];

  const surfaceRaw = typeof o.surface === "string" ? o.surface.trim() : "";
  const surface = (FEEDBACK_SURFACES as readonly string[]).includes(surfaceRaw)
    ? surfaceRaw
    : "other";

  const reasonRaw = typeof o.reason === "string" ? o.reason.trim() : "";
  const reason = (FEEDBACK_REASONS as readonly string[]).includes(reasonRaw)
    ? (reasonRaw as NormalizedFeedback["reason"])
    : null;
  // 举报不给类型时归 other，统计里至少可见
  const finalReason = rating === "problem" ? (reason ?? "other") : null;

  const comment = typeof o.comment === "string" ? o.comment.trim().slice(0, 200) : null;
  const callId = typeof o.callId === "string" ? o.callId.trim().slice(0, 64) : null;

  return { surface, rating, reason: finalReason, comment: comment || null, callId: callId || null };
}

/**
 * AI 反馈聚合（举报闭环）：近 N 天 helpful/problem 计数、按入口与问题类型分组。
 * 管理端 /admin/ai-logs 用它看「多少回答被举报、都报了什么」。
 */
export async function feedbackStats(days = 7) {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const rows = await prisma.aiFeedback.findMany({
    where: { createdAt: { gte: since } },
    select: { surface: true, rating: true, reason: true, createdAt: true },
  });
  const helpful = rows.filter((r) => r.rating === "helpful").length;
  const problem = rows.filter((r) => r.rating === "problem").length;
  const bySurface = new Map<string, { helpful: number; problem: number }>();
  const byReason = new Map<string, number>();
  for (const r of rows) {
    const cur = bySurface.get(r.surface) ?? { helpful: 0, problem: 0 };
    if (r.rating === "helpful") cur.helpful += 1;
    else cur.problem += 1;
    bySurface.set(r.surface, cur);
    if (r.rating === "problem" && r.reason) {
      byReason.set(r.reason, (byReason.get(r.reason) ?? 0) + 1);
    }
  }
  return {
    since,
    total: rows.length,
    helpful,
    problem,
    problemRate: rows.length ? `${((problem / rows.length) * 100).toFixed(1)}%` : "—",
    bySurface: [...bySurface.entries()].map(([surface, v]) => ({ surface, ...v })),
    byReason: [...byReason.entries()]
      .map(([reason, n]) => ({ reason, n }))
      .sort((a, b) => b.n - a.n),
  };
}
