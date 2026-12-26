"use client";

import { useEffect, useRef, useState } from "react";
import { AWAKE_EVENT, WAKE_EVENT, notifyAwake, waitUntilReady } from "@/lib/wake-client";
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
          window.setTimeout(r, ready ? 260 : 60),
        );
        if (!aliveRef.current) return;
        notifyAwake();
        setPhase("out");
        hideTimerRef.current = window.setTimeout(() => {
          if (!aliveRef.current) return;
          setPhase("off");
          document.documentElement.removeAttribute("data-waking");
        }, 240);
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
            <svg
              viewBox="0 0 640 260"
              shapeRendering="crispEdges"
              preserveAspectRatio="xMidYMid slice"
              className={styles.svg}
              role="presentation"
              aria-hidden="true"
            >
              {/* 墙面 */}
              <rect width="640" height="260" fill="#f4eee1" />
              <rect width="640" height="160" fill="#f7f2e7" />

              {/* 背景书架：低饱和，退到后面去 */}
              <rect x="0" y="32" width="640" height="6" fill="#ddcfb6" />
              <rect x="0" y="88" width="640" height="6" fill="#ddcfb6" />
              <rect x="0" y="154" width="640" height="6" fill="#d3c4a9" />
              <rect x="20" y="44" width="12" height="44" fill="#d8b9a8" />
              <rect x="36" y="52" width="10" height="36" fill="#bcc9d4" />
              <rect x="50" y="44" width="12" height="44" fill="#c4cdb8" />
              <rect x="66" y="56" width="10" height="32" fill="#d8c39a" />
              <rect x="330" y="48" width="12" height="40" fill="#c7b8cd" />
              <rect x="346" y="44" width="10" height="44" fill="#d8b9a8" />
              <rect x="360" y="56" width="12" height="32" fill="#bcc9d4" />
              <rect x="20" y="100" width="12" height="54" fill="#bcc9d4" />
              <rect x="36" y="108" width="10" height="46" fill="#c4cdb8" />
              <rect x="50" y="100" width="12" height="54" fill="#d8b9a8" />
              <rect x="330" y="104" width="12" height="50" fill="#c4cdb8" />
              <rect x="346" y="112" width="10" height="42" fill="#d8c39a" />
              <rect x="600" y="100" width="12" height="54" fill="#d8b9a8" />
              <rect x="616" y="108" width="10" height="46" fill="#bcc9d4" />

              {/* 窗：夜与月，几点星在闪 */}
              <rect x="516" y="24" width="104" height="120" fill="#2b3a55" />
              <rect x="540" y="40" width="16" height="16" fill="#f2e6b8" />
              <rect x="548" y="36" width="8" height="8" fill="#f2e6b8" />
              <rect className={styles.star} x="568" y="56" width="6" height="6" fill="#f2e6b8" />
              <rect
                className={`${styles.star} ${styles.t2}`}
                x="592"
                y="40"
                width="6"
                height="6"
                fill="#f2e6b8"
              />
              <rect
                className={`${styles.star} ${styles.t3}`}
                x="524"
                y="104"
                width="6"
                height="6"
                fill="#f2e6b8"
              />
              <rect
                className={`${styles.star} ${styles.t2}`}
                x="584"
                y="96"
                width="6"
                height="6"
                fill="#f2e6b8"
              />
              <rect x="516" y="24" width="104" height="6" fill="#c9b48f" />
              <rect x="516" y="138" width="104" height="6" fill="#c9b48f" />
              <rect x="516" y="24" width="6" height="120" fill="#c9b48f" />
              <rect x="614" y="24" width="6" height="120" fill="#c9b48f" />
              <rect x="564" y="24" width="6" height="120" fill="#c9b48f" />
              <rect x="516" y="80" width="104" height="6" fill="#c9b48f" />

              {/* 桌面 */}
              <rect x="0" y="160" width="640" height="30" fill="#dfcead" />
              <rect x="0" y="160" width="640" height="6" fill="#efe2c8" />
              <rect x="0" y="190" width="640" height="52" fill="#cbb794" />
              <rect x="0" y="242" width="640" height="18" fill="#f4eee1" />

              {/* 书堆 */}
              <rect x="32" y="144" width="88" height="16" fill="#a6392b" />
              <rect x="32" y="144" width="8" height="16" fill="#8e3025" />
              <rect x="40" y="128" width="80" height="16" fill="#4a6fa5" />
              <rect x="40" y="128" width="8" height="16" fill="#3d5c8a" />
              <rect x="36" y="112" width="72" height="16" fill="#2f6b51" />
              <rect x="36" y="112" width="8" height="16" fill="#275a44" />

              {/* 猫：趴在书堆边打盹，尾巴一晃一晃 */}
              <rect x="124" y="144" width="48" height="16" fill="#c98a4b" />
              <rect x="124" y="144" width="48" height="6" fill="#d99a5b" />
              <rect x="168" y="132" width="20" height="20" fill="#c98a4b" />
              <rect x="168" y="124" width="8" height="8" fill="#c98a4b" />
              <rect x="180" y="124" width="8" height="8" fill="#c98a4b" />
              <rect x="184" y="138" width="4" height="4" fill="#4a4640" />
              <rect x="170" y="150" width="8" height="4" fill="#e8b179" />
              <rect className={styles.tail} x="110" y="148" width="14" height="6" fill="#c98a4b" />

              {/* 咖啡杯：热气一格一格往上飘 */}
              <rect x="200" y="136" width="24" height="24" fill="#fffdf8" />
              <rect x="200" y="136" width="24" height="6" fill="#efe7d6" />
              <rect x="224" y="144" width="6" height="10" fill="#fffdf8" />
              <rect className={styles.steam} x="204" y="124" width="6" height="6" fill="#cfc6b4" />
              <rect
                className={`${styles.steam} ${styles.s2}`}
                x="214"
                y="118"
                width="6"
                height="6"
                fill="#cfc6b4"
              />
              <rect
                className={`${styles.steam} ${styles.s3}`}
                x="208"
                y="110"
                width="6"
                height="6"
                fill="#cfc6b4"
              />

              {/* 摊开的试卷：朱砂划过一道 */}
              <rect x="232" y="128" width="184" height="32" fill="#fffdf8" />
              <rect x="240" y="136" width="136" height="4" fill="#e6dfd0" />
              <rect x="240" y="148" width="168" height="4" fill="#e6dfd0" />
              <rect x="240" y="148" width="104" height="4" fill="#a6392b" />

              {/* 铅笔：微微起伏，像正被人握着写 */}
              <g className={styles.pencil}>
                <rect x="424" y="144" width="40" height="8" fill="#e0b34a" />
                <rect x="424" y="144" width="40" height="4" fill="#efc766" />
                <rect x="464" y="144" width="8" height="8" fill="#8a7c66" />
                <rect x="416" y="144" width="8" height="8" fill="#a6392b" />
              </g>

              {/* 台灯：光在桌面上一呼一吸 */}
              <g className={styles.glow}>
                <rect x="462" y="112" width="40" height="8" fill="#e6c98b" opacity="0.5" />
                <rect x="454" y="120" width="56" height="8" fill="#e6c98b" opacity="0.34" />
                <rect x="446" y="128" width="72" height="8" fill="#e6c98b" opacity="0.18" />
              </g>
              <rect x="474" y="96" width="48" height="16" fill="#c0503f" />
              <rect x="474" y="96" width="48" height="4" fill="#d96a56" />
              <rect x="496" y="112" width="4" height="48" fill="#8a7c66" />
              <rect x="482" y="160" width="32" height="8" fill="#8a7c66" />
            </svg>
          </div>
        </div>

        <p className={styles.mark}>阅栈 AI</p>
        <p className={styles.status}>正在把台灯拧亮</p>
      </div>
    </div>
  );
}
