import { PrismaClient } from "@prisma/client";
const p = new PrismaClient({ datasources: { db: { url: `file:${process.cwd()}/prisma/bootstrap.db` } } });
const ps = await p.paper.findMany({ select: { id: true, title: true, level: true, hidden: true, year: true, month: true, setNo: true, status: true }, orderBy: { id: "asc" } });
console.log("全部", ps.length, "| hidden:", ps.filter(x=>x.hidden).length);
const live = ["paper-cet4-2024-12", "paper-cet6-2024-06"];
for (const id of live) {
  const x = ps.find(y => y.id === id);
  console.log(" ", id, x ? JSON.stringify({ t: x.title, hid: x.hidden, st: x.status, yr: x.year, mo: x.month, set: x.setNo }) : "缺失");
}
console.log("年份分布:", JSON.stringify(ps.reduce((a,x)=>{a[x.year]=(a[x.year]||0)+1;return a;},{})));
await p.$disconnect();
