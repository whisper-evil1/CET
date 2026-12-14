import bcrypt from "bcryptjs";
import { z } from "zod";
import { getAdminIdentity } from "@/lib/admin";
import { prisma } from "@/lib/prisma";
import { saveAccountToVault } from "@/lib/account-vault";
import { Errors, ok, parseBody, withApi } from "@/lib/api-helpers";
import { rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * 管理员给指定学生重置密码。
 *
 * 边界（重要，别放宽）：
 *   1. **不返回任何明文**。库里存的是 bcrypt 摘要，系统本身也读不出原密码 ——
 *      这是单向哈希的意义，不是实现偷懒。管理员能做的是「换一个新密码」，
 *      不是「看到旧密码」。所以这个接口返回的是新密码，而且只回一次。
 *   2. 不写进任何日志。返回值走响应体，服务端不落盘、不回显到控制台。
 *   3. 管理员不能重置自己 —— 自己的密码该走「账号安全」的自助流程，
 *      那条路会验旧密码并同步云端镜像与保险库；从这里改会绕过这些。
 *   4. 每次调用都限流，避免拿它当批量改密码的脚本用。
 *
 * 为什么不发「一次性验证码让学生自己改」：
 *   这站没有邮件通道（email-code 是走云服务的，学生可能没绑手机/邮箱可达）。
 *   管理员直接设一个临时口令当面告知，是部署在内网/教学场景下唯一可靠的路径。
 *   代价是管理员知道这个临时口令 —— 所以响应文案要明确提示学生登录后自行改掉。
 */

const schema = z.object({
  userId: z.string().min(1, "请指定用户"),
});

/**
 * 生成临时密码：字母+数字，避开容易看错的 0/O/1/l/I。
 * 长度 10，配合 bcrypt cost 10，暴力破解成本足够高。
 */
const ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
function tempPassword(len = 10): string {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < len; i += 1) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}

export const POST = withApi(async (request: Request) => {
  const admin = await getAdminIdentity();
  if (!admin) return Errors.forbidden();

  if (!rateLimit(`admin-pwd:${admin.userId}`, { windowMs: 60_000, max: 20 }).allowed) {
    return Errors.tooMany("操作太频繁了，请稍后再试");
  }

  const body = await parseBody(request, schema);

  if (body.userId === admin.userId) {
    return Errors.badRequest("自己的密码请到「我的 → 账号安全」修改");
  }

  const target = await prisma.user.findUnique({
    where: { id: body.userId },
    select: { id: true, email: true, name: true },
  });
  if (!target) return Errors.notFound("用户");

  // 不给另一个管理员重置：管理员之间互相改密码会让「谁有后台权限」变得不可追溯
  const ADMIN_ONLY = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (ADMIN_ONLY.includes((target.email ?? "").toLowerCase())) {
    return Errors.badRequest("不能在这里重置其他管理员的密码");
  }

  const plain = tempPassword(10);
  const hashed = await bcrypt.hash(plain, 10);

  const updated = await prisma.user.update({
    where: { id: target.id },
    data: { password: hashed, passwordSet: true },
  });

  /*
   * 必须同步保险库，否则这次重置会被下一次登录**原样撤销**。
   *
   * 链条：登录时本地密码对不上 → auth.ts 的 authorize 去保险库捞一份旧凭据
   * （restoreAccountWithPassword）→ 旧摘要校验通过 → 把本地密码改回旧哈希
   * （auth.ts「以保险库这份为准」那段）→ 学生用旧密码照样能进，临时密码反而失效。
   *
   * 也就是说，只改本地库等于没改。备过案的账号（改过密码、注册过的）尤其明显。
   * force: true 同样不能省 —— 进程内 saved 集合会把同一次运行里写过的 key 挡掉。
   *
   * 失败不阻塞：保险库是旁路，写不进去时本地库已经换了新密码，功能仍然成立。
   */
  const vaulted = await saveAccountToVault(
    {
      userId: updated.id,
      email: updated.email,
      phone: updated.phone,
      name: updated.name,
      passwordHash: hashed,
    },
    { force: true },
  );

  // 只回这一次，前端展示完就别再持有
  return ok(
    {
      userId: target.id,
      email: target.email,
      temporaryPassword: plain,
      /** 旧密码是否已彻底失效的旁证：false 表示保险库没写进去，旧凭据仍可能把账号恢复回去 */
      vaultReady: vaulted,
    },
    "已重置，请把临时密码当面告知学生，并提醒他登录后立刻改掉",
  );
});