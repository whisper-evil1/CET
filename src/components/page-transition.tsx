"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/**
 * 页面切换的柔和过渡层。
 *
 * 为什么不用 Next 的 View Transitions：
 *   它要求实验性 flag，且 Chrome 111+ 才有；本项目还要兼容 Chrome 80 与
 *   各类国产内置浏览器，一开就得写两套路径，反而更脆。
 *
 * 做法分两路，都很轻：
 *   1. 组件自己渲染一条顶部朱砂进度线（.page-transition），沿 x 轴展开后淡出；
 *   2. 给 <html> 挂一个瞬时 class，让正文用一条 opacity 关键帧"浮上来"。
 *
 * 为什么正文只动 opacity、不动 transform：
 *   .glass-scope::before 是 position:fixed 的光斑。只要祖先元素带了 transform /
 *   filter / will-change，fixed 的包含块就从视口变成那个祖先 —— 过渡那一下光斑
 *   会整块跳位，比不做动画更显眼。opacity 只建层叠上下文，不改包含块，安全。
 *
 * 为什么用 animation 而不是 transition：
 *   transition 需要先把初始态写上去，再在下一帧撤掉，中间会闪一帧"先暗后亮"。
 *   animation 每次挂上 class 就从 0% 重播，配合 remove→reflow→add 的强制重排
 *   可以稳定重播，代码也短。
 *
 * 首次挂载不播：冷启动已经有 BootSplash，再淡入一次像卡住。
 * prefers-reduced-motion 下整段跳过，不做任何动画。
 */
export function PageTransition() {
  const pathname = usePathname();
  const [phase, setPhase] = useState<"idle" | "enter">("idle");
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (typeof window !== "undefined") {
      const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
      if (reduce) return;
    }

    const root = document.documentElement;
    setPhase("enter");

    // 重播关键帧：先摘 class，强制一次重排，再挂回去
    root.classList.remove("page-turning");
    void root.offsetWidth;
    root.classList.add("page-turning");

    const t1 = setTimeout(() => setPhase("idle"), 300);
    const t2 = setTimeout(() => root.classList.remove("page-turning"), 340);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      root.classList.remove("page-turning");
    };
  }, [pathname]);

  return (
    <div
      aria-hidden="true"
      className="page-transition"
      data-phase={phase}
      /* 只在过渡期间参与渲染，平时彻底不占 GPU 层 */
      style={{ display: phase === "idle" ? "none" : "block" }}
    >
      <span className="page-transition__bar" />
    </div>
  );
}