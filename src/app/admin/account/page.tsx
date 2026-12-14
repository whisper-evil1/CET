import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { AdminHeader } from "@/components/admin-header";
import { AccountSecurity } from "@/components/account-security";
import { requireAdminPage } from "@/lib/admin";

export const dynamic = "force-dynamic";

export const metadata = { title: "管理员账号 · 左文右题" };

/**
 * 管理员的「我的」。
 *
 * 为什么单独一页而不是复用 /profile：
 *   /profile 是**学生**的界面 —— 五张学习指标卡、题型正确率、连续学习天数、
 *   错题分布…… 管理员一个学生账号都没有，那些区块对他全是 0，
 *   截图里那一整屏「已作答 0 题 / 正确率 0% / 连续学习 0 天」就是这么来的。
 *   它不但没信息量，还会让人以为数据丢了。
 *
 *   管理员真正会在这个页面做的事只有两件：确认自己是谁、改自己的密码。
 *   所以这页只留这两件事，并把 student 侧的一切都去掉。
 *
 * 顺带修掉截图里的另一个观感问题：那一页的标题是「管理员」、头像写「管」，
 * 但版式完全是学生个人页 —— 看起来像「管理后台打不开，掉回了个人中心」。
 * 现在管理员从头像区就知道自己站在后台。
 */
export default async function AdminAccountPage() {
  const admin = await requireAdminPage();

  const user = await prisma.user.findUnique({
    where: { id: admin.userId },
    select: { email: true, phone: true, passwordSet: true, name: true, createdAt: true },
  });

  return (
    <div className="min-h-screen">
      <AdminHeader email={admin.email} />

      <main className="mx-auto max-w-[1080px] px-5 pb-24">
        <section className="flex flex-wrap items-end justify-between gap-y-4 border-b border-line py-8">
          <div className="flex min-w-0 items-center gap-4">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-accent font-serif text-[19px] text-white">
              管
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2.5">
                <h1 className="font-serif text-[24px] text-ink">{user?.name ?? "管理员"}</h1>
                <span className="shrink-0 rounded-full border border-accent/30 bg-accent-soft px-2 py-0.5 text-[10.5px] text-accent">
                  管理员
                </span>
              </div>
              <p className="mt-1 truncate font-mono text-[11.5px] text-ink-mute">{user?.email}</p>
            </div>
          </div>
          <Link
            href="/admin"
            className="rounded-full border border-line px-4 py-1.5 text-[12px] text-ink-soft transition hover:border-ink-mute"
          >
            返回用户数据
          </Link>
        </section>

        {/* 说明条：告诉管理员他为什么看不到学生那套指标 */}
        <section className="mt-6 rounded-[10px] border border-line bg-paper-deep/40 px-4 py-3">
          <p className="text-[12px] leading-relaxed text-ink-soft">
            这是管理员账号，不参与学生学习统计，也不需要每日签到。
            要查看学生的学习情况、活跃度与账号状态，请到{" "}
            <Link href="/admin" className="text-accent underline underline-offset-2">
              用户数据
            </Link>
            。
          </p>
        </section>

        <section className="mt-8">
          <AccountSecurity
            email={user?.email ?? ""}
            phone={user?.phone ?? null}
            passwordSet={user?.passwordSet ?? true}
            syntheticEmail={Boolean(user?.email?.endsWith("@phone.local"))}
          />
        </section>

        <p className="mt-8 border-t border-line pt-4 text-[10.5px] leading-relaxed text-ink-mute">
          管理员身份由服务端环境变量 ADMIN_EMAILS 决定，不在数据库里存角色字段。
          要增减管理员，改那个白名单并重启服务即可 ——
          这样注册、找回密码这些用户侧流程无论如何都拿不到后台权限。
        </p>
      </main>
    </div>
  );
}