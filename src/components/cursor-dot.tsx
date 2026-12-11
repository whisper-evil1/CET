"use client";

import { useEffect } from "react";

/**
 * 全站自绘光标：朱砂红棕圆点（跟随站点 accent，不用通用蓝色）。
 *
 * 为什么不用 CSS 的 `cursor: url(...)`：
 * 1. 图片光标没法做「悬停放大 / 按下回弹」这类状态动画；
 * 2. 32×32 的位图在 2x 屏上会糊，而且跟随有肉眼可见的掉队感。
 *
 * 所以用一个 fixed 图层跟随，原生光标只在启用期间隐藏（html.accent-cursor-on）。
 * 不画外圈：只有一个小点，悬停可点目标时放大一点、按下时缩一下再弹回，
 * 视线不被一圈描边挡住。
 *
 * 文本输入区（textarea / 文本类 input / contenteditable）例外：
 * 那里需要 I-beam 指示插入点在哪两个字符之间，圆点替代不了这个信息，
 * 所以进入这些元素时圆点隐身、原生文本光标还原（样式见 globals.css）。
 *
 * 不启用的场景：
 * - 触屏 / 粗指针（`pointer: coarse`）：没有悬停语义，手指底下多一个点只会碍事；
 * - `prefers-reduced-motion: reduce`：这类用户明确拒绝跟随动画。
 */
const TEXT_INPUT_TYPES = new Set(["", "text", "search", "email", "password", "number", "tel", "url"]);

/** 当前指针是否落在需要原生文本光标的位置 */
function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest("[contenteditable]:not([contenteditable='false'])")) return true;
  const field = target.closest("textarea, input");
  if (!field) return false;
  if (field.tagName === "TEXTAREA") return true;
  return TEXT_INPUT_TYPES.has((field as HTMLInputElement).type);
}

export function AccentCursor() {
  useEffect(() => {
    const fine = window.matchMedia("(pointer: fine)").matches;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!fine || reduce) return;

    const dot = document.getElementById("cet-cursor-dot");
    if (!dot) return;

    const root = document.documentElement;
    root.classList.add("accent-cursor-on");

    let shown = false;

    /** 可点目标判定：链接、按钮、表单控件，以及显式标了 data-cursor="hot" 的块 */
    const HOT = "a,button,[role='button'],input,textarea,select,label,summary,[data-cursor='hot']";

    const onMove = (event: PointerEvent) => {
      dot.style.transform = `translate3d(${event.clientX}px, ${event.clientY}px, 0)`;

      // 输入区里让位给原生 I-beam：圆点藏着，否则一个点和插入符叠在一起很乱
      if (isTextEntry(event.target)) {
        shown = false;
        dot.dataset.on = "0";
        return;
      }

      if (!shown) {
        shown = true;
        dot.dataset.on = "1";
      }
      const hot = !!(event.target instanceof Element && event.target.closest(HOT));
      dot.dataset.hot = hot ? "1" : "0";
    };

    const onDown = () => root.classList.add("accent-cursor-down");
    const onUp = () => root.classList.remove("accent-cursor-down");
    const onLeave = () => {
      shown = false;
      dot.dataset.on = "0";
      root.classList.remove("accent-cursor-down");
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("pointerup", onUp, { passive: true });
    window.addEventListener("pointercancel", onUp, { passive: true });
    window.addEventListener("blur", onUp);
    document.addEventListener("pointerleave", onLeave);

    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      window.removeEventListener("blur", onUp);
      document.removeEventListener("pointerleave", onLeave);
      root.classList.remove("accent-cursor-on", "accent-cursor-down");
      dot.style.transform = "";
    };
  }, []);

  return <div id="cet-cursor-dot" className="cet-cursor-dot" aria-hidden="true" />;
}
