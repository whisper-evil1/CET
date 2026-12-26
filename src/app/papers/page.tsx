import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { SiteHeader } from "@/components/site-header";
import { PaperLibrary } from "@/components/paper-library";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "试卷库 · 阅栈 AI",
};

/**
 * 试卷库独立页：只有题库，不夹带首页的 Hero、三条学习线、创作平台。
 * 列表与首页共用 PaperLibrary，筛选参数（level / year / q / full）与首页一致，
 * 从首页筛好点进来不会丢条件。
 */
export default async function PapersPage({
  searchParams,
}: {
  searchParams: Promise<{ level?: string; year?: string; q?: string; full?: string }>;
}) {
  const session = await auth();
  const userId = session?.user?.id ?? null;
  const { level, year, q, full } = await searchParams;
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
          section: { select: { type: true } },
          _count: { select: { questions: true } },
        },
      },
    },
  });

  // 与首页同一套内存筛选：年份 / 只看完整卷 / 关键词
  const questionCountOf = (paper: (typeof papers)[number]) =>
    paper.passages.reduce((sum, p) => sum + p._count.questions, 0);

  const keyword = (q ?? "").trim().toLowerCase();
  const yearWanted = year && /^\d{4}$/.test(year) ? Number(year) : null;
  const onlyFull = full === "1";

  const visiblePapers = papers.filter((paper) => {
    if (yearWanted && paper.year !== yearWanted) return false;
    if (onlyFull && questionCountOf(paper) < 57) return false;
    if (!keyword) return true;
    const haystack = [
      paper.title,
      paper.level,
      paper.level === "CET4" ? "四级" : "六级",
      paper.year ? `${paper.year}年${paper.month ?? ""}月` : "",
      ...paper.passages.map((p) => p.title ?? ""),
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(keyword);
  });

  const availableYears = Array.from(
    new Set(papers.map((p) => p.year).filter((y): y is number => typeof y === "number")),
  ).sort((a, b) => b - a);

  // 两级各自的卷子数，给 Tab 显示徽标。
  // 必须带 hidden: false：列表本身只取可见卷，徽标若把隐藏卷也算上，
  // 会出现「四级 34 + 六级 34 = 68」而列表只有 66 套的对不上。
  const [cet4Count, cet6Count] = await Promise.all([
    prisma.paper.count({ where: { level: "CET4", hidden: false } }),
    prisma.paper.count({ where: { level: "CET6", hidden: false } }),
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
    <div className="ds-skin min-h-screen">
      <SiteHeader active="papers" />

      <header className="ds-hero">
        <div className="ds-hero-inner mx-auto max-w-[1180px] px-5">
          <div className="ds-rise">
            <p className="ds-kicker">Papers</p>
            <h1 className="ds-title">试卷库 · <em>真题档案柜</em></h1>
            <p className="ds-sub">
              2021 年 6 月至 2026 年 6 月，每场三套；按年份收在抽屉里，点开就摊平。
            </p>
          </div>
          <div className="ds-hero-pills ds-rise">
            <span className="ds-pill is-jade"><b>CET4</b>{cet4Count} 套</span>
            <span className="ds-pill is-sky"><b>CET6</b>{cet6Count} 套</span>
            <span className="ds-pill is-accent"><b>{papers.length}</b>套真题</span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1180px] px-5 pb-16 pt-6">

        <PaperLibrary
          papers={visiblePapers}
          answeredByPaper={answeredByPaper}
          cet4Count={cet4Count}
          cet6Count={cet6Count}
          activeLevel={activeLevel}
          basePath="/papers"
          hideTitle
          years={availableYears}
          totalPapers={papers.length}
        />
      </main>
    </div>
  );
}
