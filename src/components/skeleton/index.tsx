import Skeleton, { SkeletonTheme } from "react-loading-skeleton";

/**
 * 导航骨架的公共件（服务端组件，可被各路由的 loading.tsx 直接用）。
 *
 * 为什么引 react-loading-skeleton 而不是自己写 shimmer：
 *   它本体 <5kB、零运行时依赖、自带 prefers-reduced-motion 降级，
 *   而真正费工的地方从来不是那条扫光，是骨架得跟真实版式对齐 —— 那部分无论如何要手写。
 *
 * 配色为什么不沿用库默认的 #ebebeb：
 *   本站底色是暖纸 #faf8f3，中性灰块压上去偏冷、像未加载的占位图。
 *   这里用 --color-line (#e3ddd0) 提亮一档作底色、--color-paper-deep 作扫光，
 *   骨架才像"纸还没印上字"，而不是"图挂了"。
 *
 * 为什么要延迟 150ms 才淡入（见 globals.css 的 .cet-skel）：
 *   实测站内导航 87ms ~ 474ms 跨度很大。立刻显示骨架，快页面会闪一下白块再消失，
 *   反而制造了一次视觉抖动。等 150ms 还没有内容才浮出来，快导航就是纯粹的瞬时完成。
 */

/**
 * 与 globals.css 的色调同源，但比 --color-line 深两档。
 *
 * 第一版直接用 --color-line 提亮的值 (#e8e2d5)，截图发现几乎看不出结构 ——
 * 因为骨架多半画在 .glass-card 里面，而那层玻璃本身就是半透明白 +
 * 多层白色径向渐变，浅米色压上去对比只剩约 1.1:1，整块糊成一片。
 * 现在的 #d9d0bb 对纸底 #faf8f3 约 1.35:1、对卡内白底约 1.5:1，
 * 结构能看清，又不至于抢过正文的视觉重量。
 */
const BASE = "#d9d0bb";
const HIGHLIGHT = "#f2eee3";

export function SkelShell({ children }: { children: React.ReactNode }) {
  return (
    <SkeletonTheme baseColor={BASE} highlightColor={HIGHLIGHT}>
      {/*
        aria-busy + 一句真话：屏幕阅读器不该念一堆空 div。
        role="status" 让它被当成"进行中"播报，而不是当成正文。
      */}
      <div className="cet-skel min-h-screen" role="status" aria-busy="true" aria-live="polite">
        <span className="sr-only">正在加载页面内容</span>
        {/*
          顶栏不走延迟淡入，立即显示。
          实测：loading.tsx 一挂上，真实顶栏文字在 ~20ms 就消失了；
          若骨架顶栏也等 150ms 才可见，中间会有 130ms 顶栏完全空着 ——
          比不做骨架更难受。顶栏是常驻壳，必须始终有东西在那儿。
        */}
        <SkelHeader />
        {/* 内容区才延迟淡入：快导航（87ms）时它不出现，也就不会闪 */}
        <div className="cet-skel__body">{children}</div>
      </div>
    </SkeletonTheme>
  );
}

/**
 * 顶栏骨架。
 *
 * 这是本项目特有的坑：SiteHeader 是各 page.tsx 自己渲染的（不是放在 layout 里），
 * 所以 loading.tsx 一挂上，整段 page 子树连同顶栏一起被替换。
 * 骨架若不补一个同高的顶栏，导航瞬间会"顶栏消失→404 感→又长回来"。
 *
 * 这里刻意不复用 SiteHeader：它是 async 组件、要 await auth()，
 * 放进 loading.tsx 就把"立即出现的骨架"又拖回服务端等待，等于没做。
 * 尺寸对齐真实顶栏（内层 h-14 + 1px border-b = 57px），只画形，不读数据。
 */
function SkelHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-paper/72 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[1180px] items-center gap-6 px-4 sm:px-5">
        <Skeleton width={84} height={19} borderRadius={5} />
        <div className="hidden items-center gap-3 lg:flex">
          {[34, 34, 34, 46, 34, 34, 34, 34].map((w, i) => (
            <Skeleton key={i} width={w} height={11} borderRadius={4} />
          ))}
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-3">
          <Skeleton width={54} height={22} borderRadius={999} />
          <Skeleton width={64} height={24} borderRadius={999} />
        </div>
      </div>
    </header>
  );
}

/** 一行骨架文字 */
export function SkelLine({
  w,
  h = 12,
  r = 4,
}: {
  w?: number | string;
  h?: number;
  r?: number;
}) {
  return <Skeleton width={w} height={h} borderRadius={r} />;
}

/**
 * 页头骨架：小字标签 + 衬线大标题 + 说明。
 * 三个页面的标题区几乎同构，抽出来省得各写一遍走形。
 */
export function SkelPageTitle({
  labelW = 62,
  titleW = 118,
  titleSize = 28,
  descLines = 2,
  descW = 420,
  className = "",
}: {
  labelW?: number;
  titleW?: number;
  titleSize?: number;
  descLines?: number;
  descW?: number;
  className?: string;
}) {
  return (
    <div className={className}>
      <Skeleton width={labelW} height={9} borderRadius={3} />
      <div className="mt-2">
        <Skeleton width={titleW} height={titleSize} borderRadius={6} />
      </div>
      <div className="mt-2.5 space-y-1.5">
        {Array.from({ length: descLines }).map((_, i) => (
          <Skeleton
            key={i}
            width={i === descLines - 1 ? Math.round(descW * 0.62) : descW}
            height={11}
            borderRadius={4}
          />
        ))}
      </div>
    </div>
  );
}