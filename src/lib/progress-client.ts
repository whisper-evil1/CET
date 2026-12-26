/**
 * 站内进度组件总线（客户端）。
 *
 * 所有「需要让用户看到进度」的动作都走同一条事件总线，由 layout 里唯一的
 * PixelProgress 组件统一出画面（像素夜读书桌 + 左→右进度条 + 百分比）：
 *   - boot  ：整页进入时的一次进场进度（约 0.82s，按真实经过时间驱动）
 *   - route ：站内切换板块（点击链接 / router.push），直到新路由提交才收场
 *   - wake  ：容器冷启动唤醒，进度跟服务端 /__boot 的真实阶段+耗时同步
 *   - task  ：登录 / 退出等需要等接口的动作，进度跟响应耗时同步
 *
 * 为什么用事件总线而不是 Context：
 *   NavWatchdog / apiFetch / 登录表单 / 退出按钮都不在同一个 React 子树里
 *   （有些在普通模块或深层客户端组件中），事件总线零依赖、随时可调；
 *   进度组件本身只挂一份，页面切换不会卸载它，进度不会断。
 *
 * 约定：
 *   - startProgress 返回 token；结束时 finishProgress(token) 只收掉自己那一段。
 *   - 多段同时存在（例如切板块时又撞上冷启动唤醒）时进度组件取最大值，
 *     等所有段都结束才走到 100% 并淡出。
 *   - finishProgress 的 Promise 在画面走到 100% 时 resolve（带 450ms 兜底），
 *     登录/退出可以在跳转前 await 它，让用户看到「100%」再进门。
 */
import type { ProgressDetail, ProgressKind } from "./progress-types";

export type { ProgressDetail, ProgressKind } from "./progress-types";

export const PROGRESS_EVENT = "cet:progress";
/** 进度组件走到 100% 时广播（内部用于 resolve finishProgress） */
export const PROGRESS_FULL_EVENT = "cet:progress:full";
/** 入场进度标记：有它就跳过下个文档的 boot 进场（避免连播两遍 0→100） */
export const BOOTED_KEY = "cet:booted";

let seq = 0;
const active = new Map<number, ProgressKind>();

if (typeof window !== "undefined") {
  window.addEventListener(PROGRESS_EVENT, (event) => {
    const d = (event as CustomEvent<ProgressDetail>).detail;
    if (!d) return;
    if (d.action === "start") {
      if (d.token !== undefined && d.kind) active.set(d.token, d.kind);
      return;
    }
    if (d.token !== undefined) {
      active.delete(d.token);
    } else if (d.kind) {
      for (const [token, kind] of active) {
        if (kind === d.kind) active.delete(token);
      }
    } else {
      active.clear();
    }
  });
}

export function startProgress(
  kind: ProgressKind,
  opts: { label?: string; expectedMs?: number } = {},
): number {
  const token = ++seq;
  if (typeof window === "undefined") return token;
  window.dispatchEvent(
    new CustomEvent<ProgressDetail>(PROGRESS_EVENT, {
      detail: {
        action: "start",
        token,
        kind,
        label: opts.label,
        expectedMs: opts.expectedMs,
      },
    }),
  );
  return token;
}

function awaitFull(dispatch: () => void): Promise<void> {
  return new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      window.removeEventListener(PROGRESS_FULL_EVENT, finish);
      resolve();
    };
    window.addEventListener(PROGRESS_FULL_EVENT, finish);
    dispatch();
    // 兜底：进度组件不在（例如首屏尚未挂载）或动画异常时也不让调用方永远等
    window.setTimeout(finish, 450);
  });
}

/** 结束某个 token（不传 token 则结束全部）；Promise 在进度到 100% 时 resolve */
export function finishProgress(token?: number, ok = true): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  const known = token !== undefined ? active.has(token) : active.size > 0;
  const dispatch = () =>
    window.dispatchEvent(
      new CustomEvent<ProgressDetail>(PROGRESS_EVENT, {
        detail: { action: "finish", token, ok },
      }),
    );
  if (!known) {
    dispatch();
    return Promise.resolve();
  }
  return awaitFull(dispatch);
}

/** 结束某一种类的全部会话（路由提交时收掉所有 route 进度） */
export function finishProgressByKind(kind: ProgressKind, ok = true): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  let known = false;
  for (const k of active.values()) {
    if (k === kind) {
      known = true;
      break;
    }
  }
  const dispatch = () =>
    window.dispatchEvent(
      new CustomEvent<ProgressDetail>(PROGRESS_EVENT, {
        detail: { action: "finish", kind, ok },
      }),
    );
  if (!known) {
    // 即便总线里没有记录也派发一次：让进度组件与监听方保持状态一致
    dispatch();
    return Promise.resolve();
  }
  return awaitFull(dispatch);
}

/** 供调用方查询是否有某类进度正在进行（测试/调试用） */
export function hasActiveProgress(kind?: ProgressKind): boolean {
  if (!kind) return active.size > 0;
  for (const k of active.values()) if (k === kind) return true;
  return false;
}

/** 标记「刚走完一段进度」：下个文档不再重播进场动画（与引导页共用同一个 key） */
export function markBooted(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(BOOTED_KEY, String(Date.now()));
  } catch {
    /* 隐私模式可能禁用 sessionStorage，忽略 */
  }
}
