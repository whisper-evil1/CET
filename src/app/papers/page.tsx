import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { SiteHeader } from "@/components/site-header";
import { PaperLibrary } from "@/components/paper-library";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "试卷库 · 左文右题",
};

/**
 * 试卷库独立页：只有题库，不夹带首页的 Hero、三条学习线、创作平台。
 * 列表与首页共用 PaperLibrary，筛选参数沿用 ?level=CET4|CET6。
 */
export default async function PapersPage({
  searchParams,
}: {
  searchParams: Promise<{ level?: string }>;
}) {
  const session = await auth();
  const userId = session?.user?.id ?? null;
  const { level } = await searchParams;
  const activeLevel = level === "CET4" || level === "CET6" ? level : null;

  const papers = await prisma.paper.findMany({
    where: { hidden: false, ...(activeLevel ? { level: activeLevel } : {}) },
    orderBy: { sort: "asc" },
    include: {
      passages: {
        orderBy: { order: "asc" },
        select: {
          id: true,
          title: true,
          _count: { select: { questions: true } },
        },
      },
    },
  });

  const [cet4Count, cet6Count] = await Promise.all([
    prisma.paper.count({ where: { level: "CET4" } }),
    prisma.paper.count({ where: { level: "CET6" } }),
  ]);

  // 仅取「作答 → 所属试卷」这一条链路，够算每套卷的进度
  const answers = userId
    ? await prisma.answer.findMany({
        where: { userId },
        select: {
          isCorrect: true,
          question: { select: { passage: { select: { paperId: true } } } },
        },
      })
    : [];

  const answeredByPaper = new Map<string, { answered: number; correct: number }>();
  for (const answer of answers) {
    const paperId = answer.question.passage.paperId;
    const stat = answeredByPaper.get(paperId) ?? { answered: 0, correct: 0 };
    stat.answered += 1;
    if (answer.isCorrect) stat.correct += 1;
    answeredByPaper.set(paperId, stat);
  }

  return (
    <div className="min-h-screen">
      <SiteHeader active="papers" />

      <main className="mx-auto max-w-[1180px] px-4 pb-16 pt-6 sm:px-5">
        <div className="mb-4">
          <h1 className="font-serif text-[24px] leading-tight text-ink">试卷库</h1>
          <p className="mt-1.5 text-[12.5px] text-ink-mute">
            2021 年 6 月至 2026 年 6 月，每场三套；左文右题，点单词即查。
          </p>
        </div>

        <PaperLibrary
          papers={papers}
          answeredByPaper={answeredByPaper}
          cet4Count={cet4Count}
          cet6Count={cet6Count}
          activeLevel={activeLevel}
          basePath="/papers"
          hideTitle
        />
      </main>
    </div>
  );
}
