import { PrismaClient } from "@prisma/client";
const mk = (f) => new PrismaClient({ datasources: { db: { url: `file:${process.cwd()}/${f}` } } });
const boot = mk("prisma/bootstrap.db");
const dev = mk("prisma/dev.db");

for (const [name, c] of [["bootstrap.db", boot], ["dev.db", dev]]) {
  const papers = await c.paper.findMany({ select: { id: true, title: true, level: true, hidden: true, status: true }, orderBy: { id: "asc" } });
  console.log(`\n=== ${name}  试卷 ${papers.length}`);
  console.log("前3:", papers.slice(0,3).map(p=>p.id).join(", "));
  const t = {};
  for (const m of ["paper","passage","question","section","user","vocabWord","answer","signIn"]) {
    t[m] = await c[m].count().catch(()=>"-");
  }
  console.log("表计数:", JSON.stringify(t));
}
await boot.$disconnect(); await dev.$disconnect();
