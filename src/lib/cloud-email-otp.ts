import { CLOUD_PUBLIC_CONFIG } from "./cloud-config";

/**
 * 真实邮箱验证码：走 WorkBuddy 云认证的发码 / 验码接口。
 *
 * 为什么不用自建 SMTP / Resend：
 *   项目里没有任何邮件服务密钥（没配 RESEND_API_KEY，也没有 SMTP 账号），
 *   而云服务本身就带邮箱验证码能力 —— 发信方是 cloudbase_noreply@tencent.com，
 *   实测能真的投递到 QQ / 163 / 临时邮箱，验码接口也会返回一次性
 *   verification_token。用它不需要再多一份密钥，也不用把验证码显示在页面上。
 *
 * 调用位置在 Next.js 服务端（Route Handler），不在浏览器：
 *   - 浏览器直接打云接口需要当前发布域名在云端 Origin 白名单里；
 *   - 服务端用云实例自己的 Origin 直连，换发布域名也不会被拒。
 *
 * 发码一次性：同一 verificationId 验成功后记入内存已用表，防止重复提交；
 * 真正防重放的主力仍是云端的一次性验证码（5 分钟过期）。
 */

const ENDPOINT = CLOUD_PUBLIC_CONFIG.endpoint.replace(/\/+$/, "");
const ORIGIN = (() => {
  try {
    return new URL(ENDPOINT).origin;
  } catch {
    return ENDPOINT;
  }
})();
const TIMEOUT_MS = 10_000;

type CloudBody = {
  verification_id?: string;
  verification_token?: string;
  code?: string;
  error?: string;
  error_description?: string;
  message?: string;
};

async function postCloud(path: string, payload: unknown): Promise<{ status: number; body: CloudBody }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${ENDPOINT}/.cloud/auth${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-wb-webapp-access-key": CLOUD_PUBLIC_CONFIG.publishableKey,
        Origin: ORIGIN,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
      cache: "no-store",
    });
    const text = await response.text();
    let body: CloudBody = {};
    try {
      body = JSON.parse(text) as CloudBody;
    } catch {
      body = { message: text.slice(0, 200) };
    }
    return { status: response.status, body };
  } finally {
    clearTimeout(timer);
  }
}

function detailOf(body: CloudBody): string {
  return [body.code ?? "", body.error ?? "", body.error_description ?? body.message ?? ""]
    .join(" ")
    .trim();
}

export type SendCloudCodeResult =
  | { ok: true; verificationId: string }
  | { ok: false; message: string };

/** 发一枚 6 位邮箱验证码。成功返回云端 verificationId，验码时要带回来。 */
export async function sendCloudEmailCode(email: string): Promise<SendCloudCodeResult> {
  try {
    const { status, body } = await postCloud("/v1/verification", { email, usage: "email" });
    if (status >= 200 && status < 300 && typeof body.verification_id === "string" && body.verification_id) {
      return { ok: true, verificationId: body.verification_id };
    }
    const detail = detailOf(body);
    console.error(`[mail] 云端发码失败（${email}）：HTTP ${status} ${detail.slice(0, 300)}`);
    if (status === 429 || /RESOURCE_EXHAUSTED|TOO_MANY|RATE_LIMIT|frequen/i.test(detail)) {
      return { ok: false, message: "发送太频繁了，请稍后再试" };
    }
    return { ok: false, message: "验证码发送失败，请稍后重试" };
  } catch (error) {
    console.error(`[mail] 云端发码异常（${email}）：`, error instanceof Error ? error.message : error);
    return { ok: false, message: "验证码发送失败，请稍后重试" };
  }
}

export type VerifyCloudCodeResult = { ok: true } | { ok: false; message: string };

/** 已验过的 verificationId：同一封验证码只认一次，避免重复提交被云端接受两次 */
const usedStore = globalThis as unknown as { __cetUsedCloudVerifications?: Map<string, number> };
const usedVerifications = (usedStore.__cetUsedCloudVerifications ??= new Map<string, number>());

/** 校验用户填的 6 位码。成功即证明对方能收这个邮箱的信。 */
export async function verifyCloudEmailCode(
  verificationId: string,
  code: string,
): Promise<VerifyCloudCodeResult> {
  const now = Date.now();
  for (const [id, expiresAt] of usedVerifications) {
    if (expiresAt <= now) usedVerifications.delete(id);
  }
  if (usedVerifications.has(verificationId)) {
    return { ok: false, message: "验证码已过期，请重新发送" };
  }

  try {
    const { status, body } = await postCloud("/v1/verification/verify", {
      verification_id: verificationId,
      verification_code: code,
    });
    if (status >= 200 && status < 300 && typeof body.verification_token === "string" && body.verification_token) {
      usedVerifications.set(verificationId, now + 10 * 60_000);
      return { ok: true };
    }
    const detail = detailOf(body);
    console.error(`[mail] 云端验码失败：HTTP ${status} ${detail.slice(0, 300)}`);
    if (
      status === 400 ||
      /INVALID_ARGUMENT|NOT_FOUND|FAILED_PRECONDITION|EXPIRED|does not match|invalid/i.test(detail)
    ) {
      return { ok: false, message: "验证码不对或已过期，请重新发送" };
    }
    if (status === 429 || /RESOURCE_EXHAUSTED|TOO_MANY|RATE_LIMIT/i.test(detail)) {
      return { ok: false, message: "发送太频繁了，请稍后再试" };
    }
    return { ok: false, message: "验证码校验失败，请稍后重试" };
  } catch (error) {
    console.error("[mail] 云端验码异常：", error instanceof Error ? error.message : error);
    return { ok: false, message: "验证码校验失败，请稍后重试" };
  }
}
