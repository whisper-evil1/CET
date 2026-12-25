/**
 * 历史登录日回填（scripts/backfill-login-days.mjs）集成测试：
 * 用一份临时 SQLite 库（prisma db push 建结构）种真实历史记录，跑脚本后核对 LoginDay：
 *  1. 注册日 / 签到日 / 作答日 / 每日一练 / 评论 / 生词 / 复习 / 收藏 / 创作 都折算成 UTC+8 自然日写入；
 *  2. UTC+8 日界正确：本地 00:30（UTC 前一天 16:30）与本地 23:50 都归到本地当天，且同一天只落一行；
 *  3. 非日期格式的签到日、晚于今天的记录都丢弃；
 *  4. 已有 LoginDay 行（哪怕历史里推不出来）原样保留，不删不改，也不重复插入；
 *  5. 今天刚注册的账号只补今天一行；重复执行幂等（第二次补 0 行）；
 *  6. 纯函数口径一致：回填出的日集合用 calcLoginStreak 算出的连续天数 = 11（offset 0..10 连满）；
 *  7. LoginDay 表不存在时脚本非零退出、不崩溃（server.cjs 只记日志跳过，不阻塞启动）。
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { calcLoginStreak, loginDayKey } from "./src/lib/login-streak-core.ts";

const require = createRequire(import.meta.url);
const { PrismaClient } = require("@prisma/client");

const TMP = path.join(process.cwd(), ".tmp-backfill");
fs.rmSync(TMP, { recursive: true, force: true });
fs.mkdirSync(TMP, { recursive: true });
const DB_URL = `file:${path.join(TMP, "test.db").replace(/\\/g, "/")}`;

const push = spawnSync(process.platform === "win32" ? "npx.cmd" : "npx", ["prisma", "db", "push", "--skip-generate"], {
  env: { ...process.env, DATABASE_URL: DB_URL },
  encoding: "utf8",
  shell: process.platform === "win32",
});
if (push.status !== 0) {
  console.error("prisma db push 失败:", (push.stderr || push.stdout || "").slice(-500));
  process.exit(1);
}

const TZ_MS = 8 * 3600 * 1000;
const todayIdx = Math.floor((Date.now() + TZ_MS) / 86400000);
const keyOfIdx = (idx) => new Date(idx * 86400000).toISOString().slice(0, 10);
const keyOfOff = (off) => keyOfIdx(todayIdx - off);
/** UTC+8 本地第 idx 天 hour:minute 对应的真实时刻 */
const atLocal = (idx, hour, minute = 0) => new Date(idx * 86400000 - TZ_MS + hour * 3600000 + minute * 60000);
const todayKey = keyOfIdx(todayIdx);

const results = [];
const check = (name, pass, detail) => {
  results.push({ name, pass: !!pass });
  console.log(pass ? "PASS" : "FAIL", name, detail !== undefined ? JSON.stringify(detail) : "");
};
const eqArr = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const runScript = (dbUrl) =>
  spawnSync(process.execPath, ["scripts/backfill-login-days.mjs"], {
    env: { ...process.env, DATABASE_URL: dbUrl },
    encoding: "utf8",
  });
const daysOf = async (userId) => {
  const rows = await prisma.loginDay.findMany({ where: { userId }, select: { day: true }, orderBy: { day: "desc" } });
  return rows.map((r) => r.day);
};

const prisma = new PrismaClient({ datasources: { db: { url: DB_URL } } });

