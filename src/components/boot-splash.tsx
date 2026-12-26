"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./boot-splash.module.css";

/**
 * 进入界面：像素夜读书桌。
 *
 * 取自 CET 仓库的启动页视觉（内联 SVG + 纸雾退场 + 朱砂边界线 + 百分比牌），
 * 但**丢弃了它的冷启动逻辑**：
 *
 *   原版：服务端还没编译完时吐一个 holding page，前端每 1.2s 轮询 /__boot，
 *        进度按 installing / building / starting 三阶段推进，底部挂「已等待 N 秒」。
 *        那是为了掩盖 30~90 秒的构建等待，进度条是真的进度。
 *
 *   本站：产物已经构建好，首屏 300ms 内就绪。所以这里把「阶段」换成一条
 *        1.05 秒的入场节奏——文案仍走原作那三句生活化的说法，
 *        但由时间驱动，不显示秒数、不轮询、失败也不阻塞。
 *
 * 三条约束：
 *   1. 不阻塞：纯装饰层，点击 / 按键 / 滚轮立刻跳过并退场；
 *   2. 兜底：veil / edge / 整页收起都是 CSS 动画，JS 挂了也会自己消失；
 *   3. 只播一次：layout 在客户端导航中保持挂载，切换页面不会重复闪。
 */
const DURATION = 820;

/** 进度 → 文案。顺着「摊开试卷」这一幕往下说，不用技术词 */
function phaseOf(pct: number) {
  if (pct >= 88) return "题也摆好了，进去吧";
  if (pct >= 45) return "正在铺开真题卷";
  return "正在把台灯拧亮";
}

export function BootSplash() {
  const [pct, setPct] = useState(0);
  const [phase, setPhase] = useState<"run" | "out" | "gone">("run");
  const doneRef = useRef(false);

  useEffect(() => {
    // 减少动态偏好：直接跳过，不让人多等一秒
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setPhase("gone");
      return;
    }

    /**
     * 冷启动时服务端已经播过一遍像素场景（server.cjs 的引导页），
     * 它在交付页面前往 sessionStorage 写 cet:booted。这里认到标记就跳过，
     * 避免同一段动画在 300ms 内连播两次；超过 10 秒的标记视为过期，
     * 用户在别的标签页很久后回来仍然能看到进场动画。
     */
    try {
      const bootedAt = Number(sessionStorage.getItem("cet:booted") ?? 0);
      if (bootedAt && Date.now() - bootedAt < 10_000) {
        sessionStorage.removeItem("cet:booted");
        setPhase("gone");
        return;
      }
    } catch {
      // 隐私模式下 sessionStorage 可能被禁，按正常流程播
    }

    let raf = 0;
    let timer = 0;
    // 起点取「第一次真正绘制的那一帧」，不是 effect 执行的那一刻：
    // 移动端首屏 hydration 会占住主线程几百毫秒，用 performance.now() 起步
    // 会让进度在最后突然从 0 跳到 70，看起来像卡死再诈尸。
    let start = 0;
    const mountedAt = performance.now();

    const finish = () => {
      if (doneRef.current) return;
      doneRef.current = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      setPct(100);
      setPhase("out");
      timer = window.setTimeout(() => setPhase("gone"), 190);
    };

    const step = (now: number) => {
      if (doneRef.current) return;
      if (!start) {
        start = now;
        // 主线程被首屏渲染占住太久（低端机 / 弱网），画面已经停在 0% 半天了，
        // 再耐心演一遍进场反而是负担，直接收场。
        if (now - mountedAt > 600) {
          finish();
          return;
        }
      }
      const t = Math.min(1, (now - start) / DURATION);
      // easeOutCubic：和 CSS 那条 cubic-bezier 的观感对齐
      const e = 1 - Math.pow(1 - t, 3);
      setPct(Math.round(e * 100));
      if (t < 1) raf = requestAnimationFrame(step);
      else timer = window.setTimeout(finish, 110);
    };

    raf = requestAnimationFrame(step);

    // 任何交互都视为「我已经想看内容了」，立刻收场
    const skip = () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      finish();
    };
    window.addEventListener("pointerdown", skip, { once: true, passive: true });
    window.addEventListener("keydown", skip, { once: true });
    window.addEventListener("wheel", skip, { once: true, passive: true });

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      window.removeEventListener("pointerdown", skip);
      window.removeEventListener("keydown", skip);
      window.removeEventListener("wheel", skip);
    };
  }, []);

  if (phase === "gone") return null;

  return (
    <div
      className={`${styles.splash}${phase === "out" ? ` ${styles.out}` : ""}`}
      data-boot-splash={phase}
      aria-hidden="true"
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

            <div className={styles.veil} />
            <div className={styles.edge} />
            <div className={styles.pct}>
              <b>{pct}</b>%
            </div>
          </div>
        </div>

        <p className={styles.mark}>阅栈 AI</p>
        <p className={styles.status}>{phaseOf(pct)}</p>
        {/*
          一句话把「阅栈 AI」讲出来。原作只到品牌名就结束了，
          但这是冷启动的第一屏 —— 第一次来的人此刻还不知道这是个什么站。
          不加副标题，加一行对仗短句：左 … 右 …，恰好也是产品结构本身。
        */}
        <p className={styles.tagline}>
          <span>左文章</span>
          <span className={styles.taglineDot} aria-hidden="true" />
          <span>右题目</span>
          <span className={styles.taglineDot} aria-hidden="true" />
          <span>各滚各的</span>
        </p>
      </div>
    </div>
  );
}
