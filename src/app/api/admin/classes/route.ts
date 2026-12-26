import { z } from "zod";
import { getAdminIdentity } from "@/lib/admin";
import { prisma } from "@/lib/prisma";
import { Errors, ok, parseBody, withApi } from "@/lib/api-helpers";
import { rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * 班级列表与新建（管理员）。
 *
 * 一个管理员可建多个班；同一管理员下班级名不能重复（schema 上的
 * @@unique([createdBy, name]) 兜底，这里先查一次给友好提示）。
 */

const createSchema = z.object({
  name: z.string().trim().min(1, "请填写班级名称").max(40, "班级名称不超过 40 字"),
  grade: z.string().trim().max(30, "年级不超过 30 字").optional().nullable(),
  note: z.string().trim().max(200, "备注不超过 200 字").optional().nullable(),
});

/** GET：当前管理员能看到的班级列表（带人数与最近一次报告时间） */
export const GET = withApi(async () => {
  const admin = await getAdminIdentity();
  if (!admin) return Errors.forbidden();

  const classes = await prisma.classRoom.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      grade: true,
      note: true,
      createdBy: true,
      createdAt: true,
      _count: { select: { members: true, reports: true } },
      reports: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { createdAt: true, mode: true },
      },
    },
  });

  return ok(
    classes.map((c) => ({
      id: c.id,
      name: c.name,
      grade: c.grade,
      note: c.note,
      mine: c.createdBy === admin.userId,
      memberCount: c._count.members,
      reportCount: c._count.reports,
      latestReportAt: c.reports[0]?.createdAt.toISOString() ?? null,
      latestMode: c.reports[0]?.mode ?? null,
      createdAt: c.createdAt.toISOString(),
    })),
  );
});

/** POST：新建班级 */
export const POST = withApi(async (request: Request) => {
  const admin = await getAdminIdentity();
  if (!admin) return Errors.forbidden();

  if (!rateLimit(`admin-class:${admin.userId}`, { windowMs: 60_000, max: 10 }).allowed) {
    return Errors.tooMany("操作太频繁了，请稍后再试");
  }

  const body = await parseBody(request, createSchema);

  const dup = await prisma.classRoom.findFirst({
    where: { createdBy: admin.userId, name: body.name },
    select: { id: true },
  });
  if (dup) return Errors.badRequest(`你已经有一个名为「${body.name}」的班级了`);

  const created = await prisma.classRoom.create({
    data: {
      name: body.name,
      grade: body.grade || null,
      note: body.note || null,
      createdBy: admin.userId,
    },
    select: { id: true, name: true, grade: true, note: true, createdAt: true },
  });

  return ok({ ...created, createdAt: created.createdAt.toISOString() });
});
