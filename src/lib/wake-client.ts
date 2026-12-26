/**
 * 冷启动唤醒总线（客户端）。
 *
 * 背景：容器闲置后被平台回收，下一次请求要在原地冷启动；启动期间：
 *   - 文档请求由 server.cjs 回引导页（像素夜读书桌，自己轮询 /__boot）；
 *   - 但**页面已经打开**时再发生的行为 —— 点站内链接（RSC 请求被挂起）、
 *     点单词查词（POST /api/lookup 拿到 503 或挂在网关）—— 没有引导页可看，
 *     用户只能盯着骨架屏 / 卡住的词卡等几秒。
 *
 * 这里提供三件小事，让「冷启动」在前端也有一个统一的遮罩（WakeCover）：
 *   1. probeBoot：问一下启动器 /__boot 现在是什么阶段（ready / booting / 超时 / 离线）；
 *   2. notifyWaking：任何地方发现服务未就绪就广播，WakeCover 亮出全屏像素书桌遮罩；
 *   3. waitUntilReady：轮询到 ready 为止（同一时刻只有一个轮询循环）。
 *
 * 不轮询、不常驻心跳：只在真的遇到慢请求 / 503 时才探测，避免把容器一直留在唤醒态。
 */
import { withSharecode } from "./share-code";

export const WAKE_EVENT = "cet:wake";
export const AWAKE_EVENT = "cet:awake";

export type BootProbe = "ready" | "booting" | "timeout" | "offline";

const BOOT_URL = "/__boot";
const POLL_MS = 420;
/** 遮罩最长停留时间：超过就收场，把后续交给原本的错误提示 / 重试流程 */
export const WAKE_WAIT_MAX_MS = 75_000;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * 探测启动器当前状态。
 *   - ready   ：已就绪
 *   - booting ：返回了 phase 但不是 ready（安装/构建/启动中）
 *   - timeout ：超时没回 —— 容器刚被唤起的常见状态（Node 还没监听就被网关挂住）
 *   - offline ：网络/平台拦截等拿不到有效 JSON，不视为唤醒
 */
export async function probeBoot(timeoutMs = 1600): Promise<BootProbe> {
  if (typeof window === "undefined") return "offline";
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(withSharecode(BOOT_URL), {
      cache: "no-store",
      signal: controller.signal,
      headers: { accept: "application/json" },
    });
    if (!res.ok) return res.status === 404 ? "offline" : "booting";
    const json = (await res.json().catch(() => null)) as
      | { phase?: string; ready?: boolean }
      | null;
    if (json && (json.ready === true || json.phase === "ready")) return "ready";
    if (json && typeof json.phase === "string") return "booting";
    return "offline";
  } catch (err) {
    return (err as Error)?.name === "AbortError" ? "timeout" : "offline";
  } finally {
    window.clearTimeout(timer);
  }
}

/** 广播「服务正在唤醒」，让 WakeCover 亮出遮罩 */
export function notifyWaking(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(WAKE_EVENT));
}

/** 广播「已就绪」（WakeCover 收场时发出） */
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
      if ((await probeBoot(1800)) === "ready") return true;
      await sleep(POLL_MS);
    }
    return false;
  })().finally(() => {
    readyWait = null;
  });
  return readyWait;
}
