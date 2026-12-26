/**
 * 本地冷启动回归：验证 server.cjs 接入补库后，启动链路仍然正常。
 *
 * 为什么单独测这一项：
 *   上一轮在 Windows 上撞到 `spawn EINVAL`（npm.cmd 不能裸 spawn），
 *   表现是「db push 失败 → 后续补库、补管理员全部静默跳过」，
 *   日志里只有一行不起眼的「不阻塞启动」，很容易被当成正常。
 *   所以这里必须看两件事：服务真能起来，且补库那一步真的执行到了。
 *
 * 用一个独立的空运行库（CET_DB_URL 指向临时文件），避免动到本地真实数据；
 * 空库正好等价于「线上那台只有 2 套示例卷」的形态。
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const TMP = path.join(ROOT, ".local-test", "boot-regress.db");
const PORT = 3720;

fs.mkdirSync(path.dirname(TMP), { recursive: true });
fs.rmSync(TMP, { force: true });
for (const s of ["-wal", "-shm"]) fs.rmSync(TMP + s, { force: true });
// 起点必须是「线上那台的真实现状」：库里有用户数据，但题库只剩 2 套示例卷。
// 直接拷 bootstrap 是不行的——那份本来就是 68 套，补库无事可做，
// 测出来「待补 0」会让人误判成通过。
fs.copyFileSync(path.join(ROOT, "prisma", "bootstrap.db"), TMP);

const { PrismaClient } = await import("@prisma/client");
const prep = new PrismaClient({ datasources: { db: { url: `file:${TMP}` } } });
const KEEP = ["paper-cet4-2024-12", "paper-cet6-2024-06"];
const drop = await prep.paper.findMany({ where: { id: { notIn: KEEP } }, select: { id: true } });
for (const d of drop) await prep.paper.delete({ where: { id: d.id } });
await prep.paper.updateMany({ where: { id: { in: KEEP } }, data: { hidden: false } });
const before = {
  papers: await prep.paper.count(),
  visible: await prep.paper.count({ where: { hidden: false } }),
  users: await prep.user.count(),
  answers: await prep.answer.count(),
  vocab: await prep.vocabWord.count(),
};
await prep.$disconnect();

const env = {
  ...process.env,
  PORT: String(PORT),
  CET_DB_URL: `file:${TMP}`,
  NODE_ENV: "production",
};

const child = spawn(process.execPath, ["server.cjs"], {
  cwd: ROOT,
  env,
  stdio: ["ignore", "pipe", "pipe"],
});

let out = "";
child.stdout.on("data", (c) => { out += c.toString(); });
child.stderr.on("data", (c) => { out += c.toString(); });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LIMIT = 180_000;
const t0 = Date.now();
let ready = false;

while (Date.now() - t0 < LIMIT) {
  await sleep(2000);
  if (out.includes("服务就绪")) { ready = true; break; }
  if (child.exitCode !== null) break;
}

// 补库已挪到 ready 之后的后台维护里异步跑：轮询接口等它补完（最多 40s），
// 不再用固定 sleep 赌机器快慢。
let papers = null;
const pollT0 = Date.now();
while (Date.now() - pollT0 < 120_000) {
  await sleep(500);
  try {
    const r = await fetch(`http://127.0.0.1:${PORT}/api/papers`, {
      headers: { accept: "application/json" },
    });
    const ct = r.headers.get("content-type") || "";
    if (ct.includes("json")) {
      const j = await r.json();
      papers = Array.isArray(j?.data) ? j.data.length : null;
      if (papers === 66) break;
    }
  } catch (e) {
    papers = `ERR ${e.message}`;
  }
}

try { child.kill("SIGKILL"); } catch {}

// 启动跑完后，直接查库确认：题库补齐、用户数据一条没少
const { PrismaClient: P2 } = await import("@prisma/client");
const after = new P2({ datasources: { db: { url: `file:${TMP}` } } });
const post = {
  papers: await after.paper.count(),
  visible: await after.paper.count({ where: { hidden: false } }),
  users: await after.user.count(),
  answers: await after.answer.count(),
  vocab: await after.vocabWord.count(),
};
await after.$disconnect();

const backfillLog = out.split("\n").filter((l) => /backfill-papers|补库|题库/.test(l));
const eagain = /EINVAL|ENOENT/.test(out);

// 判据：补库真跑了、试卷从 2 补到 68（可见 66，示例卷被隐藏）、用户数据完全不变
const userDataIntact = post.users === before.users && post.answers === before.answers && post.vocab === before.vocab;
const pass = ready && papers === 66 && post.visible === 66 && userDataIntact && /\[backfill-papers\]/.test(out);

console.log(JSON.stringify({
  ok: pass,
  ready,
  apiPapers: papers,
  before,
  after: post,
  userDataIntact,
  backfillRan: /\[backfill-papers\]/.test(out),
  backfillLog,
  spawnErrors: eagain ? out.split("\n").filter((l) => /EINVAL|ENOENT/.test(l)) : [],
  tail: out.split("\n").slice(-12),
}, null, 1));

process.exit(pass ? 0 : 1);