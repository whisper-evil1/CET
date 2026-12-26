import { Link } from "next-view-transitions";
import { LogoutButton } from "./logout-button";

/**
 * 管理后台专用头部（服务端组件）。
 *
 * 为什么不复用 SiteHeader：`/admin` 是后台，不是学生端。
 * 挂上「闯关 / 创作 / 生词本 / 搜题 / 试卷库 / 错题 / 收藏 / 排行」会把
 * 管理页伪装成学生页，评审点进来第一眼分不清自己站在哪一侧。
 * 这里只保留三件事：这是谁的后台、怎么回站点、怎么退出。
 *
 * 导航项：用户数据（个体）/ 班级学情（群体）/ 我的（账号）——
 * 三块互不替代：个人数据回答「这个学生怎样」，班级回答「这个班怎样」。
 */
export function AdminHeader({
  email,
  active,
}: {
  email?: string | null;
  /** 当前所在分区；由各页面显式传入 */
  active?: "users" | "analytics" | "classes" | "account";
}) {
  const nav: { key: "users" | "analytics" | "classes" | "account"; href: string; label: string }[] = [
    { key: "users", href: "/admin", label: "用户数据" },
    { key: "analytics", href: "/admin/analytics", label: "数据分析" },
    { key: "classes", href: "/admin/classes", label: "班级学情" },
    { key: "account", href: "/admin/account", label: "我的" },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-paper/85 backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-[1180px] items-center gap-3 px-5">
        <Link href="/admin" className="flex shrink-0 items-baseline gap-2 whitespace-nowrap">
          <span className="font-serif text-[19px] tracking-tight text-ink">阅栈 AI</span>
          <span className="hidden text-[10px] tracking-[0.22em] text-ink-mute uppercase sm:inline">
            ReadStack AI
          </span>
        </Link>

        <span className="rounded-full border border-line px-2.5 py-0.5 text-[11px] tracking-[0.08em] text-ink-soft">
          管理后台
        </span>

        {email && (
          <span className="hidden truncate font-mono text-[11.5px] text-ink-mute sm:inline">
            {email}
          </span>
        )}

        <div className="ml-auto flex shrink-0 items-center gap-4">
          <nav aria-label="后台导航" className="flex items-center gap-4">
            {nav.map((n) => (
              <Link
                key={n.key}
                href={n.href}
                aria-current={active === n.key ? "page" : undefined}
                className={`relative whitespace-nowrap text-[12.5px] ${
                  active === n.key ? "text-ink" : "text-ink-soft transition-colors hover:text-ink"
                }`}
              >
                {n.label}
                {active === n.key && (
                  <span
                    aria-hidden="true"
                    className="absolute -bottom-[3px] left-0 h-[2px] w-full rounded-[2px] bg-accent"
                  />
                )}
              </Link>
            ))}
          </nav>
          <LogoutButton />
        </div>
      </div>
    </header>
  );
}
