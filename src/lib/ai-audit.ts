import { prisma } from "@/lib/prisma";
import { flagsToJson, estimateTokens, type SafetyFlag } from "@/lib/ai-safety";

/**
 * AI 调用审计：每次模型调用（含降级）落一条 AiCallLog。
 *
 * 字段口径：
 *   surface     调用入口（chat / assistant / grade / eval …）
 *   mode        live=真实模型  mock=模拟流  local=本地规则  fallback=降级
 *   status      ok | error | blocked（输入被拦） | moderated（输出被审）
 *   tokens      优先取上游 usage；缺失时用 estimateTokens(chars) 估算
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

export async function logAiCall(input: AiCallAuditInput): Promise<void> {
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
