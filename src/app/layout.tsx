import type { Metadata } from "next";
import "./globals.css";
import "./legacy.css";
import { ShareCodeSync } from "@/components/share-code-sync";
import { PixelProgress } from "@/components/pixel-progress";
import { AccentCursor } from "@/components/cursor-dot";
import { PageTransition } from "@/components/page-transition";
import { NavWatchdog } from "@/components/nav-watchdog";
import { LazyPetAssistant } from "@/components/pet/lazy-pet";
import { HomeAmbient } from "@/components/home/home-ambient";
import { POLYFILLS, FLOOR_CHECK } from "@/lib/compat-scripts";
import { ViewTransitions } from "next-view-transitions";

/**
 * 不引 next/font/google：设计上正文用系统衬线 + 中文黑体栈（见 globals.css 的 --font-serif / --font-sans），
 * 好处是零字体请求、构建不依赖外网，首屏不闪字。
 */
export const metadata: Metadata = {
  title: "阅栈 AI · 边读边学",
  description:
    "左边滚动原文，右边答题，两栏互不干扰。点词即查、生词自动进库循环复习，每题都能问 AI、写笔记。",
};

/**
 * 老内核样式探测，必须最早执行（放在 <head> 里、样式表之前）。
 *
 * Tailwind v4 的产物全部包在 @layer 里，不支持 cascade layers 的内核
 * （Chrome < 99，以及百度、迅雷这类内置浏览器）会把整块规则丢弃，
 * 页面只剩少数未分层的基础样式 —— 用户看到的就是「导航是蓝色下划线链接」的裸奔页。
 *
 * CSSLayerBlockRule 是 @layer 的精确特征，比用 color-mix 之类语法做代理更可靠。
 * 写成 ES5 原生脚本、不经打包，避免被降级目标影响；判断失败也绝不阻断页面。
 */
const LEGACY_CSS_PROBE = `(function(){try{if(!("CSSLayerBlockRule" in window)){document.documentElement.setAttribute("data-css-fallback","1");}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    // suppressHydrationWarning：head 里的 LEGACY_CSS_PROBE 探针会在 hydration 前
    // 给 <html> 补 data-css-fallback 属性，React 19 生产模式把根元素属性差异
    // 当成 hydration mismatch 抛 #418，登录态首屏白白多一次客户端重渲染。
    // 只抑制根元素自身的属性差异，子树照常严格校验。
    <ViewTransitions>
      <html lang="zh-CN" suppressHydrationWarning>
      <head>
        {/* 必须排在所有应用脚本之前：老内核缺 Array.prototype.at / Object.hasOwn 等内置方法，
            Next 自己的运行时就会抛 TypeError，页面直接失去交互（见 lib/compat-scripts.ts）。 */}
        <script dangerouslySetInnerHTML={{ __html: POLYFILLS }} />
        <script dangerouslySetInnerHTML={{ __html: LEGACY_CSS_PROBE }} />
        {/* 数字展示字体（KPI/图表）三字重：woff2 各约 20KB，提前预热，
            避免首屏数字先用系统字再跳变。crossOrigin 必填，否则 preload 不生效。 */}
        <link
          rel="preload"
          href="/fonts/Rajdhani-SemiBold.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <link
          rel="preload"
          href="/fonts/Rajdhani-Bold.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
      </head>
      <body className="min-h-full antialiased">
        {/* 语法都解析不了的内核里，任何脚本都跑不起来，这里给一句人话解释 */}
        <script dangerouslySetInnerHTML={{ __html: FLOOR_CHECK }} />
        {/* 同步分享码到 sessionStorage，并在平台拦截时自动跳回分享链接。
            反代环境下 __wb_rsc cookie 丢失会导致所有 API 403，必须兜底。 */}
        <ShareCodeSync />
        {/* 全站唯一进度画面：像素夜读书桌 + 左→右进度条。
            负责整页进场、站内切换板块、冷启动唤醒、登录/退出等待；
            数据由 lib/progress-client 事件总线驱动，挂在 layout 跨页不卸载。 */}
        <PixelProgress />
        {/* 自绘朱砂光标：挂在 layout 而不是首页，全站统一；
            触屏 / 减少动态偏好下组件自己不启用，输入框里交还原生 I-beam。 */}
        <AccentCursor />
        {/* 页面切换过渡：正文淡入（顶部细进度线已移除，等待反馈统一由 PixelProgress 承担）。
            layout 在客户端导航中不重新挂载，所以 state 能跨页保留；
            组件内部按 pathname 变化触发，首次挂载故意不播。 */}
        <PageTransition />
        {/* 站内导航看门狗：点链接即亮进度组件，6 秒还没跳走就整页导航自救，
            不再渲染顶部「正在打开…」胶囊（避免与进度组件重复）。 */}
        <NavWatchdog />
        {/* 糯米：全站常驻的学习伙伴。挂在 layout 而非首页，
            这样跨页导航时对话与位置都不会丢（layout 在客户端导航中不重新挂载）。
            层级 88 压在签到弹窗之下，模态打开时自动被盖住，无需额外联动。
            走 lazy-pet 动态加载：首屏不背 1100+ 行组件，交互就绪后再挂。 */}
        <LazyPetAssistant />
        <noscript>
          <div
            style={{
              background: "#17181a",
              color: "#faf8f3",
              padding: "12px 16px",
              fontSize: 14,
              lineHeight: 1.6,
            }}
          >
            当前禁用了 JavaScript：文章和题目仍可阅读，但答题、查词、AI 解析等交互无法使用。开启后即可正常使用。
          </div>
        </noscript>
        {/* 全站环境背景：四色动态柔光画布 + 跟随鼠标的天蓝光晕（原仅首页，2026-12-26 提到 layout 全站共用，登录页组件内自行排除）。
            固定在视口最底层（z-index:-1，在纸底之上、所有正文与卡片之下），
            首页的 HomePage 不再单独挂载，避免出现两层画布。 */}
        <HomeAmbient />
        {children}
      </body>
      </html>
    </ViewTransitions>
  );
}
