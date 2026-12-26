"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { withSharecode } from "@/lib/share-code";
import { notifyWaking, probeBoot } from "@/lib/wake-client";

/**
 * 站内导航看门狗：解决「页面久置后点链接没反应」。
 *
 * 线上现象：页面开着一段时间不操作，平台把容器回收/休眠，再看页面本身还在，
 * 但点顶部导航或页面内的 <Link> 没有任何反应 —— 不跳转、不报错、也没有加载提示。
 *
 * 根因：Next 的 <Link> 走 RSC 请求（fetch，没有浏览器原生超时）。容器休眠时
 * 网关会把这条请求挂住，请求既不成功也不失败，Next 只能一直等；旧文档还活着，
 * 用户看到的就是「点了没反应」。服务端 server.cjs 虽然对未就绪的 RSC 做了
 * 8 秒挂起等待，但那只覆盖「请求已经打到 Node」的情况，网关层挂起或超过
 * 8 秒仍没就绪时，前端依旧没有任何兜底。
 *
 * 本组件做三件事：
 *   1. 立即反馈：捕获站内 <a> 的左键点击，马上在顶部亮一条细进度条 + 「正在打开…」胶囊，
 *      让用户知道点击生效了（不阻止 Next 自己的路由）；
 *   2. 说明原因：1.1 秒后还没跳走，文案改为「服务正在唤醒，马上为你打开…」；
 *   3. 强制兜底：6 秒后仍未离开当前地址，改用整页导航 window.location.assign。
 *      文档请求若遇到服务未就绪，server.cjs 会返回引导页，引导页轮询就绪后
 *      自动进入目标地址；若网关连接已死，整页导航会重新建连，比挂着的 fetch 可靠。
 *
 * 不影响正常导航：路由在 6 秒内变化（pathname 变化由 usePathname 触发，
 * 同路径不同 query 由 250ms 轮询发现）就清掉所有计时和提示。
 */

/** 超过这个时间还没跳走，切换为「服务正在唤醒」文案 */
const SLOW_MS = 1100;
/** 超过这个时间强制整页导航（给服务端 8 秒 RSC 等待留出余量之前就先自救） */
const FORCE_MS = 6000;
/** 轮询地址变化的间隔，覆盖同 pathname 只变 query 的导航 */
const POLL_MS = 250;

type WatchState = { label: string; slow: boolean };
type Pending = { href: string; fromKey: string };

function cleanLabel(a: HTMLAnchorElement): string {
  const raw = (a.getAttribute("aria-label") || a.textContent || "").replace(/\s+/g, " ").trim();
  return raw.length > 14 ? `${raw.slice(0, 14)}…` : raw;
}

function addressKey(): string {
  return window.location.pathname + window.location.search;
}

export function NavWatchdog() {
  const pathname = usePathname();
  const [state, setState] = useState<WatchState | null>(null);
  const pendingRef = useRef<Pending | null>(null);
  const timersRef = useRef<number[]>([]);
  const pollRef = useRef<number | null>(null);

  const stop = useCallback(() => {
    timersRef.current.forEach((t) => window.clearTimeout(t));
    timersRef.current = [];
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
    pendingRef.current = null;
    setState((prev) => (prev ? null : prev));
  }, []);

  // 路由真的变了就收尾（page transition 会接力显示进度）
  useEffect(() => {
    stop();
  }, [pathname, stop]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      // 只处理普通左键点击；新标签、下载、修饰键一律不动
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target as Element | null;
      const anchor = target && target.closest ? (target.closest("a[href]") as HTMLAnchorElement | null) : null;
      if (!anchor) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;
      if (anchor.getAttribute("data-nav-watchdog") === "off") return;

      const raw = anchor.getAttribute("href") || "";
      if (!raw || raw.charAt(0) === "#" || /^(javascript|mailto|tel):/i.test(raw)) return;

      let url: URL;
      try {
        url = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;

      const fromKey = addressKey();
      // 同地址（含只改 hash 的锚点）不触发导航，不监控
      if (url.pathname + url.search === fromKey) return;

      // 上一次看门狗的计时先清掉，新的点击重新开始
      timersRef.current.forEach((t) => window.clearTimeout(t));
      timersRef.current = [];
      if (pollRef.current !== null) {
        window.clearInterval(pollRef.current);
        pollRef.current = null;
      }

      const label = cleanLabel(anchor);
      pendingRef.current = { href: withSharecode(url.href), fromKey };
      setState({ label, slow: false });

      /**
       * 冷启动探测：点链接的同时并行问一句启动器 /__boot。
       * 容器被回收后 RSC 请求会被挂起，Next 会把该路由的 loading.tsx 骨架
       * 直接摆在页面上；探到未就绪就广播唤醒，让全屏的像素书桌遮罩盖住它。
       * 探到 ready（正常导航）什么都不做 —— 不改变既有慢页面的骨架体验。
       */
      void probeBoot(1200).then((bootState) => {
        if (pendingRef.current && (bootState === "booting" || bootState === "timeout")) {
          notifyWaking();
        }
      });

      timersRef.current.push(
        window.setTimeout(() => {
          setState((prev) => (prev ? { ...prev, slow: true } : prev));
          // 已经慢了 1.1s 还没跳走：再确认一次是不是在唤醒（首探可能刚好卡在网关前）
          if (pendingRef.current) {
            void probeBoot(1200).then((bootState) => {
              if (pendingRef.current && (bootState === "booting" || bootState === "timeout")) {
                notifyWaking();
              }
            });
          }
        }, SLOW_MS),
        window.setTimeout(() => {
          const pending = pendingRef.current;
          if (!pending) return;
          if (addressKey() === pending.fromKey) {
            // 仍停在原地：整页导航自救。服务未就绪时文档请求会进引导页并自动进入目标地址。
            window.location.assign(pending.href);
          } else {
            stop();
          }
        }, FORCE_MS),
      );

      // 同 pathname 只变 query 时 usePathname 不触发，用轮询兜住
      pollRef.current = window.setInterval(() => {
        const pending = pendingRef.current;
        if (!pending) return;
        if (addressKey() !== pending.fromKey) stop();
      }, POLL_MS);
    };

    window.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("click", onClick);
      stop();
    };
  }, [stop]);

  if (!state) return null;

  return (
    <div className="nav-watch" role="status" aria-live="polite">
      <span className="nav-watch__bar" aria-hidden="true" />
      <span className="nav-watch__pill">
        <i aria-hidden="true" />
        {state.slow
          ? "服务正在唤醒，马上为你打开…"
          : state.label
            ? `正在打开 ${state.label}…`
            : "正在打开…"}
      </span>
    </div>
  );
}
