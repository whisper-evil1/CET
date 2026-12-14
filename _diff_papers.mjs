import { PrismaClient } from "@prisma/client";
const mk = (f) => new PrismaClient({ datasources: { db: { url: `file:${f}` } } });
const boot = mk(`${process.cwd()}/prisma/bootstrap.db`);

const bootPapers = await boot.paper.findMany({ select: { id: true, title: true, level: true } });
console.log("bootstrap 试卷:", bootPapers.length);
console.log("CET4:", bootPapers.filter(p=>p.level==="CET4").length, "CET6:", bootPapers.filter(p=>p.level==="CET6").length);

// 线上仅 2 套，已知 id
const live = ["paper-cet4-2024-12", "paper-cet6-2024-06"];
const inBoot = bootPapers.filter(p => live.includes(p.id));
console.log("线上那 2 套在 bootstrap 里:", inBoot.map(p=>p.id).join(", ") || "无 —— 说明 id 体系不同");

const missing = bootPapers.filter(p => !live.includes(p.id));
console.log("需补:", missing.length);
console.log("样例:", missing.slice(0,5).map(p=>`${p.id}(${p.title.slice(0,18)})`).join(" | "));

// 每套下的数据量
const first = missing[0];
if (first) {
  const ps = await boot.passage.count({ where: { paperId: first.id } });
  const sec = await boot.section.count({ where: { paperId: first.id } });
  const qs = await boot.question.count({ where: { passage: { paperId: first.id } } });
  console.log(`样本 ${first.id}: passage=${ps} section=${sec} question=${qs}`);
}
await boot.$disconnect();
