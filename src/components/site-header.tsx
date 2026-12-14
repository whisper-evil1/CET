import { Fragment } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getAdminEmails } from "@/lib/admin";
import { SignInCenter } from "./sign-in-center";
import {
  IconHome,
  IconArcade,
  IconCreate,
  IconVocab,
  IconSearch,
  IconPapers,
  IconMistake,
  IconStar,
  IconRank,
  IconUser,
  IconChart,
} from "./icons";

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

  // 导航顺序 = 使用顺序：先读（闯关）再背（生词本）再写（创作），其余是个人数据。
  // 背单词（词书/词本管理）已并入「生词本」，不再单独一个入口。
  // 「试卷库」是独立页 /papers：点进去只有题库，不夹带首页的 Hero 与学习线。
  //
  // 图标与文字并列显示（≥640px）。640 以下只留图标：10 项带图标 + 中文标签
  // 在 360px 宽下总宽会到 ≈640px，横向滚动太长，用户滑不到「我的」。
  // 图标是自绘 SVG（components/icons.tsx），零请求、颜色跟 currentColor。
  const links: { href: string; label: string; key: NavKey; icon: typeof IconHome }[] = isAdmin
    ? [
        { href: "/admin", label: "用户数据", key: "home", icon: IconChart },
        // 管理员的「我的」是他的账号页，不是学生个人中心
        { href: "/admin/account", label: "我的", key: "profile", icon: IconUser },
      ]
    : [
        { href: "/", label: "首页", key: "home", icon: IconHome },
        { href: "/arcade", label: "闯关", key: "arcade", icon: IconArcade },
        { href: "/create", label: "创作", key: "create", icon: IconCreate },
        { href: "/vocab", label: "生词本", key: "vocab", icon: IconVocab },
        { href: "/solve/photo", label: "搜题", key: "solve", icon: IconSearch },
        { href: "/papers", label: "试卷库", key: "papers", icon: IconPapers },
        { href: "/mistakes", label: "错题", key: "mistakes", icon: IconMistake },
        { href: "/favorites", label: "收藏", key: "favorites", icon: IconStar },
        { href: "/leaderboard", label: "排行", key: "leaderboard", icon: IconRank },
        { href: "/profile", label: "我的", key: "profile", icon: IconUser },
      ];

  // 宽度账（puppeteer 实测，非估算；容器 max-w-1180）：
  //   品牌带副标 172.9 / 不带副标 80；账号区 152；nav 644（10 项，逐项实测
  //   双字 62、三字 74 —— 均为 shrink-0，压不动）；lg 段 gap 24 + nav ml 8 + px 40。
  //   合计（带副标）= 172.9+24+8+644+24+152+40 = 1064.9
  //   → 1100 装得下，1024 缺 40.9px 并溢出 21px（2026-12 实测 1045 vs 1024）。
  //
  // 2026-12 修复：副标「CET Reading」的显隐断点由 lg 提到 xl。
  //   1024 时省 92.9px（→ 972，余量 52），nav 一项不减、字号不缩，
  //   只让装饰性副标在窄桌面段不占位 —— 比裁图标或缩导航的视觉代价都低。
  //   不要改回去，也不要改以下沉换空间：nav 每项是 shrink-0，压它就是截字。
  // 加第 11 项前先量，别估 —— 这段没有滚动兜底。

  return (
    // <640 段 sticky 实测约 91px（品牌行 + 单行导航），比折两行时省 34px。
    // 若收到遮挡反馈：第一优先取消 <640 的 sticky，不得删导航项或缩小触控目标。
    <header className="sticky top-0 z-30 border-b border-line bg-paper/72 backdrop-blur-md">
      {/* 小屏适配：品牌 + 登录一行，导航独占第二行。
          之前 414px 宽下 nav 被挤到 33px，五个中文标签逐字竖排，手机上像乱码。
          用 flex-wrap + order 控制换行，sm 以上恢复单行原布局。 */}
      <div className="mx-auto flex max-w-[1180px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 sm:py-1 lg:h-14 lg:flex-nowrap lg:gap-6 lg:px-5 lg:py-0">
        <Link href="/" className="group order-1 flex shrink-0 items-baseline gap-2 whitespace-nowrap">
          <span className="font-serif text-[20px] tracking-tight text-ink">左文右题</span>
          <span className="hidden text-[10px] tracking-[0.22em] text-ink-mute uppercase xl:inline">
            CET Reading
          </span>
        </Link>

        <div className="order-2 ml-auto flex shrink-0 items-center gap-3 lg:order-3">
          {/* 管理员不渲染签到入口。签到是学生侧「每天来一次」的黏性设计，
              管理员进来是看数据、管账号，给他一个天天要点的签到按钮没有意义，
              而且他的签到会混进 SignIn 表，让「学生签到率」自己虚高。
              接口层也有同样一条拦截（api/signin），这里只是不给出入口，
              两层都要有：光藏按钮挡不住直接打接口。 */}
          {user && !isAdmin && <SignInCenter />}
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
            const Icon = link.icon;
            return (
              <Fragment key={link.href}>
                <Link
                  href={link.href}
                  aria-current={isActive ? "page" : undefined}
                  className={`nav-glass flex shrink-0 items-center gap-1.5 whitespace-nowrap px-2 py-2.5 text-[12px] sm:py-1.5 lg:px-2 lg:py-2 ${
                    isActive ? "nav-glass--active text-ink" : "text-ink-soft hover:text-ink"
                  }`}
                >
                  {/* 图标 ≥640px 才出现。实测宽度账：
                       小屏（360px 视口，nav 可用 ≈328）纯文字 8×36+2×48 = 384，本来就要滑 1.2 屏；
                       加 16px 图标 + 6px 间距会变成 604，要滑近 2 屏 —— 手机上图标不值得这个代价。
                       ≥640px 时 nav 有横向滚动兜底；≥1024px 是 1180 定宽容器：
                       右侧账号 ≈136 + 品牌 ≈178 + gap/padding ≈146 → nav 预算 ≈770，
                       带图标 8×66+2×78 = 684，余量 86px，安全。
                     图标不包 span：nav-glass > .nav-label 的缩放只作用于文字，
                     悬停时文字微涨、图标不动，反而更有层次。 */}
                  <Icon size={16} className="hidden shrink-0 opacity-80 sm:block" />
                  <span className="nav-label relative inline-block">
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
