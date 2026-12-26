import { Link } from "next-view-transitions";
import { PaperFilterBar } from "@/components/papers/paper-filter-bar";
import { YearDrawer, type PaperItem } from "@/components/papers/year-drawer";

export type LibraryPaper = {
  id: string;
  level: string;
  title: string;
  status: string;
  origin?: string | null;
  passages: {
    id: string;
    title: string | null;
    section?: { type: string } | null;
    _count: { questions: number };
  }[];
};

type Props = {
  papers: LibraryPaper[];
  /** 每题用户的作答统计，未登录为空 Map */
  answeredByPaper: Map<string, { answered: number; correct: number }>;
  cet4Count: number;
  cet6Count: number;
  activeLevel: string | null;
  /** 筛选链接的基础路径：首页 "/"、独立页 "/papers" */
  basePath: string;
  /** 首页需要锚点 #papers 供 Hero「开始刷题」跳转 */
  sectionId?: string;
  /** 独立页已有大标题，这里不再重复一个 h2 */
  hideTitle?: boolean;
  /** 可选年份（降序），来自数据库 */
  years?: number[];
  /** 筛选前的总套数 */
  totalPapers?: number;
};

/**
 * 试卷库：按年份分抽屉，默认只展开最近一年。
 *
 * v5：年份段从「一条 <details> 折叠列表」改成抽屉 —— 每一年是一块玻璃卡，
 * 点开时高度过渡着滑出来，卷子在抽屉里排成 2~3 列的小卡（凹槽），
 * 66 套卷不必再靠一行行长文本滚到底。
 * 计算仍留在服务端（题量、板块汇总、作答进度都在这儿算好），
 * 抽屉本体是客户端组件，只负责开合动画。
 */
export function PaperLibrary({
  papers,
  answeredByPaper,
  cet4Count,
  cet6Count,
  activeLevel,
  basePath,
  sectionId,
  hideTitle,
  years = [],
  totalPapers,
}: Props) {
  // 按年份分组，近的在前
  const yearGroups: { year: string; items: LibraryPaper[] }[] = [];
  for (const paper of papers) {
    const matched = paper.title.match(/(20\d{2})/);
    const year = matched ? matched[1] : "其他";
    const bucket = yearGroups.find((g) => g.year === year);
    if (bucket) bucket.items.push(paper);
    else yearGroups.push({ year, items: [paper] });
  }
  yearGroups.sort((a, b) => (a.year < b.year ? 1 : a.year > b.year ? -1 : 0));

  const filterHref = (lvl?: string) => (lvl ? `${basePath}?level=${lvl}` : basePath);

  /** 按板块汇总题量：只报「有没有听力、多少题」，不列八段材料名 */
  const sectionsOf = (paper: LibraryPaper) => {
    const by = new Map<string, number>();
    for (const passage of paper.passages) {
      const type = passage.section?.type ?? "reading";
      by.set(type, (by.get(type) ?? 0) + passage._count.questions);
    }
    return by;
  };

  /** 把一套卷压成抽屉里那张小卡要的字段，客户端组件只拿纯数据 */
  const toItem = (paper: LibraryPaper): PaperItem => {
    const questionCount = paper.passages.reduce((sum, p) => sum + p._count.questions, 0);
    const stat = answeredByPaper.get(paper.id) ?? { answered: 0, correct: 0 };
    const progress = questionCount ? Math.round((stat.answered / questionCount) * 100) : 0;

    const by = sectionsOf(paper);
    const parts: string[] = [];
    if (by.get("listening")) parts.push(`听力 ${by.get("listening")} 题`);
    if (by.get("reading")) parts.push(`阅读 ${by.get("reading")} 题`);
    if (by.get("writing")) parts.push("写作");
    if (by.get("translation")) parts.push("翻译");

    return {
      id: paper.id,
      level: paper.level,
      title: paper.title,
      // 三态：整卷真题 / 只有听力是真题 / 全仿真，别把仿真说成真题
      originLabel:
        paper.origin === "official" ? "官方原题" : paper.origin === "hybrid" ? "听力真题" : "仿真材料",
      isOfficial: paper.origin === "official",
      summary: `${parts.join(" · ")} · 共 ${questionCount} 题`,
      short: `共 ${questionCount} 题`,
      questionCount,
      answered: stat.answered,
      progress,
      isDraft: paper.status !== "ready",
    };
  };

  return (
    <div id={sectionId} className={sectionId ? "scroll-mt-20" : undefined}>
      <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex items-baseline gap-2">
          {!hideTitle && <h2 className="font-serif text-[20px] text-ink">试卷库</h2>}
          <span className="text-[12px] text-ink-mute">2021.6 — 2026.6 · 共 {papers.length} 套</span>
        </div>
        <div className="flex items-center gap-0.5 rounded-full border border-white/70 bg-white/45 p-0.5 text-[12px]">
          <Link
            href={filterHref()}
            className={`rounded-full px-2.5 py-1 transition-colors ${
              !activeLevel ? "bg-ink text-paper" : "text-ink-soft hover:text-ink"
            }`}
          >
            全部
          </Link>
          <Link
            href={filterHref("CET4")}
            className={`rounded-full px-2.5 py-1 transition-colors ${
              activeLevel === "CET4" ? "bg-accent text-white" : "text-ink-soft hover:text-ink"
            }`}
          >
            四级 {cet4Count}
          </Link>
          <Link
            href={filterHref("CET6")}
            className={`rounded-full px-2.5 py-1 transition-colors ${
              activeLevel === "CET6" ? "bg-accent text-white" : "text-ink-soft hover:text-ink"
            }`}
          >
            六级 {cet6Count}
          </Link>
        </div>
      </div>

      <PaperFilterBar
        years={years}
        total={totalPapers ?? papers.length}
        shown={papers.length}
        basePath={basePath}
      />

      <div className="mt-3 space-y-2">
        {yearGroups.map((group, index) => (
          <YearDrawer
            key={group.year}
            year={group.year}
            count={group.items.length}
            items={group.items.map(toItem)}
            defaultOpen={index === 0}
          />
        ))}
      </div>

      {papers.length === 0 && (
        <p className="py-14 text-center text-[12px] text-ink-mute">
          这一年没有符合条件的卷子，换个年份或清掉筛选。
        </p>
      )}
    </div>
  );
}
