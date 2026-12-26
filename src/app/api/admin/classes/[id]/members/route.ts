import { z } from "zod";
import { getAdminIdentity, getAdminEmails } from "@/lib/admin";
import { prisma } from "@/lib/prisma";
import { Errors, ok, parseBody, withApi } from "@/lib/api-helpers";

export const dynamic = "force-dynamic";

/**
 * 班级成员管理：加人 / 移人（管理员）。
 *
 * 边界：
 *   - 只能加「已注册的学生」：按邮箱精确匹配；管理员账号不进班级（不参与学习统计）。
 *   - 同一学生只能在一个班（schema 上 userId 唯一），已在别的班时给出明确提示，
 *     不让「悄悄把人从别的班拽过来」这种事发生。
 *   - 返回值只给必要的身份信息（id / email / name），不吐密码摘要。
 */

const addSchema = z.object({
  /** 邮箱（精确匹配）或 userId，二选一 */
  email: z.string().trim().toLowerCase().optional(),
  userId: z.string().trim().optional(),
});

const removeSchema = z.object({
  userId: z.string().trim().min(1, "请指定学生"),
});

type Ctx = { params: Promise<{ id: string }> };

export const POST = withApi(async (request: Request, context: Ctx) => {
  const admin = await getAdminIdentity();
  if (!admin) return Errors.forbidden();

  const { id } = await context.params;
  const cls = await prisma.classRoom.findUnique({ where: { id }, select: { id: true, name: true } });
  if (!cls) return Errors.notFound("班级");

  const body = await parseBody(request, addSchema);
  if (!body.email && !body.userId) return Errors.badRequest("请填写要添加的学生邮箱");

  const user = body.userId
    ? await prisma.user.findUnique({
        where: { id: body.userId },
        select: { id: true, email: true, name: true },
      })
    : await prisma.user.findUnique({
        where: { email: body.email! },
        select: { id: true, email: true, name: true },
      });
  if (!user) return Errors.notFound("该邮箱对应的学生");

  // 管理员账号不进班级：管理员不参与学习统计
  if (getAdminEmails().has(user.email.toLowerCase())) {
    return Errors.badRequest("管理员账号不参与班级学习统计，不能加入班级");
  }

  const existing = await prisma.classMember.findUnique({
    where: { userId: user.id },
    select: { classId: true, classRoom: { select: { name: true } } },
  });
  if (existing) {
    if (existing.classId === id) {
      return Errors.badRequest(`${user.email} 已经在这个班级里了`);
    }
    return Errors.badRequest(
      `${user.email} 已在「${existing.classRoom.name}」中，同一个学生只能加入一个班级；请先把他从原班级移除`,
    );
  }

  const member = await prisma.classMember.create({
    data: { classId: id, userId: user.id },
    select: { id: true, userId: true, joinedAt: true },
  });

  return ok({
    memberId: member.id,
    userId: user.id,
    email: user.email,
    name: user.name,
    joinedAt: member.joinedAt.toISOString(),
  });
});

export const DELETE = withApi(async (request: Request, context: Ctx) => {
  const admin = await getAdminIdentity();
  if (!admin) return Errors.forbidden();

  const { id } = await context.params;
  const body = await parseBody(request, removeSchema);

  const removed = await prisma.classMember.deleteMany({
    where: { classId: id, userId: body.userId },
  });
  if (removed.count === 0) return Errors.notFound("该成员");

  return ok({ userId: body.userId, removed: true });
});
