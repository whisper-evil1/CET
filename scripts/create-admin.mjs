/**
 * 创建 / 重置一个管理员账号。
 *
 * 用法：
 *   node --env-file=.env scripts/create-admin.mjs <邮箱> <密码> [昵称]
 *   node --env-file=.env scripts/create-admin.mjs            # 用下面的默认值
 *
 * 说明：
 *   1. 账号存在则只重置密码与昵称，不动他的作答、生词、收藏——避免「重建管理员」把数据洗掉。
 *   2. 脚本本身不授予权限。后台权限由 .env 的 ADMIN_EMAILS 决定，
 *      所以脚本最后会打印一行「请确认白名单里包含这个邮箱」。
 *   3. 密码用 bcrypt(10) 存储，与站内注册、登录校验同一套，不引入第二种哈希格式。
 */
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";

const DEFAULT_EMAIL = "admin@cet.local";

/**
 * 不传密码就现场生成一个。
 * 不在源码里写死默认口令：那等于把后台钥匙挂在仓库里，
 * 而且任何人 clone 下来都能直接登进线上后台。
 */
function generatePassword() {
  // 去掉易混淆字符（0/O、1/l/I），方便手抄；长度 16 足够抗暴力
  const alphabet = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(16);
  let out = "";
  for (let i = 0; i < 16; i += 1) out += alphabet[bytes[i] % alphabet.length];
  return `${out.slice(0, 4)}-${out.slice(4, 8)}-${out.slice(8, 12)}-${out.slice(12)}`;
}

const email = (process.argv[2] ?? DEFAULT_EMAIL).trim().toLowerCase();
const generated = !process.argv[3];
const password = process.argv[3] ?? generatePassword();
const name = (process.argv[4] ?? "管理员").trim();

if (password.length < 6 || password.length > 64) {
  console.error("密码长度需在 6~64 之间（与登录校验保持一致）");
  process.exit(1);
}

const prisma = new PrismaClient();

async function main() {
  const hash = await bcrypt.hash(password, 10);

  const before = await prisma.user.findUnique({ where: { email } });

  const user = await prisma.user.upsert({
    where: { email },
    update: { password: hash, passwordSet: true, name },
    create: { email, password: hash, passwordSet: true, name },
  });

  const admins = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  console.log("─".repeat(52));
  console.log(`${before ? "已重置密码" : "已创建账号"}${generated ? "（密码为本次随机生成）" : ""}`);
  console.log(`  邮箱：${user.email}`);
  console.log(`  密码：${password}`);
  console.log(`  昵称：${user.name}`);
  console.log(`  uid ：${user.id}`);
  console.log("─".repeat(52));

  if (!admins.includes(user.email)) {
    console.log(`⚠ 注意：.env 的 ADMIN_EMAILS 里还没有 ${user.email}`);
    console.log(`  加上后才会被 /admin 放行，例如：`);
    console.log(`  ADMIN_EMAILS="${[...admins, user.email].join(",")}"`);
  } else {
    console.log(`✓ 已在 ADMIN_EMAILS 白名单内，可直接登录 /admin`);
  }
  console.log(`登录地址：/login  →  登录后访问 /admin`);
}

main()
  .catch((error) => {
    console.error("创建失败：", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