try {
  /* ---------------- 种子 ---------------- */
  // 最小题目链：Answer 有 (userId, questionId) 唯一键，所以每条作答必须用不同题目
  const paper = await prisma.paper.create({ data: { id: "bf-paper", title: "回填测试卷", level: "CET4" } });
  const passage = await prisma.passage.create({ data: { id: "bf-passage", paperId: paper.id, order: 1, paragraphs: "[]" } });
  const qs = [];
  for (let i = 0; i < 6; i++) {
    qs.push(
      await prisma.question.create({
        data: { id: `bf-q-${i}`, passageId: passage.id, order: i + 1, stem: "s", options: "[]", answer: "A", analysis: "a" },
      }),
    );
  }

  // A：注册 10 天前；第 10..0 天各有真实行为（每天一种来源），且今天签到过
  await prisma.user.create({ data: { id: "bf-a", email: "bf-a@test.local", password: "x", createdAt: atLocal(todayIdx - 10, 9, 0) } });
  await prisma.signIn.create({ data: { userId: "bf-a", day: keyOfOff(2) } });
  await prisma.signIn.create({ data: { userId: "bf-a", day: "bad-day" } }); // 非日期格式 → 丢弃
  await prisma.signIn.create({ data: { userId: "bf-a", day: keyOfOff(0) } });
  await prisma.answer.create({ data: { userId: "bf-a", questionId: qs[0].id, choice: "A", isCorrect: true, createdAt: atLocal(todayIdx - 1, 0, 30) } }); // 本地 00:30 = UTC 前天 16:30
  await prisma.answer.create({ data: { userId: "bf-a", questionId: qs[1].id, choice: "B", isCorrect: false, createdAt: atLocal(todayIdx - 1, 23, 50) } }); // 同一天第二条
  await prisma.answer.create({ data: { userId: "bf-a", questionId: qs[2].id, choice: "A", isCorrect: true, createdAt: atLocal(todayIdx - 3, 12, 0) } });
  await prisma.checkin.create({ data: { userId: "bf-a", date: atLocal(todayIdx - 4, 0, 0), level: "cet4" } }); // 本地 00:00 = UTC 前一天 16:00
  await prisma.comment.create({ data: { userId: "bf-a", questionId: qs[0].id, content: "c", createdAt: atLocal(todayIdx - 5, 8, 0) } });
  await prisma.vocabWord.create({ data: { userId: "bf-a", word: "w", definitions: "[]", createdAt: atLocal(todayIdx - 6, 8, 0) } });
  await prisma.vocabReview.create({ data: { userId: "bf-a", wordId: "w1", grade: "good", isCorrect: true, createdAt: atLocal(todayIdx - 7, 8, 0) } });
  await prisma.favorite.create({ data: { userId: "bf-a", questionId: qs[3].id, createdAt: atLocal(todayIdx - 8, 8, 0) } });
  await prisma.creation.create({ data: { userId: "bf-a", kind: "novel", title: "t", sourceText: "s", output: "o", createdAt: atLocal(todayIdx - 9, 8, 0) } });

  // B：今天刚注册（注册日 = 今天）
  await prisma.user.create({ data: { id: "bf-b", email: "bf-b@test.local", password: "x", createdAt: new Date() } });

  // C：注册 40 天前；历史只有昨天/前天的作答 + 明天的一条评论（应丢弃）；已有两行 LoginDay 必须原样保留
  await prisma.user.create({ data: { id: "bf-c", email: "bf-c@test.local", password: "x", createdAt: atLocal(todayIdx - 40, 9, 0) } });
  await prisma.answer.create({ data: { userId: "bf-c", questionId: qs[4].id, choice: "A", isCorrect: true, createdAt: atLocal(todayIdx - 1, 10, 0) } });
  await prisma.answer.create({ data: { userId: "bf-c", questionId: qs[5].id, choice: "A", isCorrect: true, createdAt: atLocal(todayIdx - 2, 10, 0) } });
  await prisma.comment.create({ data: { userId: "bf-c", questionId: qs[1].id, content: "future", createdAt: atLocal(todayIdx + 1, 10, 0) } });
  await prisma.loginDay.create({ data: { id: "pinned-row-c", userId: "bf-c", day: keyOfOff(2), createdAt: new Date("2020-01-01T00:00:00Z") } });
  await prisma.loginDay.create({ data: { id: "kept-row-c", userId: "bf-c", day: keyOfOff(39), createdAt: new Date("2020-01-02T00:00:00Z") } });

  /* ---------------- 夹具口径自检 ---------------- */
  check("夹具：本地 00:30 / 23:50 都属本地当天（loginDayKey 与脚本 SQL 同口径的前提）", loginDayKey(atLocal(todayIdx - 1, 0, 30)) === keyOfOff(1) && loginDayKey(atLocal(todayIdx - 1, 23, 50)) === keyOfOff(1));

  /* ---------------- 第一次执行 ---------------- */
  const run1 = runScript(DB_URL);
  console.log("run1:", run1.status, (run1.stdout || "").trim().slice(0, 200), (run1.stderr || "").trim().slice(0, 200));
  check("第一次执行退出码 0，摘要显示补记 14 行涉及 3 人（A 11 + B 1 + C 2）", run1.status === 0 && /补记 14 行（涉及 3 人）/.test(run1.stdout || ""), (run1.stdout || "").trim());

  /* ---------------- A ---------------- */
  const aDays = await daysOf("bf-a");
  const aExpect = Array.from({ length: 11 }, (_, i) => keyOfOff(i)); // 今天 + 往前 10 天，desc
  check("A：注册日 + 9 类历史记录全部折算为 UTC+8 登录日（今天 + 前 1..10 天共 11 行，同日多条只一行）", eqArr(aDays, aExpect), { got: aDays, expect: aExpect });
  check("A：非日期格式签到日与多余值未写入", !aDays.includes("bad-day") && aDays.length === 11, aDays.length);
  check("A：回填结果交给 calcLoginStreak → 连续 11 天", calcLoginStreak(aDays, todayIdx) === 11, calcLoginStreak(aDays, todayIdx));

  /* ---------------- B ---------------- */
  const bDays = await daysOf("bf-b");
  check("B（今天注册）：只补今天一行", eqArr(bDays, [todayKey]), bDays);

  /* ---------------- C ---------------- */
  const cDays = await daysOf("bf-c");
  const cExpect = [40, 39, 2, 1].map(keyOfOff).sort().reverse();
  check("C：补上注册日与昨天作答，保留原有两行（含历史推不出的 39 天前），明天的评论不写入", eqArr(cDays, cExpect), { got: cDays, expect: cExpect });
  const pinned = await prisma.loginDay.findUnique({ where: { id: "pinned-row-c" }, select: { day: true, createdAt: true } });
  const kept = await prisma.loginDay.findUnique({ where: { id: "kept-row-c" }, select: { day: true, createdAt: true } });
  check(
    "C：已有 LoginDay 行 id 与 createdAt 原样保留（不删不改不重复）",
    pinned?.day === keyOfOff(2) && pinned?.createdAt.toISOString() === "2020-01-01T00:00:00.000Z" && kept?.day === keyOfOff(39) && kept?.createdAt.toISOString() === "2020-01-02T00:00:00.000Z",
    { pinned, kept },
  );
  const cCount = await prisma.loginDay.count({ where: { userId: "bf-c" } });
  check("C：同一 (userId, day) 只有一行（今天-2 未被重复插入）", cCount === 4, cCount);

  /* ---------------- 幂等 ---------------- */
  const totalAfter1 = await prisma.loginDay.count();
  check("全库 LoginDay 共 11 + 1 + 4 = 16 行", totalAfter1 === 16, totalAfter1);
  const run2 = runScript(DB_URL);
  console.log("run2:", run2.status, (run2.stdout || "").trim().slice(0, 200));
  const totalAfter2 = await prisma.loginDay.count();
  check("第二次执行幂等：退出码 0、补记 0 行、总行数不变", run2.status === 0 && /补记 0 行（涉及 0 人）/.test(run2.stdout || "") && totalAfter2 === totalAfter1, { status: run2.status, totalAfter2, out: (run2.stdout || "").trim() });

  /* ---------------- 表不存在 ---------------- */
  const noTableUrl = `file:${path.join(TMP, "no-table.db").replace(/\\/g, "/")}`;
  const runBad = runScript(noTableUrl);
  check("LoginDay/业务表不存在时脚本非零退出且打印原因（不崩溃、不阻塞 server 启动）", runBad.status !== 0 && /执行失败/.test(runBad.stderr || ""), { status: runBad.status, err: (runBad.stderr || "").trim().slice(0, 120) });
} catch (e) {
  console.error("测试异常:", e);
  results.push({ name: "测试异常", pass: false });
} finally {
  await prisma.$disconnect().catch(() => {});
  try {
    fs.rmSync(TMP, { recursive: true, force: true });
  } catch { /* Windows 上文件句柄偶尔晚释放，忽略 */ }
}

const failed = results.filter((r) => !r.pass);
console.log(`\n===== 汇总：${results.length - failed.length}/${results.length} 通过 =====`);
if (failed.length) console.log("失败项：", failed.map((f) => f.name).join(" | "));
process.exit(failed.length ? 1 : 0);
