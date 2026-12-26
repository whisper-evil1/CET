import type { Metadata } from "next";
import "./globals.css";
import "./legacy.css";
// 骨架屏库的样式：库本体不带 CSS 注入，必须显式引入。
// 放在 layout 而不是各 loading.tsx —— 只此一份，且在首屏样式表里就有了，
// 导航时不必等一个新的 css 请求回来骨架才成形（否则会先看到无色块再上底色）。
//
// 必须排在 globals.css 之后：Next 按 import 顺序切 CSS chunk，
// 放最前面会被拆成独立的首个 <link>（约 1KB），
// 使「首个样式表即主样式表」这个常见假设失效（scripts/e2e-pages.mjs 就是据此判定的）。
import "react-loading-skeleton/dist/skeleton.css";
import { ShareCodeSync } from "@/components/share-code-sync";
import { BootSplash } from "@/components/boot-splash";
import { WakeCover } from "@/components/wake-cover";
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
      </head>
      <body className="min-h-full antialiased">
        {/* 语法都解析不了的内核里，任何脚本都跑不起来，这里给一句人话解释 */}
        <script dangerouslySetInnerHTML={{ __html: FLOOR_CHECK }} />
        {/* 同步分享码到 sessionStorage，并在平台拦截时自动跳回分享链接。
            反代环境下 __wb_rsc cookie 丢失会导致所有 API 403，必须兜底。 */}
        <ShareCodeSync />
        {/* 进入界面：1 秒的像素夜读书桌，纯装饰、不阻塞。
            layout 在客户端导航中不重新挂载，所以只播一次；刷新才重播。 */}
        <BootSplash />
        {/* 自绘朱砂光标：挂在 layout 而不是首页，全站统一；
            触屏 / 减少动态偏好下组件自己不启用，输入框里交还原生 I-beam。 */}
        <AccentCursor />
        {/* 页面切换过渡：顶部朱砂进度线 + 正文淡入。
            layout 在客户端导航中不重新挂载，所以 state 能跨页保留；
            组件内部按 pathname 变化触发，首次挂载故意不播。 */}
        <PageTransition />
        {/* 站内导航看门狗：长闲置后服务休眠时，点击链接马上给反馈，
            6 秒还没跳走就整页导航自救，避免「点了没反应」。 */}
        <NavWatchdog />
        {/* 冷启动唤醒遮罩：页面已打开时容器被回收，点导航/查词撞上冷启动，
            用像素书桌遮住骨架屏，等服务就绪再淡出（由 wake-client 事件触发）。 */}
        <WakeCover />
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
