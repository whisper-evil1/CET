/**
 * 一次性数据救援：把容器里被清空的运行库换成带示例数据的那份。
 *
 * 事故背景（2026-12-05）：
 *   那次发布，构建过程顺手生成了一个空的 prisma/dev.db，而它被打进发布包、
 *   覆盖了线上运行库 —— 22 个注册用户只剩 0 个。根因已在 server.cjs 的
 *   runtimeDbUrl() 修掉（库搬到 $HOME/.cet-data，发布包再也碰不到），
 *   但被清空的库不会自己长回数据，需要这一步显式补一次。
 *
 * 触发条件（必须全部成立，宁可不恢复也不误覆盖）：
 *   1. 存在 prisma/bootstrap.db 与它的 meta（记录基准用户数）；
 *   2. 当前库的用户数 < meta.users（说明确实比基准少，而不是正常增长）；
 *   3. 标记文件里记录的不是本次 BOOTSTRAP_VERSION。
 *
 * 关键细节：替换主文件前必须删掉旧的 cet.db-wal / cet.db-shm。
 *   SQLite 的 WAL 是主文件的旁路日志，只换主文件、留着旧 WAL，
 *   打开时会把旧日志重放到新库上 —— 表现是「人数对不上、活跃数归零」，
 *   第一次救援（v1）就栽在这里，20 人的库读出来只有 15 人。
 *
 * 想再恢复一次：把 BOOTSTRAP_VERSION 改个值即可。
 * 想关闭：删掉 prisma/bootstrap.db，或设 CET_NO_RESTORE=1。
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { PrismaClient } from "@prisma/client";

/** 每次需要重新执行救援时改这个值；已执行过的版本不会重复执行 */
const BOOTSTRAP_VERSION = "2026-12-05-v2";

const dataDir = path.join(os.homedir(), ".cet-data");
const marker = path.join(dataDir, ".bootstrap-restored");
const boot = path.join(process.cwd(), "prisma", "bootstrap.db");
const metaFile = path.join(process.cwd(), "prisma", "bootstrap.meta.json");

function log(message) {
  console.log(`[restore-bootstrap] ${message}`);
}

function readMeta() {
  try {
    return JSON.parse(fs.readFileSync(metaFile, "utf8"));
  } catch {
    return null;
  }
}

function readMarker() {
  try {
    return fs.readFileSync(marker, "utf8").trim();
  } catch {
    return "";
  }
}

async function main() {
  if (process.env.CET_NO_RESTORE === "1") return;
  if (!fs.existsSync(boot)) return;

  const meta = readMeta();
  if (!meta || typeof meta.users !== "number") return;

  if (readMarker().startsWith(BOOTSTRAP_VERSION)) return;

  const prisma = new PrismaClient();
  let users = 0;
  let answers = 0;
  try {
    [users, answers] = await Promise.all([prisma.user.count(), prisma.answer.count()]);
  } catch (error) {
    log(`读取当前库失败，跳过：${error instanceof Error ? error.message : error}`);
    return;
  } finally {
    // 必须先断开，否则下面替换文件时旧连接还持有句柄（Windows 会直接 EBUSY）
    await prisma.$disconnect();
  }

  if (users >= meta.users) {
    log(`当前库用户 ${users} ≥ 基准 ${meta.users}，不覆盖`);
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(marker, `${BOOTSTRAP_VERSION} skipped ${new Date().toISOString()}`);
    return;
  }

  const dbFile = (process.env.DATABASE_URL ?? "").replace(/^file:/, "") || path.join(dataDir, "cet.db");
  const backup = `${dbFile}.before-${Date.now()}`;
  try {
    if (fs.existsSync(dbFile)) fs.copyFileSync(dbFile, backup);
    // 旧 WAL 必须删：只换主文件会把旧日志重放到新库上，读出混合数据
    for (const suffix of ["-wal", "-shm"]) {
      const side = `${dbFile}${suffix}`;
      if (fs.existsSync(side)) fs.rmSync(side);
    }
    fs.copyFileSync(boot, dbFile);
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(marker, `${BOOTSTRAP_VERSION} applied ${new Date().toISOString()}`);
    log(`已恢复：库内用户 ${users} → ${meta.users}（原库备份 ${path.basename(backup)}，旧 WAL 已清除）`);
  } catch (error) {
    log(`恢复失败：${error instanceof Error ? error.message : error}`);
  }
}

main().catch((error) => {
  log(`异常：${error instanceof Error ? error.message : error}`);
});
