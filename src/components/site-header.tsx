import { Fragment } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getAdminEmails } from "@/lib/admin";
import { SignInCenter } from "./sign-in-center";

/**
 * 全站顶部导航（服务端组件，直接读会话）。
 * 刻意做得很轻：一根细线 + 字距很松的小字母，不抢正文的注意力。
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

  type NavKey = NonNullable<Parameters<typeof SiteHeader>[0]["active"]>;

  /**
   * 管理员账号只保留两页：用户数据 + 我的。
   *
   * 学生端十项导航对管理员没有意义（后台与学习台是两套流程），
   * 但**不能**因此把这些页面从站点下线——它们仍是学生与游客的主界面。
   * 所以收缩只发生在管理员这一条分支里，其余人看到的还是完整导航。
   *
   * 管理员手输学生页地址时在这里打回看板：/admin 与 /profile 用的是
   * AdminHeader / 本组件，只有学生页会走到下面那个 redirect。
   */
  const isAdmin = getAdminEmails().has((user?.email ?? "").trim().toLowerCase());
  if (isAdmin && active !== "profile") redirect("/admin");

  // 导航顺序 = 使用顺序：先读（闯关）再背（生词本）再写（创作），其余是个人数据。
  // 背单词（词书/词本管理）已并入「生词本」，不再单独一个入口。
  // 「试卷库」是独立页 /papers：点进去只有题库，不夹带首页的 Hero 与学习线。
  const links: { href: string; label: string; key: NavKey }[] = isAdmin
    ? [
        { href: "/admin", label: "用户数据", key: "home" },
        { href: "/profile", label: "我的", key: "profile" },
      ]
    : [
        { href: "/", label: "首页", key: "home" },
        { href: "/arcade", label: "闯关", key: "arcade" },
        { href: "/create", label: "创作", key: "create" },
        { href: "/vocab", label: "生词本", key: "vocab" },
        { href: "/solve/photo", label: "搜题", key: "solve" },
        { href: "/papers", label: "试卷库", key: "papers" },
        { href: "/mistakes", label: "错题", key: "mistakes" },
        { href: "/favorites", label: "收藏", key: "favorites" },
        { href: "/leaderboard", label: "排行", key: "leaderboard" },
        { href: "/profile", label: "我的", key: "profile" },
      ];

  // 加第 11 项前必须重算断点：≥1024 单行内容 ≈880px / 可用 984px，
  // 余量 ≈104px ≈ 2 项（按已登录态算，头像+用户名比「登录/注册」宽）。
  // nav 已移除 overflow-x-auto，没有横向滚动兜底。

  return (
    // <640 段 sticky 实测约 91px（品牌行 + 单行导航），比折两行时省 34px。
    // 若收到遮挡反馈：第一优先取消 <640 的 sticky，不得删导航项或缩小触控目标。
    <header className="sticky top-0 z-30 border-b border-line bg-paper/85 backdrop-blur-sm">
      {/* 小屏适配：品牌 + 登录一行，导航独占第二行。
          之前 414px 宽下 nav 被挤到 33px，五个中文标签逐字竖排，手机上像乱码。
          用 flex-wrap + order 控制换行，sm 以上恢复单行原布局。 */}
      <div className="mx-auto flex max-w-[1180px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 sm:py-1 lg:h-14 lg:flex-nowrap lg:gap-6 lg:px-5 lg:py-0">
        <Link href="/" className="group order-1 flex shrink-0 items-baseline gap-2 whitespace-nowrap">
          <span className="font-serif text-[20px] tracking-tight text-ink">左文右题</span>
          <span className="hidden text-[10px] tracking-[0.22em] text-ink-mute uppercase lg:inline">
            CET Reading
          </span>
        </Link>

        <div className="order-2 ml-auto flex shrink-0 items-center gap-3 lg:order-3">
          {user && <SignInCenter />}
          {user ? (
            <Link
              href="/profile"
              className="flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full border border-line px-3 py-1 text-[14px] text-ink-soft transition-colors hover:border-ink-mute hover:text-ink"
            >
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-accent text-[10px] text-white">
                {(user.name ?? user.email ?? "?").slice(0, 1).toUpperCase()}
              </span>
              <span className="max-w-[6em] truncate">{user.name ?? user.email}</span>
            </Link>
          ) : (
            <Link
              href="/login"
              className="shrink-0 whitespace-nowrap rounded-full bg-ink px-4 py-1.5 text-[14px] text-paper transition-opacity hover:opacity-85"
            >
              登录 / 注册
            </Link>
          )}
        </div>

        {/* 小屏：10 个入口保持单行，横向滑动选择，不再折成两行。
           右端做了 18px 渐隐，提示「后面还有」——横向滚动最容易踩的坑是
           入口被滑出视野后用户以为没有（3 年前 320px 下「我的」就这么丢过）。
           当前页用「文字加深 + 2px 朱砂短下划线」标记，比整块反白按钮轻。 */}
        <nav
          tabIndex={0}
          aria-label="主导航"
          className="order-3 flex w-full items-center gap-0 overflow-x-auto overscroll-x-contain [-ms-overflow-style:none] [mask-image:linear-gradient(to_right,black_0,black_calc(100%-26px),transparent_100%)] [scrollbar-width:none] lg:order-2 lg:ml-2 lg:w-auto lg:shrink lg:flex-nowrap lg:overflow-visible lg:[mask-image:none] [&::-webkit-scrollbar]:hidden"
        >
          {links.map((link) => {
            const isActive = active === link.key;
            return (
              <Fragment key={link.href}>
                <Link
                  href={link.href}
                  aria-current={isActive ? "page" : undefined}
                  className={`shrink-0 whitespace-nowrap rounded px-1.5 py-2.5 text-[12px] transition-colors sm:py-1.5 lg:px-2.5 lg:py-2 lg:text-[12px] ${
                    isActive
                      ? "text-ink hover:bg-transparent"
                      : "text-ink-soft hover:bg-paper-deep hover:text-ink"
                  }`}
                >
                  <span className="relative inline-block">
                    {link.label}
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute -bottom-[3px] left-0 h-[2px] w-full rounded-[2px] bg-accent"
                      />
                    )}
                  </span>
                </Link>
              </Fragment>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
