import { Link } from "next-view-transitions";
import { BarChart3, GraduationCap, LayoutDashboard, ShieldCheck, SlidersHorizontal, Users } from "lucide-react";
import { AnalyticsLogoutButton } from "./admin-analytics-ai-panel";
import { AdminThemeToggle } from "./admin-theme-toggle";

/**
 * 管理后台统一顶栏（暗色 HUD，服务端组件）。
 *
 * 为什么抽出来：原来只有 /admin/analytics 一页用了暗色 `.an-top`，
 * 其余管理员页（/admin、/admin/classes、/admin/account…）还是浅色 AdminHeader，
 * 顶栏高度、宽度、图标风格全不一样，看起来像几个页面拼接起来的。
 * 现在所有管理员页共用这一个组件 —— 同样的 4 项导航、同样的 lucide 图标、
 * 同样的 HUD chip 样式与「管理后台 · 当前分区」标识。
 *
 * 样式类（.an-top / .an-chip / .an-nav / .an-navic）来自 ANALYTICS_CSS，
 * 页面根元素必须是 .hud-root（或 .analytics-root）才能拿到暗色令牌。
 */

export type AdminSection = "users" | "analytics" | "classes" | "ailogs" | "account";

const ICON_STROKE = 1.7;

const NAV: {
  key: AdminSection;
  href: string;
  label: string;
  icon: React.ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;
}[] = [
  { key: "users", href: "/admin", label: "用户数据", icon: Users },
  { key: "analytics", href: "/admin/analytics", label: "数据分析", icon: BarChart3 },
  { key: "classes", href: "/admin/classes", label: "班级学情", icon: GraduationCap },
  { key: "ailogs", href: "/admin/ai-logs", label: "AI 审计", icon: ShieldCheck },
  { key: "account", href: "/admin/account", label: "我的", icon: SlidersHorizontal },
];

export function AdminHudHeader({ active }: { active: AdminSection }) {
  const current = NAV.find((n) => n.key === active) ?? NAV[0];
  return (
    <header className="an-top">
      <Link href="/admin" className="an-brand">
        <svg className="an-mark" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <rect x="5" y="7" width="22" height="7" rx="1.8" />
          <rect x="5" y="18" width="14" height="7" rx="1.8" />
          <circle cx="24" cy="21.5" r="2.6" fill="currentColor" fillOpacity=".55" stroke="none" />
        </svg>
        <b>阅栈 AI</b>
        <i>ReadStack AI</i>
      </Link>
      <span className="an-chip on">
        <LayoutDashboard size={13} strokeWidth={ICON_STROKE} aria-hidden="true" />
        管理后台 · {current.label}
      </span>
      <span className="an-sp" />
      <nav aria-label="后台导航" className="an-nav">
        {NAV.map((n) => {
          const Icon = n.icon;
          const isActive = n.key === active;
          return (
            <Link
              key={n.key}
              href={n.href}
              className={`an-chip${isActive ? " on" : ""}`}
              aria-current={isActive ? "page" : undefined}
              title={isActive ? "当前页" : `前往${n.label}`}
            >
              <Icon size={13} strokeWidth={ICON_STROKE} className="an-navic" />
              {n.label}
            </Link>
          );
        })}
        <AdminThemeToggle />
        <AnalyticsLogoutButton />
      </nav>
    </header>
  );
}
