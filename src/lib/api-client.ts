/** 客户端请求封装：统一解包 { code, message, data }，错误统一抛 ApiError */

import { withSharecode } from "./share-code";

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

  // FormData 必须由浏览器自己设 Content-Type 并带 boundary；手动写 application/json
  // 会丢掉 boundary，导致 multipart 上传解析失败（拍照搜题走这条路）。
  const isForm = typeof FormData !== "undefined" && rest.body instanceof FormData;

  let response: Response;
  try {
    response = await fetch(url, {
      ...rest,
      signal: controller.signal,
      headers: {
        ...(rest.body && !isForm ? { "Content-Type": "application/json" } : {}),
        ...(rest.headers ?? {}),
      },
    });
  } catch (err) {
    if (timedOut) {
      throw new ApiError("服务响应超时，请稍后再试", TIMEOUT_CODE);
    }
    if ((err as Error)?.name === "AbortError") throw err;
    throw new ApiError("网络不太稳定，请检查网络后重试", NETWORK_CODE);
  } finally {
    clearTimeout(timer);
    if (outerSignal) outerSignal.removeEventListener("abort", onOuterAbort);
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
