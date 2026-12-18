import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { fail, ok, parseBody, withApi } from "@/lib/api-helpers";
import { rateLimit } from "@/lib/rate-limit";
import { checkEmail } from "@/lib/email-rules";
import { sendCloudEmailCode } from "@/lib/cloud-email-otp";

/**
 * POST /api/auth/email-code
 *
 * 发一枚 6 位邮箱验证码。登录、注册、重置密码共用这个接口，用 purpose 区分：
 *   - purpose=register：邮箱必须**没注册过**，否则提示去登录（省得用户白等一封码）
 *   - purpose=login   ：邮箱必须**注册过**，否则提示先注册
 *   - purpose=reset   ：邮箱必须**注册过** —— 重置密码的前提是有账号可改。
 *                       不存在时同样直接回 404，而不是发一封「改不了任何东西」的码
 *                       让人白等五分钟。
 *
 * 这一层只做「该不该发」，不判断密码对不对 —— 密码是登录接口的事，
 * 两件事混在一起，报错文案就会含糊（用户分不清是码错了还是密码错了）。
 * 重置也一样：本接口不碰 User.password，改密码只在 /api/auth/reset-password。
 */

const schema = z.object({
  email: z.string().trim().min(1).max(120),
  purpose: z.enum(["login", "register", "reset"]),
});

export const POST = withApi(async (request: Request) => {
  const ip = request.headers.get("x-forwarded-for") ?? "local";
  // 单 IP 一分钟最多 10 次：正常用户点不到这个数，脚本刷信会被拦在这里
  if (!rateLimit(`email-code:${ip}`, { windowMs: 60_000, max: 10 }).allowed) {
    return fail(4029, "发送太频繁了，请一分钟后再试", 429);
  }

  const body = await parseBody(request, schema);

  // 格式先拦一道：不合法就别浪费一次发信，也别让用户等 60 秒冷却
  const checked = checkEmail(body.email);
  if (!checked.ok) return fail(4000, checked.message);

  const existing = await prisma.user.findUnique({ where: { email: checked.email } });

  if (body.purpose === "register" && existing) {
    return fail(4009, "这个邮箱已经注册过了，直接登录吧", 409);
  }
  /*
   * 重置密码走「邮箱必须存在」这一支。文案不能和登录那条共用：
   * 从重置页过来的人如果被告知「还没注册过，先去注册一个」，会以为自己的账号没了。
   */
  if (body.purpose === "login" && !existing) {
    return fail(4004, "这个邮箱还没注册过，先去注册一个", 404);
  }
  if (body.purpose === "reset" && !existing) {
    return fail(
      4004,
      "这个邮箱下没有账号，先确认是不是注册时用的那个邮箱；确实没注册过就先注册一个",
      404,
    );
  }

  // 真发信：走云认证的邮箱验证码接口（发信方 cloudbase_noreply@tencent.com）。
  // 不再把验证码回显到页面上 —— 收不到信就直接报错，让人重试或换邮箱。
  const sent = await sendCloudEmailCode(checked.email);
  if (!sent.ok) {
    return fail(4029, sent.message, sent.message.startsWith("发送太频繁了") ? 429 : 400);
  }

  return ok({
    email: checked.email,
    purpose: body.purpose,
    delivered: true,
    channel: "email",
    verificationId: sent.verificationId,
    ttlSec: 300,
    resendAfterSec: 60,
  });
});
