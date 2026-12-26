/** 客户端请求封装：统一解包 { code, message, data }，错误统一抛 ApiError */

import { withSharecode } from "./share-code";
import { notifyWaking, probeBoot, waitUntilReady } from "./wake-client";

export type ApiEnvelope<T> = { code: number; message: string; data: T | null };

export class ApiError extends Error {
  constructor(
    message: string,
    public code: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * 平台拦截专用错误码：sharecode / __wb_rsc 凭证丢失时，平台返回 403 HTML
 * 「链接不完整」页，请求没到应用层。前端要识别这种情况并引导用户回分享链接。
 * 用一个独立的 code 让上层能精确匹配，区别于应用层业务码。
 */
export const PLATFORM_BLOCK_CODE = -1;
/** 请求超时（服务久置休眠 / 网络挂起）专用错误码 */
export const TIMEOUT_CODE = -2;
/** 网络层直接失败（断网、连接被重置）专用错误码 */
export const NETWORK_CODE = -3;
/** 服务正在唤醒（启动器未就绪返回 503）专用错误码 */
export const WAKING_CODE = 503;

/**
 * 默认请求超时。浏览器 fetch 本身没有超时：服务久置休眠时网关会把请求
 * 挂住，不设上限的话按钮会永远停在「处理中」或毫无反应。20 秒足够覆盖
 * 正常的写接口与生成类接口；需要更久的调用可显式传 timeoutMs。
 */
export const REQUEST_TIMEOUT_MS = 20_000;

/** 请求发出多久还没回音，就去问一次 /__boot 是否在冷启动（见 wake-client.ts） */
const WAKE_PROBE_AFTER_MS = 500;

/**
 * 检测到平台拦截时，除了抛错，还广播一个全局事件，让 ShareCodeSync 组件
 * 有机会自动把页面跳回带 sharecode 的入口链接，而不是停在错误提示上。
 */
function notifyPlatformBlock() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("cet:platform-block"));
}

export async function apiFetch<T>(
  input: string,
  init?: RequestInit & { timeoutMs?: number },
): Promise<T> {
  // 1. 给相对路径自动补 sharecode 参数，作为 __wb_rsc cookie 丢失时的兜底通道
  const url = withSharecode(input);

  const { timeoutMs = REQUEST_TIMEOUT_MS, signal: outerSignal, ...rest } = init ?? {};

  // FormData 必须由浏览器自己设 Content-Type 并带 boundary；手动写 application/json
  // 会丢掉 boundary，导致 multipart 上传解析失败（拍照搜题走这条路）。
  const isForm = typeof FormData !== "undefined" && rest.body instanceof FormData;
  const headers = {
    ...(rest.body && !isForm ? { "Content-Type": "application/json" } : {}),
    ...(rest.headers ?? {}),
  };

  /**
   * 发一次请求（含超时 / 外部取消 / 冷启动探测）。
   *
   * 冷启动探测：服务容器闲置被平台回收后，首个请求要在原地唤醒容器，
   * 网关或启动器会把请求挂住几秒。这里在 500ms 还没回音时探一下 /__boot，
   * 未就绪就广播「唤醒中」让全屏 WakeCover 亮起 —— 用户看到的是像素书桌
   * 而不是词卡里一直闪的骨架/像卡死的按钮。探测只做一次、不阻断、不改写请求；
   * 正常慢接口（AI 生成等）探到 ready 就什么都不做。
   */
  const sendOnce = async (): Promise<Response> => {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const onOuterAbort = () => controller.abort();
    if (outerSignal) {
      if (outerSignal.aborted) controller.abort();
      else outerSignal.addEventListener("abort", onOuterAbort, { once: true });
    }

    let settled = false;
    const probeTimer = setTimeout(() => {
      if (settled) return;
      void probeBoot(1800).then((state) => {
        if (!settled && (state === "booting" || state === "timeout")) notifyWaking();
      });
    }, WAKE_PROBE_AFTER_MS);

    try {
      return await fetch(url, {
        ...rest,
        signal: controller.signal,
        headers,
      });
    } catch (err) {
      if (timedOut) {
        throw new ApiError("服务响应超时，请稍后再试", TIMEOUT_CODE);
      }
      if ((err as Error)?.name === "AbortError") throw err;
      throw new ApiError("网络不太稳定，请检查网络后重试", NETWORK_CODE);
    } finally {
      settled = true;
      clearTimeout(timer);
      clearTimeout(probeTimer);
      if (outerSignal) outerSignal.removeEventListener("abort", onOuterAbort);
    }
  };

  let response = await sendOnce();

  /**
   * 启动器未就绪（server.cjs 在进入 Next 之前回的 503 JSON / 引导页，带 x-boot-state）：
   * 亮遮罩，等服务就绪后自动重发一次。业务代码还没被执行过，重发不会产生重复写入；
   * 等超时或重发仍失败，就把响应交给下面原本的错误处理路径。
   */
  if (response.headers.get("x-boot-state")) {
    try {
      await response.body?.cancel();
    } catch {
      /* 流已关闭也无妨 */
    }
    notifyWaking();
    if (await waitUntilReady()) {
      response = await sendOnce();
    }
  }

  // 2. HTML 响应只可能来自网关/启动器，不可能是业务接口。
  //    - 引导页（服务唤醒中）：不能当成平台拦截，否则会把用户整页拽回首页；
  //    - 403「链接不完整」或软 200 拦截页：广播事件，让 ShareCodeSync 重新种 cookie。
  const contentType = response.headers.get("content-type");
  if (/text\/html/i.test(contentType ?? "")) {
    let bodyText = "";
    try {
      bodyText = await response.text();
    } catch {
      /* 读不到正文就按状态码兜底 */
    }
    const isBootPage =
      response.headers.get("x-boot-state") !== null ||
      /正在启动\s*·\s*阅栈 AI|id="boot-veil"/.test(bodyText);
    if (isBootPage) {
      throw new ApiError("服务正在唤醒，请稍候再试", WAKING_CODE);
    }
    if (response.status === 403 || response.ok) {
      notifyPlatformBlock();
      throw new ApiError(
        "访问分享链接的凭证已失效，正在为你重新打开…",
        PLATFORM_BLOCK_CODE,
      );
    }
    throw new ApiError(`请求失败（HTTP ${response.status}）`, response.status);
  }

  let envelope: ApiEnvelope<T> | null = null;
  try {
    envelope = (await response.json()) as ApiEnvelope<T>;
  } catch {
    envelope = null;
  }

  // 3. 应用层返回了非 JSON（理论上不该发生，但网关偶发 5xx 也会走到这）
  if (!response.ok || !envelope || envelope.code !== 0) {
    const message =
      envelope?.message ??
      (response.status === 401 ? "请先登录" : `请求失败（HTTP ${response.status}）`);
    throw new ApiError(message, envelope?.code ?? response.status);
  }

  return envelope.data as T;
}

export const postJson = <T,>(url: string, body: unknown, init?: { timeoutMs?: number }) =>
  apiFetch<T>(url, { method: "POST", body: JSON.stringify(body), ...init });

export const patchJson = <T,>(url: string, body: unknown) =>
  apiFetch<T>(url, { method: "PATCH", body: JSON.stringify(body) });

export const del = <T,>(url: string) => apiFetch<T>(url, { method: "DELETE" });

/** DELETE with JSON body（按 word 删除生词用） */
export const delJson = <T,>(url: string, body: unknown) =>
  apiFetch<T>(url, { method: "DELETE", body: JSON.stringify(body) });

/** SWR fetcher */
export const swrFetcher = <T,>(url: string) => apiFetch<T>(url);
