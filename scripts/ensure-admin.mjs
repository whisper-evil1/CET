/**
 * 启动时补建管理员账号（幂等）。
 *
 * 为什么需要这一步：
 *   线上库在容器自己的持久目录里，和本地 dev.db 是两份数据。
 *   在本地用 npm run admin:create 建的账号，发布时不会跟上去——
 *   于是 ADMIN_EMAILS 里有邮箱、库里却没有这行，登录直接被拒。
 *
 * 规则（刻意做得很窄）：
 *   1. 只处理一个邮箱：ADMIN_BOOTSTRAP_EMAIL，没配就取 ADMIN_EMAILS 的第一项；
 *   2. 账号已存在就**什么都不做**，绝不重置线上管理员的密码；
 *   3. 没有 ADMIN_BOOTSTRAP_PASSWORD 就跳过，宁可后台进不去，也不建空口令账号；
 *   4. 只写 User 一行，不碰任何业务数据。
 *
 * 首次登录后请在「我的 → 账号安全」改掉这个口令，或直接删掉 .env 里这两项。
 */
import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

/** 极简 .env 读取：只补 process.env 里还没有的键，不覆盖平台注入的环境变量 */
function loadEnvFile(file = ".env") {
  const full = path.resolve(file);
  if (!fs.existsSync(full)) return;
  const text = fs.readFileSync(full, "utf8");
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    if (process.env[key] !== undefined) continue;
    let value = line.slice(eq + 1).trim();
    if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    else if (value.startsWith("'") && value.endsWith("'")) value = value.slice(1, -1);
    process.env[key] = value;
  }
}

loadEnvFile();

const email =
  (process.env.ADMIN_BOOTSTRAP_EMAIL ?? "").trim().toLowerCase() ||
  (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s.includes("@") && !s.endsWith("@phone.local"))[0] ||
  "";

const password = process.env.ADMIN_BOOTSTRAP_PASSWORD ?? "";

if (!email || password.length < 6) {
  // 静默跳过是刻意的：没配就不是错误，不该让启动日志出现红色告警
  process.exit(0);
}

const prisma = new PrismaClient();

async function main() {
  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) {
    console.log(`[ensure-admin] ${email} 已存在，跳过`);
    return;
  }

  const hash = await bcrypt.hash(password, 10);
  const user = await prisma.user.create({
    data: { email, password: hash, passwordSet: true, name: "管理员" },
    select: { id: true },
  });
  console.log(`[ensure-admin] 已补建管理员 ${email}（uid ${user.id}）`);
}

main()
  .catch((error) => {
    // 补建失败不阻塞启动：服务能跑比后台能进更重要
    console.error(`[ensure-admin] 失败：${error instanceof Error ? error.message : error}`);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
