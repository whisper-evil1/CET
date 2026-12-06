import { redirect } from "next/navigation";
import { auth } from "./auth";

/**
 * 管理员判定（唯一入口）。
 *
 * 为什么不在 User 表加 role 字段：
 *   这个站的账号来自三条路（本地密码注册、云验证码登录、手机号找回），
 *   任何一条路都要维护 role，漏一处就出现「注册完自己是管理员」或「管理员进不去」。
 *   管理员本质是运维身份，不是产品角色，放环境变量白名单最不容易出错：
 *   改 .env 即生效，不用迁移数据库，也不会被用户侧的注册/找回流程碰到。
 *
 * 白名单只存在服务端。前端拿不到这份名单，也就不存在「拼个邮箱骗过前端」的路径。
 */
export function getAdminEmails(): Set<string> {
  const raw = process.env.ADMIN_EMAILS ?? "";
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
}

export type AdminIdentity = { userId: string; email: string };

/**
 * 取当前管理员身份；不是管理员返回 null（不区分「没登录」与「登录了但没权限」，
 * 避免把白名单长度暴露给探测者）。
 */
export async function getAdminIdentity(): Promise<AdminIdentity | null> {
  const session = await auth();
  const email = session?.user?.email?.trim().toLowerCase();
  const userId = session?.user?.id;
  if (!email || !userId) return null;
  if (!getAdminEmails().has(email)) return null;
  return { userId, email };
}

/**
 * 页面用：非管理员打回。
 *
 * 注意（2026-12-06 改）：`/admin` 现在是站点首页，不能再 redirect("/")——
 * 首页就是 /admin，会形成 302 死循环。所以分两种：
 *   未登录 → /login（带 next，登录后回到看板）
 *   登录了但不是管理员 → /profile（他自己的页面，不暴露后台内容）
 */
export async function requireAdminPage(): Promise<AdminIdentity> {
  const admin = await getAdminIdentity();
  if (admin) return admin;

  const session = await auth();
  redirect(session?.user ? "/profile" : "/login?next=%2Fadmin");
}

/** 列表页每页条数，导出与分页共用，避免两处口径不一致 */
export const ADMIN_PAGE_SIZE = 20;

/** 正确率：分母为 0 时返回 null，让界面显示「—」而不是误导性的 0% */
export function accuracyOf(correct: number, total: number): number | null {
  if (!total) return null;
  return Math.round((correct / total) * 100);
}
