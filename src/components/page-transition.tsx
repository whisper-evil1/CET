"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * 页面切换的正文淡入过渡。
 *
 * 原来这里还会渲染一条顶部朱砂细进度线，但站内切换板块已经统一由
 * PixelProgress（像素书桌 + 左→右进度条）承担等待反馈 —— 两条进度同时出现
 * 属于重复提示，所以顶部细线移除，只保留正文淡入这一层柔和过渡。
 *
 * 正文只动 opacity、不动 transform：
 *   .glass-scope::before 是 position:fixed 的光斑，祖先一旦带 transform /
 *   filter / will-change，fixed 的包含块就从视口变成那个祖先，光斑会跳位。
 *   opacity 只建层叠上下文，不改包含块，安全。
 *
 * 首次挂载不播（进场由 PixelProgress 的 boot 阶段负责）。
 */
export function PageTransition() {
  const pathname = usePathname();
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
    // 重播关键帧：先摘 class，强制一次重排，再挂回去
    root.classList.remove("page-turning");
    void root.offsetWidth;
    root.classList.add("page-turning");

    const t = window.setTimeout(() => root.classList.remove("page-turning"), 340);
    return () => {
      window.clearTimeout(t);
      root.classList.remove("page-turning");
    };
  }, [pathname]);

  return null;
}
