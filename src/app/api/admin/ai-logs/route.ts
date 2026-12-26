import { getAdminIdentity } from "@/lib/admin";
import { Errors, ok, withApi } from "@/lib/api-helpers";
import { aiCallStats, recentAiCalls } from "@/lib/ai-audit";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/ai-logs?limit=50&days=7
 * AI 调用审计（管理员）：模型 / 耗时 / token / 结果 / 安全标记。
 * 供排查与回归对照，不暴露给学生端。
 */
export const GET = withApi(async (request: Request) => {
  const admin = await getAdminIdentity();
  if (!admin) return Errors.forbidden();

  const url = new URL(request.url);
  const limitRaw = Number(url.searchParams.get("limit") ?? "50");
  const daysRaw = Number(url.searchParams.get("days") ?? "7");
  const limit = Number.isFinite(limitRaw) ? limitRaw : 50;
  const days = Number.isFinite(daysRaw) ? Math.min(Math.max(daysRaw, 1), 90) : 7;

  const [logs, stats] = await Promise.all([recentAiCalls(limit), aiCallStats(days)]);
  return ok({
    stats,
    logs: logs.map((r) => ({
      id: r.id,
      surface: r.surface,
      provider: r.provider,
      model: r.model,
      mode: r.mode,
      status: r.status,
      durationMs: r.durationMs,
      promptTokens: r.promptTokens,
      completionTokens: r.completionTokens,
      totalTokens: r.totalTokens,
      toolCalls: r.toolCalls,
      safetyFlags: r.safetyFlags,
      errorCode: r.errorCode,
      errorMsg: r.errorMsg,
      createdAt: r.createdAt,
    })),
  });
});
