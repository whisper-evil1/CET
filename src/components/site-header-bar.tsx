"use client";

import { Fragment } from "react";
import Link from "next/link";
import { SignInCenter } from "./sign-in-center";
import { SiteLangSwitch, useSiteLang } from "./site-lang";
import { HOME_COPY } from "./home/home-copy";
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

type NavKey =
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

type HeaderUser = { name: string | null; email: string | null };

/**
 * 顶部导航的展示层（客户端）：从 SiteHeader 拆出来，好让首页的语言切换
 * 能翻译导航标签与登录按钮。auth / 管理员判断仍留在服务端 SiteHeader 里。
 */
export function SiteHeaderBar({
  active,
  user,
  isAdmin,
}: {
  active?: NavKey;
  user: HeaderUser | null;
  isAdmin: boolean;
}) {
  const { lang } = useSiteLang();
  const t = HOME_COPY[lang].header;

  // 导航顺序 = 使用顺序：先读（闯关）再背（生词本）再写（创作），其余是个人数据。
  // 背单词（词书/词本管理）已并入「生词本」，不再单独一个入口。
  // 「试卷库」是独立页 /papers：点进去只有题库，不夹带首页的 Hero 与学习线。
  //
  // 图标与文字并列显示（≥640px）。640 以下只留图标：10 项带图标 + 中文标签
  // 在 360px 宽下总宽会到 ≈640px，横向滚动太长，用户滑不到「我的」。
  // 图标是自绘 SVG（components/icons.tsx），零请求、颜色跟 currentColor。
  const links: { href: string; label: string; key: NavKey; icon: typeof IconHome }[] = isAdmin
    ? [
        { href: "/admin", label: t.adminNav.home, key: "home", icon: IconChart },
        // 管理员的「我的」是他的账号页，不是学生个人中心
        { href: "/admin/account", label: t.adminNav.profile, key: "profile", icon: IconUser },
      ]
    : [
        { href: "/", label: t.nav.home, key: "home", icon: IconHome },
        { href: "/arcade", label: t.nav.arcade, key: "arcade", icon: IconArcade },
        { href: "/create", label: t.nav.create, key: "create", icon: IconCreate },
        { href: "/vocab", label: t.nav.vocab, key: "vocab", icon: IconVocab },
        { href: "/solve/photo", label: t.nav.solve, key: "solve", icon: IconSearch },
        { href: "/papers", label: t.nav.papers, key: "papers", icon: IconPapers },
        { href: "/mistakes", label: t.nav.mistakes, key: "mistakes", icon: IconMistake },
        { href: "/favorites", label: t.nav.favorites, key: "favorites", icon: IconStar },
        { href: "/leaderboard", label: t.nav.leaderboard, key: "leaderboard", icon: IconRank },
        { href: "/profile", label: t.nav.profile, key: "profile", icon: IconUser },
      ];

  return (
    // <640 段 sticky 实测约 91px（品牌行 + 单行导航），比折两行时省 34px。
    // 若收到遮挡反馈：第一优先取消 <640 的 sticky，不得删导航项或缩小触控目标。
    <header className="sticky top-0 z-30 border-b border-line bg-paper/72 backdrop-blur-md">
      {/* 小屏适配：品牌 + 登录一行，导航独占第二行。
          之前 414px 宽下 nav 被挤到 33px，五个中文标签逐字竖排，手机上像乱码。
          用 flex-wrap + order 控制换行，sm 以上恢复单行原布局。 */}
      <div className="mx-auto flex max-w-[1180px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 sm:py-1 lg:h-14 lg:flex-nowrap lg:gap-4 lg:px-5 lg:py-0 xl:gap-6">
        <Link href="/" className="group order-1 flex shrink-0 items-baseline gap-2 whitespace-nowrap">
          <span className="font-serif text-[20px] tracking-tight text-ink">左文右题</span>
          <span className="site-brand-sub hidden text-[10px] tracking-[0.22em] text-ink-mute uppercase xl:inline">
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
              <span className="max-w-[3em] truncate xl:max-w-[6em]">{user.name ?? user.email}</span>
            </Link>
          ) : (
            <Link
              href="/login"
              className="shrink-0 whitespace-nowrap rounded-full bg-ink px-4 py-1.5 text-[14px] text-paper transition-opacity hover:opacity-85"
            >
              {t.signIn}
            </Link>
          )}
          {/* 首页右上角的语言切换（与登录页同一偏好）；只在首页出现，
              其它页面尚未翻译，不放一个切了没反应的开关。 */}
          {active === "home" && <SiteLangSwitch />}
        </div>

        {/* 小屏：10 个入口保持单行，横向滑动选择，不再折成两行。
           右端做了 18px 渐隐，提示「后面还有」——横向滚动最容易踩的坑是
           入口被滑出视野后用户以为没有（3 年前 320px 下「我的」就这么丢过）。
           当前页用「文字加深 + 2px 朱砂短下划线」标记，比整块反白按钮轻。 */}
        <nav
          tabIndex={0}
          aria-label={t.navAria}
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
                  <Icon size={16} className="nav-icon hidden shrink-0 opacity-80 sm:block" />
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
