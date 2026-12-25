/**
 * 历史登录日回填（幂等）：把 LoginDay 表补上老用户的真实历史登录日。
 *
 * 为什么需要：
 *   LoginDay 是「首页日程卡 · 连续登录天数」这一版才加的表，之前没有任何登录日记录。
 *   不回填的话，线上存量用户第一次打开首页只被记上「今天」，一律显示「连续 1 天」，
 *   把他们真实来过的历史抹掉了。
 *
 * 口径（与 src/lib/login-streak.ts 的 backfillLoginDays 完全一致）：
 *   那天只要做过「必须登录才能产生」的真实行为，就算那天登录过 ——
 *   注册当天（User.createdAt）、每日签到（SignIn.day）、作答（Answer）、每日一练（Checkin）、
 *   评论（Comment）、加生词（VocabWord）、复习流水（VocabReview）、收藏（Favorite）、创作（Creation）。
 *   时间戳一律折算成 UTC+8 自然日（与 streak 同口径）；晚于今天的记录丢弃（防时钟偏差）。
 *   只补 LoginDay 里还没有的日子：已有行原样保留，不删不改；重复执行结果不变（第二次补 0 行）。
 *
 * 调用时机：
 *   1. server.cjs 启动流程里（db push 之后）自动跑一遍 —— 发布后即刻补齐线上存量用户；
 *   2. 手动：node scripts/backfill-login-days.mjs
 *      默认连运行时库 ~/.cet-data/cet.db（与 server.cjs 的 runtimeDbUrl 一致），可用 DATABASE_URL 覆盖。
 */
import os from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const DEFAULT_DB = `file:${path.join(os.homedir(), ".cet-data", "cet.db").replace(/\\/g, "/")}`;
const dbUrl = process.env.DATABASE_URL || DEFAULT_DB;
const prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });

// 与 src/lib/login-streak-core.ts 的 LOGIN_TZ_OFFSET_MINUTES = 480 保持一致
const TZ_OFFSET_MS = 480 * 60_000;
const TZ_SQL = "+8 hours";
const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 毫秒时间戳 → UTC+8 自然日 YYYY-MM-DD */
const dayKeyOfMs = (ms) => new Date(Number(ms) + TZ_OFFSET_MS).toISOString().slice(0, 10);

/**
 * 按「用户 + UTC+8 自然日」分组的去重日集合。
 * Prisma 把 SQLite 的 DateTime 存成毫秒整数，所以 date(ms/1000, 'unixepoch', '+8 hours') 即本地日。
 */
const daysOfTimeColumn = (table, column) =>
  prisma.$queryRawUnsafe(
    `SELECT "userId" AS userId, date("${column}" / 1000, 'unixepoch', '${TZ_SQL}') AS day ` +
      `FROM "${table}" GROUP BY "userId", date("${column}" / 1000, 'unixepoch', '${TZ_SQL}')`,
  );

async function main() {
  const started = Date.now();
  const todayKey = dayKeyOfMs(Date.now());

  /** userId → 候选登录日集合 */
  const candidates = new Map();
  const add = (userId, day) => {
    if (!userId || !day) return;
    const key = String(day);
    if (!DAY_KEY_RE.test(key) || key > todayKey) return;
    let set = candidates.get(userId);
    if (!set) candidates.set(userId, (set = new Set()));
    set.add(key);
  };

  const users = await prisma.$queryRawUnsafe(`SELECT "id" AS id, "createdAt" AS createdAt FROM "User"`);
  for (const u of users) add(u.id, dayKeyOfMs(u.createdAt));

  for (const r of await prisma.$queryRawUnsafe(`SELECT "userId" AS userId, "day" AS day FROM "SignIn"`)) {
    add(r.userId, r.day); // 已是服务器本地日（线上与本机均为 Asia/Shanghai），直接当 UTC+8 日键用
  }
  for (const [table, column] of [
    ["Answer", "createdAt"],
    ["Checkin", "date"],
    ["Comment", "createdAt"],
    ["VocabWord", "createdAt"],
    ["VocabReview", "createdAt"],
    ["Favorite", "createdAt"],
    ["Creation", "createdAt"],
  ]) {
    for (const r of await daysOfTimeColumn(table, column)) add(r.userId, r.day);
  }

  /** userId → 已有登录日集合（含 id，仅用来判断缺哪些） */
  const have = new Map();
  for (const r of await prisma.$queryRawUnsafe(`SELECT "userId" AS userId, "day" AS day FROM "LoginDay"`)) {
    let set = have.get(r.userId);
    if (!set) have.set(r.userId, (set = new Set()));
    set.add(r.day);
  }

  let inserted = 0;
  let usersFilled = 0;
  let failed = 0;
  for (const [userId, set] of candidates) {
    const owned = have.get(userId);
    const fresh = [...set].filter((d) => !owned || !owned.has(d)).sort();
    if (fresh.length === 0) continue;
    try {
      const res = await prisma.loginDay.createMany({ data: fresh.map((day) => ({ userId, day })) });
      inserted += res.count;
      usersFilled += 1;
    } catch (e) {
      failed += 1;
      console.error(`[backfill-login-days] 用户 ${userId} 写入失败: ${e.message?.slice(0, 160)}`);
    }
  }

  console.log(
    `[backfill-login-days] 用户 ${users.length} 个，有历史可补 ${candidates.size} 个，本次补记 ${inserted} 行（涉及 ${usersFilled} 人）` +
      (failed ? `，失败 ${failed} 人` : "") +
      `，耗时 ${Date.now() - started}ms`,
  );
  return { failed };
}

let code = 0;
try {
  const { failed } = await main();
  if (failed > 0) code = 1;
} catch (e) {
  console.error("[backfill-login-days] 执行失败:", e.message?.slice(0, 300) || e);
  code = 1;
} finally {
  await prisma.$disconnect().catch(() => {});
  process.exit(code);
}
