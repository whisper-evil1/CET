"use client";

import { useEffect, useRef, useState } from "react";
import { AWAKE_EVENT, WAKE_EVENT, notifyAwake, waitUntilReady } from "@/lib/wake-client";
import { PixelDesk } from "./pixel-desk";
import styles from "./wake-cover.module.css";

/**
 * 冷启动唤醒遮罩：服务容器被平台回收后，页面已经打开时的「引导页替代品」。
 *
 * 为什么需要它：
 *   平台冷启动时，直接打开链接会由 server.cjs 回引导页（像素夜读书桌）遮住等待；
 *   但如果页面本来就开着 —— 点站内导航（RSC 请求被挂起）、点单词查词（接口 503
 *   或挂在网关）—— 没有文档请求可拦，Next 只能把 loading.tsx 骨架 / 查词骨架
 *   裸露地摆出来，几秒的等待看起来像页面坏了。这里用同一套像素书桌场景把整个
 *   视口盖住，等服务 /__boot 变 ready 再淡出，底下的骨架（如果有）被遮住、不会
 *   成为用户看到的画面。
 *
 * 触发：wake-client 的 WAKE_EVENT 事件（apiFetch 慢请求探测 / 503、NavWatchdog
 *       点击导航探测）。收到事件才挂载内容，平时返回 null，零开销。
 * 退场：waitUntilReady 轮询到 ready（或 75s 超时）后延迟 ~260ms 让路由/接口
 *       落稳，再淡出并广播 AWAKE_EVENT。
 * 层级：9998，低于 BootSplash 的 9999；淡出期间 pointer-events:none 不挡点击。
 */
export function WakeCover() {
  const [phase, setPhase] = useState<"off" | "on" | "out">("off");
  const busyRef = useRef(false);
  const aliveRef = useRef(true);
  const hideTimerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    aliveRef.current = true;

    const reveal = () => {
      window.clearTimeout(hideTimerRef.current);
      document.documentElement.setAttribute("data-waking", "1");
      setPhase((prev) => (prev === "off" ? "on" : "on"));
      if (busyRef.current) return;
      busyRef.current = true;

      void (async () => {
        const ready = await waitUntilReady();
        busyRef.current = false;
        if (!aliveRef.current) return;
        // 就绪后再停一小会儿：让刚放行的 RSC 分片 / 接口响应先落到界面上，
        // 避免遮罩一撤正好看到骨架那半帧。没就绪（超时）则快速收场交还错误提示。
        await new Promise<void>((r) =>
          window.setTimeout(r, ready ? 90 : 40),
        );
        if (!aliveRef.current) return;
        notifyAwake();
        setPhase("out");
        hideTimerRef.current = window.setTimeout(() => {
          if (!aliveRef.current) return;
          setPhase("off");
          document.documentElement.removeAttribute("data-waking");
        }, 180);
      })();
    };

    const onWake = () => reveal();
    window.addEventListener(WAKE_EVENT, onWake);
    return () => {
      aliveRef.current = false;
      window.clearTimeout(hideTimerRef.current);
      window.removeEventListener(WAKE_EVENT, onWake);
      document.documentElement.removeAttribute("data-waking");
    };
  }, []);

  if (phase === "off") return null;

  return (
    <div
      className={`${styles.cover}${phase === "out" ? ` ${styles.out}` : ""}`}
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="服务正在唤醒，马上为你打开"
      data-wake-cover={phase}
    >
      <div className={styles.frame}>
        <div className={styles.window}>
          <div className={styles.inner}>
            <PixelDesk svgClassName={styles.svg} cls={styles} />
          </div>
        </div>

        <p className={styles.mark}>阅栈 AI</p>
        <p className={styles.status}>正在把台灯拧亮</p>
      </div>
    </div>
  );
}
