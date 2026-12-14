import { PrismaClient } from "@prisma/client";
const p = new PrismaClient({ datasources: { db: { url: `file:${process.cwd()}/prisma/bootstrap.db` } } });
// 检查 Passage / Section / Question 的字段结构，为增量复制做准备
const ps = await p.passage.findFirst();
const sec = await p.section.findFirst();
const q = await p.question.findFirst();
console.log("Passage keys:", Object.keys(ps||{}).join(","));
console.log("Section keys:", Object.keys(sec||{}).join(","));
console.log("Question keys:", Object.keys(q||{}).join(","));
await p.$disconnect();
