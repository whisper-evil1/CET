// 造一个「只有那 2 套示例卷」的库，模拟线上现状
import fs from "node:fs";
import { PrismaClient } from "@prisma/client";
const src = `${process.cwd()}/prisma/bootstrap.db`;
const dst = `${process.cwd()}/.local-test/stale.db`;
fs.mkdirSync(`${process.cwd()}/.local-test`, { recursive: true });
fs.copyFileSync(src, dst);
for (const s of ["-wal", "-shm"]) fs.rmSync(dst + s, { force: true });

const p = new PrismaClient({ datasources: { db: { url: `file:${dst}` } } });
const keep = ["paper-cet4-2024-12", "paper-cet6-2024-06"];
// 删掉除这 2 套外的所有卷（连带级联）
const del = await p.paper.findMany({ where: { id: { notIn: keep } }, select: { id: true } });
for (const d of del) await p.paper.delete({ where: { id: d.id } });
// 把这两套恢复成可见，模拟线上那两条老数据
await p.paper.updateMany({ where: { id: { in: keep } }, data: { hidden: false } });
console.log("造好 stale.db：试卷", await p.paper.count(), "可见", await p.paper.count({where:{hidden:false}}), "用户", await p.user.count(), "作答", await p.answer.count());
await p.$disconnect();
