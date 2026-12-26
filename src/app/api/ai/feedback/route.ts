import { prisma } from "@/lib/prisma";
import { Errors, ok, withApi } from "@/lib/api-helpers";
import { currentUserId } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { normalizeAiFeedback } from "@/lib/ai-audit";

/**
 * POST /api/ai/feedback —— AI 输出一键反馈（有用 / 有问题）。
 *
 * 举报闭环：用户点「有问题」→ 落 AiFeedback → 管理端 /admin/ai-logs
 * 按 rating 聚合看被举报的回答，据此改提示词或加安全规则。
 * 反馈本身也走限流，防止刷单污染统计。
 *
 * 入参：
 *   surface   反馈来自哪个入口（assistant / chat / grade / word-image …）
 *   rating    "helpful" | "problem"
 *   reason    问题类型（rating=problem 时可选）：wrong / unsafe / irrelevant / other
 *   comment   自由补充，200 字内
 *   callId    关联的 AiCallLog.id（可选，方便回溯到具体那次调用）
 */

export const POST = withApi(async (request: Request) => {
  const meId = await currentUserId();
  if (!meId) return Errors.unauthorized();

  // 每人每 10 分钟最多 20 条反馈（正常用户远够，刷单会被挡住）
  const rl = rateLimit(`ai-feedback:${meId}`, { max: 20, windowMs: 10 * 60_000 });
  if (!rl.allowed) return Errors.tooMany();

  const body = (await request.json().catch(() => null)) as unknown;
  const fb = normalizeAiFeedback(body);
  if (!fb) return Errors.badRequest("rating 必须是 helpful 或 problem");

  const row = await prisma.aiFeedback.create({
    data: {
      userId: meId,
      callId: fb.callId,
      surface: fb.surface,
      rating: fb.rating,
      reason: fb.reason,
      comment: fb.comment,
    },
    select: { id: true, rating: true, surface: true, createdAt: true },
  });

  return ok({ id: row.id, rating: row.rating, surface: row.surface });
});
