import { PrismaClient } from "@prisma/client";
const mk = (f) => new PrismaClient({ datasources: { db: { url: `file:${f}` } } });
const live = mk("D:/work buddy work/2026-11-01-23-11-42/CET项目_2026-11-01_v2修复版/cet-reader/.local-test/stale.db");
const boot = mk("D:/work buddy work/2026-11-01-23-11-42/CET项目_2026-11-01_v2修复版/cet-reader/prisma/bootstrap.db");
for (const [n, c] of [["补后运行库", live], ["bootstrap", boot]]) {
  const t = {};
  for (const m of ["paper","passage","question","section","user","vocabWord","answer","signIn"]) t[m] = await c[m].count();
  console.log(n, JSON.stringify(t));
}
// 幂等性：再跑一次不应该重复插入
await live.$disconnect(); await boot.$disconnect();
