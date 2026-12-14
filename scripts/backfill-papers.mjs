/**
 * 增量补题库：把 bootstrap.db 里有、运行库（线上）里没有的试卷补进去。
 *
 * 为什么需要这一步
 *   server.cjs 的 runtimeDbUrl() 只在 $HOME/.cet-data/cet.db **不存在时**从
 *   bootstrap.db 复制一次，之后永不覆盖（这是为了防「发一次版用户数据清零一次」，
 *   2026-12-05 那次事故的教训）。代价是：库里一旦初始化过，后续给 bootstrap.db
 *   新增的试卷永远进不到线上 —— 线上停在只有 2 套示例卷的状态。
 *
 * 为什么不能直接整库替换（restore-bootstrap.mjs 的做法）
 *   restore-bootstrap 的触发条件是「用户数低于基准」，本质是清空后的救援。
 *   这里用户数正常、作答/生词/签到都是真实数据，整库替换会把它们全抹掉。
 *   所以只能**只补题库、不动用户表**。
 *
 * 为什么补题库不会伤到用户数据
 *   Answer 靠 questionId 关联题库，VocabWord 独立存词、不引用 paper。
 *   只要试卷与题目的 id 沿用 bootstrap 里那份（真题 id 稳定），
 *   已有点击记录自然还能对上；新补的卷子用户还没做过，不会有悬空引用。
 *
 * 幂等：按 id 判断，已存在的整卷跳过，可以反复执行。
 *
 * 用法（脚本名保持 ASCII：容器里中文文件名在部分 tar/解压链路上会出问题）：
 *   DATABASE_URL="file:<运行库路径>" node scripts/backfill-papers.mjs
 *   不带 DATABASE_URL 时作用于 $HOME/.cet-data/cet.db（与线上同一位置）。
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";

/**
 * bootstrap.db 按**脚本自身位置**定位，不用 process.cwd()。
 * server.cjs 里没有 chdir，cwd 取决于平台的启动命令落在哪个目录；
 * 万一不是项目根，cwd 拼出来的路径就找不到库，补库会静默失效（只留一行日志）。
 * 本文件恒在 <项目根>/scripts/ 下，往上退一级就是项目根，与 cwd 无关。
 */
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bootFile = path.join(projectRoot, "prisma", "bootstrap.db");

function runtimeDbPath() {
  const raw = process.env.DATABASE_URL ?? "";
  if (raw.startsWith("file:")) return raw.slice("file:".length);
  return path.join(os.homedir(), ".cet-data", "cet.db");
}

const livePath = runtimeDbPath();

if (!fs.existsSync(bootFile)) {
  console.error(`[backfill-papers] 找不到 ${bootFile}`);
  process.exit(1);
}
if (!fs.existsSync(livePath)) {
  console.error(`[backfill-papers] 找不到运行库 ${livePath}`);
  process.exit(1);
}

const mk = (f) => new PrismaClient({ datasources: { db: { url: `file:${f}` } } });
const boot = mk(bootFile);
const live = mk(livePath);

try {
  const bootIds = (await boot.paper.findMany({ select: { id: true }, orderBy: { id: "asc" } })).map((p) => p.id);
  const liveIds = new Set((await live.paper.findMany({ select: { id: true } })).map((p) => p.id));
  const missing = bootIds.filter((id) => !liveIds.has(id));

  console.log(`[backfill-papers] bootstrap ${bootIds.length} 套 / 运行库 ${liveIds.size} 套 / 待补 ${missing.length} 套`);
  if (missing.length === 0) {
    console.log("[backfill-papers] 无需补，运行库已是最新题库");
  }

  let papers = 0;
  let sections = 0;
  let passages = 0;
  let questions = 0;

  for (const id of missing) {
    const p = await boot.paper.findUnique({ where: { id } });
    if (!p) continue;

    // 整卷按 paper → section → passage → question 顺序写；question 依赖 passage，
    // 所以必须放在 passage 之后，否则外键过不去
    await live.paper.create({ data: p });
    papers++;

    const secs = await boot.section.findMany({ where: { paperId: id } });
    for (const s of secs) await live.section.create({ data: s });
    sections += secs.length;

    const ps = await boot.passage.findMany({ where: { paperId: id } });
    for (const pa of ps) await live.passage.create({ data: pa });
    passages += ps.length;

    for (const pa of ps) {
      const qs = await boot.question.findMany({ where: { passageId: pa.id } });
      for (const q of qs) await live.question.create({ data: q });
      questions += qs.length;
    }
  }

  console.log(`[backfill-papers] 写入：试卷 ${papers} / 章节 ${sections} / 篇章 ${passages} / 题目 ${questions}`);

  // 早期示例卷在 bootstrap 里是 hidden=true，但运行库那两行是 hidden=false 的老数据，
  // 于是它们以「2024年12月 四级 完整套卷（仿真材料）」的身份挂在列表里。
  // 按 bootstrap 的标记同步一次，让列表只剩正式真题。
  const sampled = await boot.paper.findMany({ where: { hidden: true }, select: { id: true, title: true } });
  for (const s of sampled) {
    const hit = await live.paper.findUnique({ where: { id: s.id }, select: { hidden: true } });
    if (hit && !hit.hidden) {
      await live.paper.update({ where: { id: s.id }, data: { hidden: true } });
      console.log(`[backfill-papers] 隐藏示例卷：${s.id}（${s.title}）`);
    }
  }

  const visible = await live.paper.count({ where: { hidden: false } });
  console.log(`[backfill-papers] 完成。运行库可见试卷 ${visible} 套`);
} finally {
  await boot.$disconnect();
  await live.$disconnect();
}