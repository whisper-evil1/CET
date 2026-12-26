import { getAdminIdentity } from "@/lib/admin";
import { Errors, ok, withApi } from "@/lib/api-helpers";
import { rateLimit } from "@/lib/rate-limit";
import { PlatformAgentError, runPlatformAgent, type PlatformAgentStep } from "@/lib/platform-agent";

export const dynamic = "force-dynamic";

/**
 * 平台数据分析 API（管理员）。
 *
 * GET  —— 读取最近一份已保存的报告（页面刷新后回显，不再重跑模型）
 * POST —— 运行平台数据分析 Agent（采集 → 聚合 → 信号 → 诊断 → 决策 → 组装 → 校验 → 落库）
 *         ?stream=1 时改为 SSE：每完成一步就推一条 { type:"step", step }，让页面能实时看到
 *         Agent 走到哪一步（而不是一个转圈等 30~60 秒）；最终推 { type:"done", data } 或 { type:"error" }。
 *
 * 限流：每个管理员每分钟最多 3 次（模型调用成本高，且按钮天然是低频操作）。
 */

export const GET = withApi(async () => {
  const admin = await getAdminIdentity();
  if (!admin) return Errors.forbidden();

  const { loadLatestPlatformReport } = await import("@/lib/platform-agent");
  return ok(await loadLatestPlatformReport());
});

export const POST = withApi(async (request: Request) => {
  const admin = await getAdminIdentity();
  if (!admin) return Errors.forbidden();

  const limited = rateLimit(`admin-analytics-agent:${admin.userId}`, { windowMs: 60_000, max: 3 });
  if (!limited.allowed) {
    return Errors.tooMany(`分析太频繁了，${limited.retryAfterSec} 秒后再试`);
  }

  let rangeDays: number | undefined;
  try {
    const body = (await request.json()) as { rangeDays?: unknown };
    const n = Number(body?.rangeDays);
    if (Number.isFinite(n) && n >= 1 && n <= 365) rangeDays = Math.floor(n);
  } catch {
    /* 没有 body 用默认 30 天 */
  }

  const wantsStream = new URL(request.url).searchParams.get("stream") === "1";

  if (wantsStream) {
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (payload: unknown) => {
          try {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
          } catch {
            /* 客户端已断开：后续写入静默失败即可 */
          }
        };
        try {
          const result = await runPlatformAgent(rangeDays, (step: PlatformAgentStep) => {
            send({ type: "step", step });
          });
          // snapshot 体积大且页面用不到，不随 SSE 下发（与 GET 的报告结构保持一致）
          const { snapshot: _snapshot, ...rest } = result;
          void _snapshot;
          send({ type: "done", data: rest });
        } catch (error) {
          send({
            type: "error",
            message: error instanceof PlatformAgentError ? error.message : "分析失败，请稍后重试",
          });
        } finally {
          controller.close();
        }
      },
    });
    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  }

  try {
    const result = await runPlatformAgent(rangeDays);
    return ok(result);
  } catch (error) {
    if (error instanceof PlatformAgentError) {
      return Errors.badRequest(error.message);
    }
    throw error;
  }
});
