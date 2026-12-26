import { getAdminIdentity } from "@/lib/admin";
import { prisma } from "@/lib/prisma";
import { Errors, ok, withApi } from "@/lib/api-helpers";
import { rateLimit } from "@/lib/rate-limit";
import { ClassAgentError, runClassAgent } from "@/lib/class-agent";

export const dynamic = "force-dynamic";

/**
 * POST /api/admin/classes/[id]/analyze —— 运行班级学情 Agent。
 *
 * 一次调用跑完整条工作流（采集 → 聚合 → 信号 → 诊断 → 组装 → 校验 → 落库），
 * 返回报告全文 + 工作流轨迹 + 快照。诊断在服务端完成（不是前端拼的），
 * 页面刷新后可直接读最近一份报告，不依赖浏览器内存。
 *
 * 限流：每个管理员每分钟最多 3 次（模型调用成本高，且按钮天然是低频操作）。
 */

type Ctx = { params: Promise<{ id: string }> };

export const POST = withApi(async (request: Request, context: Ctx) => {
  const admin = await getAdminIdentity();
  if (!admin) return Errors.forbidden();

  const limited = rateLimit(`admin-class-agent:${admin.userId}`, { windowMs: 60_000, max: 3 });
  if (!limited.allowed) {
    return Errors.tooMany(`分析太频繁了，${limited.retryAfterSec} 秒后再试`);
  }

  const { id } = await context.params;

  let rangeDays: number | undefined;
  try {
    const body = (await request.json()) as { rangeDays?: unknown };
    const n = Number(body?.rangeDays);
    if (Number.isFinite(n) && n >= 1 && n <= 365) rangeDays = Math.floor(n);
  } catch {
    /* 没有 body 用默认 30 天 */
  }

  try {
    const result = await runClassAgent(id, rangeDays);
    return ok(result);
  } catch (error) {
    if (error instanceof ClassAgentError) {
      return error.status === 404 ? Errors.notFound("班级") : Errors.badRequest(error.message);
    }
    throw error;
  }
});

/** GET：读取最近一份已保存的报告（页面刷新后回显，不再重跑模型） */
export const GET = withApi(async (_request: Request, context: Ctx) => {
  const admin = await getAdminIdentity();
  if (!admin) return Errors.forbidden();

  const { id } = await context.params;
  const cls = await prisma.classRoom.findUnique({ where: { id }, select: { id: true } });
  if (!cls) return Errors.notFound("班级");

  const row = await prisma.classReport.findFirst({
    where: { classId: id },
    orderBy: { createdAt: "desc" },
    select: { id: true, rangeDays: true, mode: true, model: true, createdAt: true, report: true, trace: true, snapshot: true },
  });
  if (!row) return ok(null);

  let report: unknown = null;
  let trace: unknown = [];
  let snapshot: unknown = null;
  try {
    report = JSON.parse(row.report);
    trace = JSON.parse(row.trace);
    snapshot = JSON.parse(row.snapshot);
  } catch {
    return ok(null);
  }

  return ok({
    reportId: row.id,
    rangeDays: row.rangeDays,
    mode: row.mode,
    model: row.model,
    createdAt: row.createdAt.toISOString(),
    report,
    trace,
    snapshot,
  });
});
