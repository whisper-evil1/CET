import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getAdminEmails } from "@/lib/admin";
import { SiteHeaderBar } from "./site-header-bar";

/**
 * 全站顶部导航（服务端组件，直接读会话）。
 * 展示层在客户端组件 SiteHeaderBar 里，方便首页按语言切换翻译导航标签。
 */
export async function SiteHeader({
  active,
}: {
  active?:
    | "home"
    | "papers"
    | "arcade"
    | "study"
    | "create"
    | "vocab"
    | "solve"
    | "favorites"
    | "profile"
    | "leaderboard"
    | "mistakes";
}) {
  const session = await auth();
  const user = session?.user;

  /**
   * 管理员账号只保留后台两页：用户数据 + 我的（管理员版）。
   *
   * 学生端十项导航对管理员没有意义（后台与学习台是两套流程），
   * 但**不能**因此把这些页面从站点下线——它们仍是学生与游客的主界面。
   * 所以收缩只发生在管理员这一条分支里，其余人看到的还是完整导航。
   *
   * 2026-12 改：管理员的「我的」不再是 /profile（那是学生页，满屏 0，
   * 会被误读成数据丢失），改指 /admin/account。这里不再放行 "profile" ——
   * 放行就等于允许他停在学生页，而 profile 那边现在会把他送回后台，
   * 两边同时放行会形成来回重定向。管理员在这条分支里一律回 /admin。
   */
  const isAdmin = getAdminEmails().has((user?.email ?? "").trim().toLowerCase());
  if (isAdmin) redirect("/admin");

  return (
    <SiteHeaderBar
      active={active}
      isAdmin={isAdmin}
      user={user ? { name: user.name ?? null, email: user.email ?? null } : null}
    />
  );
}
