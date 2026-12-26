"use client";

/**
 * 指标数字滚动（0 → 目标值），只用于纯数字读数。
 *
 * - 服务端直出最终值（无 JS / 首屏 HTML 里就是真实数字，SEO 与 e2e 文本断言不受影响）；
 * - 客户端水合后从 0 起滚动到目标，easeOutCubic ≈ 720ms；尊重 prefers-reduced-motion；
 * - 用 suppressHydrationWarning 吸收「SSR 值 vs 首帧 0」的文本差异，不产生 #418。
 */

import { useEffect, useState } from "react";

export function SdCount({
  value,
  duration = 720,
}: {
  value: number;
  duration?: number;
}) {
  const safe = Number.isFinite(value) ? value : 0;
  const [shown, setShown] = useState<number>(() =>
    typeof window === "undefined" ? safe : 0,
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const reduce =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || !Number.isFinite(value)) {
      setShown(safe);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min((t - t0) / duration, 1);
      const eased = 1 - Math.pow(1 - k, 3);
      setShown(Math.round(safe * eased));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [safe, value, duration]);

  return <span suppressHydrationWarning>{shown}</span>;
}
