"use client";

import { useCallback, useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { withSharecode } from "@/lib/share-code";
import {
  finishProgress,
  finishProgressByKind,
  startProgress,
} from "@/lib/progress-client";
import { notifyWaking, probeBoot } from "@/lib/wake-client";

/**
 * 站内导航看门狗：统一切换板块的进度与兜底。
 *
 * 线上现象（已修）：页面久置后容器被回收，点顶部导航或页内 <Link> 没有反应。
 * 根因：Next 的 RSC 请求被网关挂住，没有超时也没有反馈。
 *
 * 现在的分工：
 *   1. 点击站内链接 → 立刻 startProgress("route")，由全站唯一的 PixelProgress
 *      （像素书桌 + 左→右进度条）接管等待画面；不再渲染「正在打开…」胶囊，
 *      也不再有任何按钮/页面骨架露出 —— 等待反馈只有进度条这一处。
 *   2. 并行探 /__boot：发现服务在冷启动 → notifyWaking() 追加 wake 会话，
 *      进度条改由服务端真实阶段+耗时驱动；1.1 秒后再探一次兜底。
 *   3. 6 秒还没离开当前地址 → 整页导航自救（文档请求若遇未启动会落到引导页）。
 *   4. 路由提交（pathname 变化）或同 pathname 仅 query 变化 → 收掉全部 route
 *      进度，进度条走到 100% 后淡出，露出已经渲染好的新页面。
 *
 * 不渲染任何 UI：本组件只负责驱动 progress-client 与整页兜底。
 */

/** 超过这个时间再确认一次是否在冷启动（首探可能刚好卡在网关前） */
const SLOW_MS = 1100;
/** 超过这个时间强制整页导航（给服务端 8 秒 RSC 等待留出余量之前就先自救） */
const FORCE_MS = 6000;
/** 轮询地址变化的间隔，覆盖同 pathname 只变 query 的导航 */
const POLL_MS = 250;

type Pending = { token: number; href: string; fromKey: string };

function cleanLabel(a: HTMLAnchorElement): string {
  const raw = (a.getAttribute("aria-label") || a.textContent || "")
    .replace(/\s+/g, " ")
    .trim();
  return raw.length > 14 ? `${raw.slice(0, 14)}…` : raw;
}

function addressKey(): string {
  return window.location.pathname + window.location.search;
}

export function NavWatchdog() {
  const pathname = usePathname();
  const pendingRef = useRef<Pending | null>(null);
  const timersRef = useRef<number[]>([]);
  const pollRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((t) => window.clearTimeout(t));
    timersRef.current = [];
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const settle = useCallback(() => {
    clearTimers();
    pendingRef.current = null;
    // 收掉所有 route 进度（包括 router.push 主动登记的那些），到 100% 后淡出
    void finishProgressByKind("route", true);
  }, [clearTimers]);

  // 路由真的提交了就收尾
  useEffect(() => {
    settle();
  }, [pathname, settle]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      // 只处理普通左键点击；新标签、下载、修饰键一律不动
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
        return;
      const target = event.target as Element | null;
      const anchor =
        target && target.closest
          ? (target.closest("a[href]") as HTMLAnchorElement | null)
          : null;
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

      clearTimers();
      const old = pendingRef.current;
      const label = cleanLabel(anchor);
      // 先登记新进度再收旧进度，避免中间出现空档闪烁
      const token = startProgress("route", { label });
      if (old) void finishProgress(old.token, true);
      pendingRef.current = { token, href: withSharecode(url.href), fromKey };

      const checkBoot = () => {
        void probeBoot(700).then((bootState) => {
          if (!pendingRef.current) return;
          if (bootState === "booting" || bootState === "timeout") notifyWaking();
        });
      };
      checkBoot();

      timersRef.current.push(
        window.setTimeout(() => {
          if (pendingRef.current) checkBoot();
        }, SLOW_MS),
        window.setTimeout(() => {
          const pending = pendingRef.current;
          if (!pending) return;
          if (addressKey() === pending.fromKey) {
            // 仍停在原地：整页导航自救。服务未就绪时文档请求会进引导页并自动进入目标地址。
            window.location.assign(pending.href);
          } else {
            settle();
          }
        }, FORCE_MS),
      );

      // 同 pathname 只变 query 时 usePathname 不触发，用轮询兜住
      pollRef.current = window.setInterval(() => {
        const pending = pendingRef.current;
        if (!pending) return;
        if (addressKey() !== pending.fromKey) settle();
      }, POLL_MS);
    };

    window.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("click", onClick);
      clearTimers();
    };
  }, [clearTimers, settle]);

  return null;
}
