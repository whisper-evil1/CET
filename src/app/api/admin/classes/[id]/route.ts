import { z } from "zod";
import { getAdminIdentity } from "@/lib/admin";
import { prisma } from "@/lib/prisma";
import { Errors, ok, parseBody, withApi } from "@/lib/api-helpers";

export const dynamic = "force-dynamic";

/**
 * 单个班级的改名与删除（管理员）。
 *
 * 删除班级会级联删掉成员关系与历史报告（schema 上 onDelete: Cascade）——
 * 这是预期行为：班级本身没了，挂在它下面的报告就没有归属。
 * 学生的作答、生词这些个人数据不受影响（成员表只存 userId 外键，不复制用户数据）。
 */

const patchSchema = z.object({
  name: z.string().trim().min(1, "请填写班级名称").max(40, "班级名称不超过 40 字").optional(),
  grade: z.string().trim().max(30, "年级不超过 30 字").optional().nullable(),
  note: z.string().trim().max(200, "备注不超过 200 字").optional().nullable(),
});

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = withApi(async (request: Request, context: Ctx) => {
  const admin = await getAdminIdentity();
  if (!admin) return Errors.forbidden();

  const { id } = await context.params;
  const cls = await prisma.classRoom.findUnique({ where: { id }, select: { id: true, createdBy: true } });
  if (!cls) return Errors.notFound("班级");

  const body = await parseBody(request, patchSchema);

  if (body.name) {
    const dup = await prisma.classRoom.findFirst({
      where: { createdBy: cls.createdBy, name: body.name, NOT: { id } },
      select: { id: true },
    });
    if (dup) return Errors.badRequest(`已有一个名为「${body.name}」的班级`);
  }

  const updated = await prisma.classRoom.update({
    where: { id },
    data: {
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.grade !== undefined ? { grade: body.grade || null } : {}),
      ...(body.note !== undefined ? { note: body.note || null } : {}),
    },
    select: { id: true, name: true, grade: true, note: true },
  });

  return ok(updated);
});

export const DELETE = withApi(async (_request: Request, context: Ctx) => {
  const admin = await getAdminIdentity();
  if (!admin) return Errors.forbidden();

  const { id } = await context.params;
  const cls = await prisma.classRoom.findUnique({ where: { id }, select: { id: true } });
  if (!cls) return Errors.notFound("班级");

  await prisma.classRoom.delete({ where: { id } });
  return ok({ id, deleted: true });
});
