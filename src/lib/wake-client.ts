/**
 * 冷启动唤醒总线（客户端）。
 *
 * 背景：容器闲置后被平台回收，下一次请求要在原地冷启动；启动期间：
 *   - 文档请求由 server.cjs 回引导页（像素夜读书桌，自己轮询 /__boot）；
 *   - 但**页面已经打开**时再发生的行为 —— 点站内链接（RSC 请求被挂起）、
 *     点单词查词（POST /api/lookup 拿到 503 或挂在网关）—— 没有引导页可看，
 *     以前只能盯着骨架屏 / 卡住的词卡等几秒。
 *
 * 现在这些场景统一交给 PixelProgress（像素书桌 + 进度条）：
 *   1. probeBootInfo：问一次启动器 /__boot 的真实阶段、已耗时与是否就绪；
 *   2. bootProgress：与 server.cjs 引导页 progress() 同一套公式，把阶段+耗时
 *      换算成 0-100 的进度，进度条跟服务端真实启动进度同步；
 *   3. notifyWaking：任何地方发现服务未就绪就登记一个 wake 进度会话，
 *      进度组件亮起并轮询 /__boot，就绪后自动走到 100% 收场；
 *   4. waitUntilReady：接口层重试用，轮询到 ready 为止。
 *
 * 不常驻心跳：只在真的遇到慢请求 / 503 时才探测，避免把容器一直留在唤醒态。
 */
import { withSharecode } from "./share-code";
import {
  PROGRESS_EVENT,
  startProgress,
  type ProgressDetail,
} from "./progress-client";

export const WAKE_EVENT = "cet:wake";
export const AWAKE_EVENT = "cet:awake";

export type BootProbe = "ready" | "booting" | "timeout" | "offline";

export interface BootInfo {
  state: BootProbe;
  phase: string | null;
  elapsedSec: number;
  ready: boolean;
}

const BOOT_URL = "/__boot";
const POLL_MS = 150;
/** 进度组件最长停留在唤醒态的时间：超过就收场，把后续交给错误提示 / 重试流程 */
export const WAKE_WAIT_MAX_MS = 75_000;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const OFFLINE: BootInfo = { state: "offline", phase: null, elapsedSec: 0, ready: false };

/**
 * 探测启动器当前状态（带真实阶段与已耗时）。
 *   - ready  ：已就绪（phase=ready）
 *   - booting：返回了非 ready 的 phase（安装/构建/启动中）
 *   - timeout：超时没回 —— 容器刚被唤起的常见状态（Node 还没监听就被网关挂住）
 *   - offline：网络/平台拦截等拿不到有效 JSON，不视为唤醒
 */
export async function probeBootInfo(timeoutMs = 1600): Promise<BootInfo> {
  if (typeof window === "undefined") return OFFLINE;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(withSharecode(BOOT_URL), {
      cache: "no-store",
      signal: controller.signal,
      headers: { accept: "application/json" },
    });
    if (!res.ok) {
      return {
        state: res.status === 404 ? "offline" : "booting",
        phase: null,
        elapsedSec: 0,
        ready: false,
      };
    }
    const json = (await res.json().catch(() => null)) as
      | { phase?: string; ready?: boolean; elapsedSec?: number }
      | null;
    if (!json) return OFFLINE;
    const phase = typeof json.phase === "string" ? json.phase : null;
    const elapsedSec = Number(json.elapsedSec) || 0;
    if (json.ready === true || json.phase === "ready") {
      return { state: "ready", phase: phase ?? "ready", elapsedSec, ready: true };
    }
    if (phase) {
      return { state: "booting", phase, elapsedSec, ready: false };
    }
    return { state: "offline", phase: null, elapsedSec, ready: false };
  } catch (err) {
    return {
      state: (err as Error)?.name === "AbortError" ? "timeout" : "offline",
      phase: null,
      elapsedSec: 0,
      ready: false,
    };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function probeBoot(timeoutMs = 1600): Promise<BootProbe> {
  return (await probeBootInfo(timeoutMs)).state;
}

/**
 * 启动阶段 + 已耗时 → 进度百分比（0-100）。
 * 与 server.cjs 引导页的 progress() 保持同一套公式，三处画面（引导页 /
 * 页面内唤醒遮罩 / 进场进度）读到的是同一个真实进度。
 */
export function bootProgress(phase: string | null, elapsedSec = 0): number {
  const t = Math.max(0, Number(elapsedSec) || 0);
  switch (phase) {
    case "installing":
      return Math.min(58, 8 + 50 * (1 - Math.exp(-t / 240)));
    case "building":
      return Math.min(93, 62 + 31 * (1 - Math.exp(-t / 50)));
    case "starting":
      return Math.min(99, 94 + 5 * (1 - Math.exp(-t / 12)));
    case "ready":
      return 100;
    default:
      return 8;
  }
}

let wakeToken: number | null = null;

if (typeof window !== "undefined") {
  // 兼容直接广播 `cet:wake` 的调用方：没有进行中的唤醒时登记一个 wake 会话
  window.addEventListener(WAKE_EVENT, () => {
    if (wakeToken === null) wakeToken = startProgress("wake");
  });
  // 进度组件在 /__boot 就绪（或超时）后自动收掉 wake 会话，这里同步复位
  window.addEventListener(PROGRESS_EVENT, (event) => {
    const d = (event as CustomEvent<ProgressDetail>).detail;
    if (!d || d.action !== "finish") return;
    if (d.kind === "wake" || (d.token !== undefined && d.token === wakeToken)) {
      wakeToken = null;
    }
  });
}

/** 登记「服务正在唤醒」：进度组件亮起并轮询 /__boot，就绪后自动走到 100% */
export function notifyWaking(): void {
  if (typeof window === "undefined") return;
  if (wakeToken !== null) return;
  wakeToken = startProgress("wake");
  window.dispatchEvent(new Event(WAKE_EVENT));
}

/** 广播「已就绪」（进度组件收场时发出，供外部监听方使用） */
export function notifyAwake(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(AWAKE_EVENT));
}

let readyWait: Promise<boolean> | null = null;

/**
 * 等启动器就绪；同一时刻只有一个轮询循环，多个调用共享同一个 Promise。
 * 超时（默认 WAKE_WAIT_MAX_MS）返回 false，由调用方按原逻辑兜底。
 */
export function waitUntilReady(maxMs: number = WAKE_WAIT_MAX_MS): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (readyWait) return readyWait;
  readyWait = (async () => {
    const begun = Date.now();
    while (Date.now() - begun < maxMs) {
      if ((await probeBootInfo(900)).ready) return true;
      await sleep(POLL_MS);
    }
    return false;
  })().finally(() => {
    readyWait = null;
  });
  return readyWait;
}
