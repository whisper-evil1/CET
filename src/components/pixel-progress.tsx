"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { PixelDesk } from "./pixel-desk";
import styles from "./pixel-progress.module.css";
import {
  BOOTED_KEY,
  PROGRESS_EVENT,
  PROGRESS_FULL_EVENT,
  type ProgressDetail,
  type ProgressKind,
} from "@/lib/progress-client";
import {
  AWAKE_EVENT,
  WAKE_WAIT_MAX_MS,
  bootProgress,
  probeBootInfo,
} from "@/lib/wake-client";

/**
 * PixelProgress：全站唯一的进度画面（像素夜读书桌 + 左→右进度条）。
 *
 * 合并了原来的 BootSplash（整页进场）与 WakeCover（冷启动唤醒遮罩），
 * 并接管站内切换板块、登录 / 退出时的等待画面：
 *
 *   1. 方向与同步：页面上的四种读数 —— 进度条填充宽度、朱砂线位置、
 *      未读区域（右侧蒙层）起点、右上角百分比数字 —— 全部由同一个 pct
 *      每帧写入 DOM，0 在左、100 在右，不会再出现数字与线错位。
 *   2. 跟响应时间同步：
 *        · boot  ：按「文档响应结束到当前」的真实经过时间推进，hydration
 *                  慢了就自动快进，不会出现 CSS 已走到 80% 而数字还在 44%；
 *        · route / task：按已耗时做渐近曲线（越久越接近 90%+），但只有
 *                  真正收到响应 / 路由提交后才走到 100%，绝不提前假装完成；
 *        · wake ：轮询 /__boot 拿真实阶段 + 已耗时，用与引导页同一套公式
 *                  换算进度，就绪后走到 100%。
 *   3. 不裸露骨架：任何时段页面只有这一个不透明进度画面，没有骨架屏；
 *      进度画面期间 html[data-waking="1"] 也兜底隐藏可能残留的骨架类名。
 *   4. 不重复提示：导航胶囊「正在打开…」已移除，顶部细进度线也已移除，
 *      等待反馈统一由本组件承担。
 *   5. 画面分级：全屏像素书桌只在登录 / 退出 / 冷启动唤醒 / 进场动画时出现；
 *      站内切换（route）降级为顶部 3px 细进度线（data-compact="1"），
 *      不遮内容、不挡点击。
 *
 * 会话模型：startProgress(kind) 增加一段会话，finishProgress(token) 收掉一段；
 * 多段并存（例如切板块时又撞上冷启动唤醒）取最大进度，全部结束才走到 100%
 * 并淡出。数据流转全部走 progress-client 事件总线。
 */

type Phase = "off" | "on" | "out";

type Session = {
  token: number;
  kind: ProgressKind;
  startedAt: number;
  expectedMs: number;
  label?: string;
};

const BOOT_MS = 820;
const COMPLETE_MS = 170;
const HOLD_MS = 70;
const FADE_MS = 180;
const POLL_MS = 150;
const BOOT_TOKEN = -1;

const KIND_RANK: Record<ProgressKind, number> = {
  boot: 0,
  route: 1,
  task: 2,
  wake: 3,
};

const BOOT_PHASE_TEXT: Record<string, string> = {
  boot: "正在把台灯拧亮",
  installing: "正在铺开真题卷",
  building: "正在给铅笔削尖",
  starting: "马上翻到第一页",
  error: "灯丝晃了一下，再试一次",
};

const easeOutCubic = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

/** 没有真实字节进度可读的请求：按已耗时渐近 90%+，真正完成时才走到 100 */
function timeCurve(elapsedMs: number, expectedMs: number): number {
  const tau = Math.max(160, expectedMs * 0.9);
  return 94 * (1 - Math.exp(-Math.max(0, elapsedMs) / tau));
}

function stageText(pct: number): string {
  if (pct >= 88) return "题也摆好了，进去吧";
  if (pct >= 45) return "正在铺开真题卷";
  return "正在把台灯拧亮";
}

