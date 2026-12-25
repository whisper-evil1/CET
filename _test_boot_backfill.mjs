/**
 * 临时验证：server.cjs 启动时是否自动执行 scripts/backfill-login-days.mjs 并幂等。
 * 用副本库（先手动 db push 出 LoginDay 表，模拟 Linux 线上 db push 正常的场景）起真实 server.cjs。
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { PrismaClient } = require("@prisma/client");

const PORT = 4082;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = path.join(process.cwd(), ".tmp-boot");
fs.rmSync(TMP, { recursive: true, force: true });
fs.mkdirSync(TMP, { recursive: true });
const DB_FILE = path.join(TMP, "boot.db");
fs.copyFileSync(path.join(os.homedir(), ".cet-data", "cet.db"), DB_FILE);
const DB_URL = `file:${DB_FILE.replace(/\\/g, "/")}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const push = spawnSync(process.platform === "win32" ? "npx.cmd" : "npx", ["prisma", "db", "push", "--skip-generate"], {
  env: { ...process.env, DATABASE_URL: DB_URL },
  encoding: "utf8",
  shell: process.platform === "win32",
});
if (push.status !== 0) throw new Error("db push failed: " + (push.stderr || push.stdout).slice(-300));

const TZ_MS = 8 * 3600 * 1000;
const todayIdx = Math.floor((Date.now() + TZ_MS) / 86400000);
const keyOfOff = (off) => new Date((todayIdx - off) * 86400000).toISOString().slice(0, 10);
const atLocal = (idx, h, m = 0) => new Date(idx * 86400000 - TZ_MS + h * 3600000 + m * 60000);

const prisma = new PrismaClient({ datasources: { db: { url: DB_URL } } });
// 清空副本库里的其他用户（级联清掉其记录），让启动回填的摘要只剩本夹具用户，断言才可确定
await prisma.user.deleteMany({});
await prisma.user.create({ data: { id: "user-boot", email: "boot@test.local", password: "x", createdAt: atLocal(todayIdx - 8, 9, 0) } });
const qs = await prisma.question.findMany({ take: 2, select: { id: true }, orderBy: { id: "asc" } });
if (qs.length < 2) throw new Error("题目不足");
// 昨天、三天前各一条作答；提前写一行「前天」已有记录（脚本必须保留） ；注册日 = 8 天前
await prisma.answer.create({ data: { userId: "user-boot", questionId: qs[0].id, choice: "A", isCorrect: true, createdAt: atLocal(todayIdx - 1, 0, 20) } });
await prisma.answer.create({ data: { userId: "user-boot", questionId: qs[1].id, choice: "A", isCorrect: true, createdAt: atLocal(todayIdx - 3, 20, 0) } });
await prisma.loginDay.create({ data: { userId: "user-boot", day: keyOfOff(2) } });
await prisma.$disconnect();

async function bootOnce(label) {
  const child = spawn(process.execPath, ["server.cjs"], {
    env: { ...process.env, PORT: String(PORT), CET_DB_URL: DB_URL },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  child.stdout.on("data", (d) => (log += d));
  child.stderr.on("data", (d) => (log += d));
  let ready = false;
  for (let i = 0; i < 900; i++) {
    try {
      const r = await fetch(BASE + "/__boot", { signal: AbortSignal.timeout(500) });
      const j = await r.json();
      if (j.ready) { ready = true; break; }
      if (j.phase === "error") break;
    } catch {}
    await sleep(100);
  }
  await sleep(300);
  try { child.kill(); } catch {}
  await sleep(500);
  const lines = log.split(/\r?\n/).filter((l) => /backfill-login-days|登录日补记|backfill login days/.test(l));
  console.log(`[${label}] ready=${ready} lines=${JSON.stringify(lines)}`);
  return { ready, log, lines };
}

try {
  const r1 = await bootOnce("boot1");
  const probe = new PrismaClient({ datasources: { db: { url: DB_URL } } });
  const rows1 = await probe.loginDay.findMany({ where: { userId: "user-boot" }, select: { day: true }, orderBy: { day: "desc" } });
  const days1 = rows1.map((r) => r.day);
  const expect = [8, 3, 2, 1].map(keyOfOff).sort().reverse();
  console.log("boot1 days:", JSON.stringify(days1), "expect:", JSON.stringify(expect));

  await sleep(1500);
  const r2 = await bootOnce("boot2");
  const rows2 = await probe.loginDay.findMany({ where: { userId: "user-boot" }, select: { day: true }, orderBy: { day: "desc" } });
  await probe.$disconnect();
  const days2 = rows2.map((r) => r.day);

  const checks = [
    ["boot1 ready", r1.ready],
    ["boot1 启动日志出现 backfill-login-days 且补记 3 行", r1.lines.some((l) => /backfill-login-days.*补记 3 行（涉及 1 人）/.test(l))],
    ["boot1 后 LoginDay = 注册日 + 昨天 + 前天(已有) + 三天前", JSON.stringify(days1) === JSON.stringify(expect)],
    ["boot2 ready 且幂等：补记 0 行", r2.ready && r2.lines.some((l) => /backfill-login-days.*补记 0 行/.test(l))],
    ["boot2 后 LoginDay 不变", JSON.stringify(days2) === JSON.stringify(days1)],
  ];
  let bad = 0;
  for (const [name, ok] of checks) {
    console.log(ok ? "PASS" : "FAIL", name);
    if (!ok) bad++;
  }
  if (bad) { console.log("---- boot1 log tail ----\n" + r1.log.slice(-1200)); }
  process.exitCode = bad ? 1 : 0;
} finally {
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {}
}
