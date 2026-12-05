import Link from "next/link";
import { PaperFilterBar } from "@/components/papers/paper-filter-bar";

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
 * 试卷库列表：按年份折叠，默认只展开最近一年。
 * 首页与 /papers 共用这一份，保证两处结构完全一致——
 * 各写一遍迟早会漂移，改了一处忘了另一处。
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

  return (
    <div id={sectionId} className={sectionId ? "scroll-mt-20" : undefined}>
      <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex items-baseline gap-2">
          {!hideTitle && <h2 className="font-serif text-[17px] text-ink">试卷库</h2>}
          <span className="text-[12.5px] text-ink-mute">2021.6 — 2026.6 · 共 {papers.length} 套</span>
        </div>
        <div className="flex items-center gap-0.5 rounded-full border border-line p-0.5 text-[12.5px]">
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

      {yearGroups.map((group, index) => (
        <details
          key={group.year}
          open={index === 0}
          className="group border-t border-line [&::-webkit-details-marker]:hidden"
        >
          <summary className="flex cursor-pointer list-none items-center justify-between py-2.5 transition-colors hover:text-accent [&::-webkit-details-marker]:hidden">
            <span className="flex items-baseline gap-2.5">
              <span className="font-serif text-[14.5px] text-ink">{group.year} 年</span>
              <span className="text-[12.5px] text-ink-mute">{group.items.length} 套</span>
            </span>
            <span className="text-[12px] text-ink-mute">
              {/* 箭头对读屏不可读，补成对的可访问状态文本 */}
              <span className="sr-only group-open:hidden">展开</span>
              <span className="hidden sr-only group-open:inline">收起</span>
              <span
                aria-hidden="true"
                className="inline-block transition-transform group-open:rotate-180"
              >
                ▾
              </span>
            </span>
          </summary>

          <ul className="pb-2">
            {group.items.map((paper) => {
              const questionCount = paper.passages.reduce((sum, p) => sum + p._count.questions, 0);
              const stat = answeredByPaper.get(paper.id) ?? { answered: 0, correct: 0 };
              const progress = questionCount ? Math.round((stat.answered / questionCount) * 100) : 0;
              const isDraft = paper.status !== "ready";

              // 副标题按板块汇总量，不列材料名
              const by = sectionsOf(paper);
              const parts: string[] = [];
              if (by.get("listening")) parts.push(`听力 ${by.get("listening")} 题`);
              if (by.get("reading")) parts.push(`阅读 ${by.get("reading")} 题`);
              if (by.get("writing")) parts.push("写作");
              if (by.get("translation")) parts.push("翻译");
              const summary = `${parts.join(" · ")} · 共 ${questionCount} 题`;
              // 三态：整卷真题 / 只有听力是真题 / 全仿真，别把仿真说成真题
              const originLabel =
                paper.origin === "official" ? "官方原题" : paper.origin === "hybrid" ? "听力真题" : "仿真材料";

              if (isDraft) {
                return (
                  <li key={paper.id} className="border-b border-line-soft">
                    <div className="flex items-center gap-3 border-b border-dashed border-line-soft py-2.5">
                      <span className="w-9 shrink-0 font-mono text-[10.5px] tracking-wider text-ink-mute">
                        {paper.level}
                      </span>
                      <span className="min-w-0 flex-1 truncate font-serif text-[14.5px] text-ink-soft">
                        {paper.title}
                      </span>
                      <span className="shrink-0 rounded-full border border-line px-2 py-0.5 text-[12px] text-ink-soft">
                        待补
                      </span>
                    </div>
                  </li>
                );
              }

              return (
                <li key={paper.id} className="border-b border-line-soft">
                  <Link
                    href={`/practice/${paper.id}`}
                    className="group/item flex items-center gap-3 py-2.5 transition-colors hover:text-accent"
                  >
                    <span className="w-9 shrink-0 font-mono text-[10.5px] tracking-wider text-accent">
                      {paper.level}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-serif text-[14.5px] text-ink group-hover/item:text-accent">
                        {paper.title}
                      </span>
                      <span className="mt-0.5 flex items-center gap-2 truncate text-[12px] text-ink-mute">
                        <span
                          className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10.5px] ${
                            paper.origin === "official"
                              ? "bg-accent/8 text-accent/90"
                              : "bg-line-soft text-ink-soft"
                          }`}
                        >
                          {originLabel}
                        </span>
                        <span className="truncate">{summary}</span>
                      </span>
                    </span>
                    <span className="hidden shrink-0 items-center gap-2 text-[10.5px] text-ink-mute sm:flex">
                      <span>
                        {stat.answered}/{questionCount}
                      </span>
                      {progress > 0 && (
                        <span className="block h-[2px] w-10 bg-line-soft">
                          <span className="block h-full bg-accent" style={{ width: `${progress}%` }} />
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 font-mono text-[10.5px] text-ink-mute sm:hidden">
                      {questionCount}题
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </details>
      ))}

      {papers.length === 0 && (
        <p className="py-14 text-center text-[12.5px] text-ink-mute">
          还没有试卷数据，先运行 <code className="font-mono">npm run db:seed</code> 导入种子题库。
        </p>
      )}
    </div>
  );
}