function maxAgeOf(s: Session): number {
  if (s.kind === "boot") return 1400;
  if (s.kind === "task") return 25_000;
  if (s.kind === "wake") return WAKE_WAIT_MAX_MS + 3000;
  // route：NavWatchdog 6 秒会兜底整页导航，这里留出余量防止异常残留
  return 12_000;
}

const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

export function PixelProgress() {
  // 首屏（SSR）先以进场态输出，避免 hydration 前页面内容闪现一帧；
  // 挂载后若带 cet:booted 标记 / 已过快 / 减少动态偏好，会立即收起。
  const [phase, setPhase] = useState<Phase>("on");
  const [kind, setKind] = useState<ProgressKind>("boot");

  const rootRef = useRef<HTMLDivElement | null>(null);
  const veilRef = useRef<HTMLDivElement | null>(null);
  const edgeRef = useRef<HTMLDivElement | null>(null);
  const fillRef = useRef<HTMLSpanElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const pctRef = useRef<HTMLElement | null>(null);
  const statusRef = useRef<HTMLParagraphElement | null>(null);

  const S = useRef({
    phase: "on" as Phase,
    sessions: new Map<number, Session>(),
    lastKind: "boot" as ProgressKind,
    pct: 0,
    closing: false,
    closeAt: 0,
    closeFrom: 0,
    fullSent: false,
    raf: 0,
    outTimer: 0,
    holdTimer: 0,
    wakePolling: false,
    wakePhase: null as string | null,
    wakeServerPct: 8,
    hadWake: false,
  });

  // 像素书桌 SVG 不随每帧进度重渲染：全程只创建一次
  const desk = useMemo(
    () => <PixelDesk svgClassName={styles.svg} cls={styles} />,
    [],
  );

  useEffect(() => {
    const st = S.current;
    const alive = { current: true };

    function dominantKind(): ProgressKind {
      if (st.sessions.size === 0) return st.lastKind;
      let best: ProgressKind = st.lastKind;
      let rank = -1;
      for (const s of st.sessions.values()) {
        if (KIND_RANK[s.kind] > rank) {
          rank = KIND_RANK[s.kind];
          best = s.kind;
        }
      }
      return best;
    }

    function statusText(): string {
      const k = dominantKind();
      if (k === "wake") {
        const phaseText = st.wakePhase ? BOOT_PHASE_TEXT[st.wakePhase] : undefined;
        return phaseText ?? stageText(st.pct);
      }
      if (k === "task") {
        const tasks = [...st.sessions.values()].filter((s) => s.kind === "task");
        const task = tasks[tasks.length - 1];
        return task?.label || stageText(st.pct);
      }
      return stageText(st.pct);
    }

    function paint() {
      const p = Math.max(0, Math.min(100, st.pct));
      const rounded = Math.round(p);
      if (veilRef.current) veilRef.current.style.width = `${(100 - p).toFixed(2)}%`;
      if (edgeRef.current) edgeRef.current.style.left = `${p.toFixed(2)}%`;
      if (fillRef.current) fillRef.current.style.width = `${p.toFixed(2)}%`;
      if (pctRef.current) pctRef.current.textContent = String(rounded);
      if (barRef.current) barRef.current.setAttribute("aria-valuenow", String(rounded));
      if (statusRef.current) statusRef.current.textContent = statusText();
      const root = rootRef.current;
      if (root) {
        root.dataset.pct = String(rounded);
        const k = dominantKind();
        if (root.dataset.progressKind !== k) root.dataset.progressKind = k;
      }
    }

    function syncKind() {
      const k = dominantKind();
      setKind(k);
      if (rootRef.current) rootRef.current.dataset.progressKind = k;
    }

    function ensureLoop() {
      if (!st.raf && alive.current && st.phase !== "off") {
        st.raf = requestAnimationFrame(tick);
      }
    }

    function sessionProgress(s: Session, now: number): number {
      const elapsed = Math.max(0, now - s.startedAt);
      if (s.kind === "boot") return Math.min(100, easeOutCubic(elapsed / BOOT_MS) * 100);
      if (s.kind === "wake") {
        // 真实阶段进度与服务时间曲线取最大：网关挂住拿不到阶段时也不会停住
        return Math.min(99, Math.max(timeCurve(elapsed, 1100), st.wakeServerPct));
      }
      return timeCurve(elapsed, s.expectedMs);
    }

    function afterRemoval() {
      if (st.phase === "off") return;
      if (st.sessions.size === 0) {
        if (!st.closing) {
          st.closing = true;
          st.closeAt = performance.now();
          st.closeFrom = st.pct;
          st.fullSent = false;
          if (st.holdTimer) {
            window.clearTimeout(st.holdTimer);
            st.holdTimer = 0;
          }
          if (st.outTimer) {
            window.clearTimeout(st.outTimer);
            st.outTimer = 0;
          }
        }
      } else {
        st.closing = false;
        syncKind();
      }
      ensureLoop();
    }

    function handleFinish(d: ProgressDetail) {
      if (d.action !== "finish") return;
      // 组件内部自动收场时已经删过会话，这里只做状态推进
      if (d.auto) {
        afterRemoval();
        return;
      }
      if (st.sessions.size === 0) return;
      let removed = false;
      if (d.token !== undefined) {
        removed = st.sessions.delete(d.token);
      } else if (d.kind) {
        for (const [token, s] of [...st.sessions]) {
          if (s.kind === d.kind) {
            st.sessions.delete(token);
            removed = true;
          }
        }
      } else {
        st.sessions.clear();
        removed = true;
      }
      if (removed) afterRemoval();
    }

    function handleStart(d: ProgressDetail) {
      if (d.action !== "start" || d.token === undefined || !d.kind) return;
      if (st.holdTimer) {
        window.clearTimeout(st.holdTimer);
        st.holdTimer = 0;
      }
      if (st.outTimer) {
        window.clearTimeout(st.outTimer);
        st.outTimer = 0;
      }
      const restarting = st.phase === "off" || st.phase === "out";
      st.closing = false;
      st.fullSent = false;
      if (restarting) {
        // 新一轮进度从 0 开始，方向始终左→右
        st.pct = 0;
        st.phase = "on";
        setPhase("on");
        document.documentElement.setAttribute("data-waking", "1");
      }
      if (d.kind === "wake") {
        const hasWake = [...st.sessions.values()].some((s) => s.kind === "wake");
        if (!hasWake) {
          st.wakePhase = null;
          st.wakeServerPct = 8;
          st.hadWake = true;
        }
      }
      st.sessions.set(d.token, {
        token: d.token,
        kind: d.kind,
        startedAt: performance.now(),
        expectedMs:
          d.expectedMs ?? (d.kind === "task" ? 900 : d.kind === "wake" ? 1100 : 620),
        label: d.label,
      });
      st.lastKind = dominantKind();
      if (d.kind === "wake") ensureWakePoll();
      syncKind();
      ensureLoop();
      paint();
    }

    function onProgress(event: Event) {
      const d = (event as CustomEvent<ProgressDetail>).detail;
      if (!d) return;
      if (d.action === "start") handleStart(d);
      else handleFinish(d);
    }

    /** 组件内部收场（唤醒就绪 / 进场播完 / 超时）：删会话并广播 finish(auto) 同步总线 */
    function autoFinish(pred: (s: Session) => boolean, ok: boolean) {
      const removed: number[] = [];
      for (const [token, s] of [...st.sessions]) {
        if (pred(s)) {
          st.sessions.delete(token);
          removed.push(token);
        }
      }
      if (!removed.length) return;
      for (const token of removed) {
        window.dispatchEvent(
          new CustomEvent<ProgressDetail>(PROGRESS_EVENT, {
            detail: { action: "finish", token, ok, auto: true },
          }),
        );
      }
      afterRemoval();
    }

    function ensureWakePoll() {
      if (st.wakePolling) return;
      st.wakePolling = true;
      void (async () => {
        const begun = performance.now();
        try {
          while (alive.current) {
            const wakes = [...st.sessions.values()].filter((s) => s.kind === "wake");
            if (!wakes.length) break;
            const info = await probeBootInfo(900);
            if (!alive.current) break;
            const still = [...st.sessions.values()].filter((s) => s.kind === "wake");
            if (!still.length) break;
            if (info.ready) {
              st.wakePhase = "ready";
              st.wakeServerPct = 100;
              autoFinish((s) => s.kind === "wake", true);
              break;
            }
            if (info.phase) st.wakePhase = info.phase;
            st.wakeServerPct = Math.max(
              st.wakeServerPct,
              bootProgress(info.phase, info.elapsedSec),
            );
            ensureLoop();
            if (performance.now() - begun > WAKE_WAIT_MAX_MS) {
              autoFinish((s) => s.kind === "wake", false);
              break;
            }
            await sleep(POLL_MS);
          }
        } finally {
          st.wakePolling = false;
          if (
            alive.current &&
            [...st.sessions.values()].some((s) => s.kind === "wake")
          ) {
            ensureWakePoll();
          }
        }
      })();
    }

    function tick() {
      st.raf = 0;
      if (!alive.current || st.phase === "off") return;
      const now = performance.now();

      // 超时保护：任何异常都不让遮罩永久停留
      for (const s of [...st.sessions.values()]) {
        if (now - s.startedAt > maxAgeOf(s)) {
          autoFinish((x) => x.token === s.token, false);
        }
      }
      // 进场动画按真实经过时间播完（hydration 慢时在 initBoot 已快进或跳过）
      if (
        [...st.sessions.values()].some(
          (s) => s.kind === "boot" && now - s.startedAt >= BOOT_MS,
        )
      ) {
        autoFinish((s) => s.kind === "boot" && now - s.startedAt >= BOOT_MS, true);
      }

      if (st.sessions.size > 0) {
        let target = 0;
        for (const s of st.sessions.values()) {
          target = Math.max(target, sessionProgress(s, now));
        }
        // 等服务期间最多到 96%：100% 只留给「真的完成了」
        target = Math.min(96, target);
        if (st.pct < target) {
          st.pct += (target - st.pct) * 0.35;
          if (target - st.pct < 0.35) st.pct = target;
        }
        if (st.pct > 96) st.pct = 96;
      } else if (st.closing) {
        const t = Math.min(1, (now - st.closeAt) / COMPLETE_MS);
        st.pct = st.closeFrom + (100 - st.closeFrom) * easeOutCubic(t);
        if (t >= 1) {
          st.pct = 100;
          if (!st.fullSent) {
            st.fullSent = true;
            window.dispatchEvent(new Event(PROGRESS_FULL_EVENT));
            if (st.hadWake) {
              st.hadWake = false;
              window.dispatchEvent(new Event(AWAKE_EVENT));
            }
            st.holdTimer = window.setTimeout(() => {
              st.holdTimer = 0;
              if (!alive.current) return;
              st.phase = "out";
              setPhase("out");
              st.outTimer = window.setTimeout(() => {
                st.outTimer = 0;
                if (!alive.current) return;
                st.phase = "off";
                st.closing = false;
                st.pct = 0;
                st.fullSent = false;
                st.sessions.clear();
                setPhase("off");
                document.documentElement.removeAttribute("data-waking");
              }, FADE_MS);
            }, HOLD_MS);
          }
        }
      }

      paint();
      // 本帧内 close 定时器可能把 phase 改成 out，用运行时值判断是否续帧
      if ((st.phase as Phase) !== "off") st.raf = requestAnimationFrame(tick);
    }

    /** 只有进场动画时可以点击/按键/滚轮直接跳过（与旧 BootSplash 一致） */
    function skipBoot() {
      if (st.phase === "off") return;
      let hasBoot = false;
      let hasOther = false;
      for (const s of st.sessions.values()) {
        if (s.kind === "boot") hasBoot = true;
        else hasOther = true;
      }
      if (hasBoot && !hasOther) autoFinish((s) => s.kind === "boot", true);
    }

    /* ---------- 初始化：决定本轮是否需要进场进度 ---------- */
    let bootedAt = 0;
    try {
      bootedAt = Number(window.sessionStorage.getItem(BOOTED_KEY) ?? 0);
      if (bootedAt) window.sessionStorage.removeItem(BOOTED_KEY);
    } catch {
      /* 隐私模式下 sessionStorage 可能被禁，按正常流程播 */
    }
    const skipByMarker = !!bootedAt && Date.now() - bootedAt < 10_000;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;

    // 起点取「文档响应结束」而不是 hydration 完成的这一刻：主线程忙了几百毫秒时
    // CSS/JS 都不会从 0 重新慢慢爬，进度始终对得上真实经过时间。
    let navStart = performance.now();
    try {
      const nav = performance.getEntriesByType?.("navigation")?.[0] as
        | PerformanceNavigationTiming
        | undefined;
      if (nav && typeof nav.responseEnd === "number" && nav.responseEnd > 0) {
        navStart = Math.min(navStart, nav.responseEnd);
      }
    } catch {
      /* 老内核没有 PerformanceNavigationTiming，退回当前时刻 */
    }
    const elapsed = performance.now() - navStart;

    if (skipByMarker || reduce || elapsed >= BOOT_MS + 80) {
      st.phase = "off";
      st.pct = 0;
      st.sessions.clear();
      setPhase("off");
      document.documentElement.removeAttribute("data-waking");
    } else {
      st.phase = "on";
      st.pct = 0;
      st.sessions.set(BOOT_TOKEN, {
        token: BOOT_TOKEN,
        kind: "boot",
        startedAt: navStart,
        expectedMs: BOOT_MS,
      });
      st.lastKind = "boot";
      document.documentElement.setAttribute("data-waking", "1");
      setPhase("on");
      setKind("boot");
      ensureLoop();
      paint();
    }

    window.addEventListener(PROGRESS_EVENT, onProgress);
    window.addEventListener("pointerdown", skipBoot, { passive: true });
    window.addEventListener("keydown", skipBoot);
    window.addEventListener("wheel", skipBoot, { passive: true });

    return () => {
      alive.current = false;
      if (st.raf) cancelAnimationFrame(st.raf);
      st.raf = 0;
      if (st.holdTimer) window.clearTimeout(st.holdTimer);
      if (st.outTimer) window.clearTimeout(st.outTimer);
      window.removeEventListener(PROGRESS_EVENT, onProgress);
      window.removeEventListener("pointerdown", skipBoot);
      window.removeEventListener("keydown", skipBoot);
      window.removeEventListener("wheel", skipBoot);
      document.documentElement.removeAttribute("data-waking");
    };
  }, []);

  if (phase === "off") return null;

  return (
    <div
      ref={rootRef}
      className={`${styles.cover}${phase === "out" ? ` ${styles.out}` : ""}`}
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="正在加载"
      data-pixel-progress={phase}
      data-wake-cover={phase}
      data-boot-splash={kind === "boot" ? phase : undefined}
      data-progress-kind={kind}
      data-blocking={kind === "boot" || kind === "route" ? "0" : "1"}
      data-compact={kind === "route" ? "1" : "0"}
      data-pct="0"
    >
      <div className={styles.frame}>
        <div className={styles.window}>
          <div className={styles.inner}>
            {desk}
            <div
              ref={veilRef}
              className={styles.veil}
              style={{ width: "100%" }}
              aria-hidden="true"
            />
            <div
              ref={edgeRef}
              className={styles.edge}
              style={{ left: "0%" }}
              aria-hidden="true"
            />
            <div className={styles.pct}>
              <b ref={pctRef}>0</b>%
            </div>
          </div>
        </div>

        <div
          ref={barRef}
          className={styles.bar}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={0}
          aria-label="加载进度"
        >
          <span
            ref={fillRef}
            className={styles.barFill}
            style={{ width: "0%" }}
          />
        </div>

        <p className={styles.mark}>阅栈 AI</p>
        <p ref={statusRef} className={styles.status}>
          正在把台灯拧亮
        </p>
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
