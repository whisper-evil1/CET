"use client";

import { Link } from "next-view-transitions";
import { useState } from "react";

/** 一套卷在抽屉里要显示的全部信息，服务端算好再传进来（这里只负责展示） */
export type PaperItem = {
  id: string;
  level: string;
  title: string;
  /** 官方原题 / 听力真题 / 仿真材料 */
  originLabel: string;
  isOfficial: boolean;
  /** 「阅读 20 题 · 共 57 题」这类板块汇总 */
  summary: string;
  /** 手机一行放不下板块明细时的短摘要（共 57 题） */
  short: string;
  questionCount: number;
  answered: number;
  progress: number;
  isDraft: boolean;
};

type Props = {
  year: string;
  count: number;
  items: PaperItem[];
  defaultOpen: boolean;
};

/**
 * 年份抽屉。
 *
 * 为什么不用 <details>：它的开合是「渲染树里加/删」，只能给展开写一段
 * animation，关的时候内容会先消失再收边，看着像被剪掉。改成受控之后
 * 高度走 grid-template-rows: 0fr → 1fr，开合都是同一条过渡，
 * 再叠 8px 上移，手感才是「从柜子里抽出一层」。
 *
 * 收起时内层挂 inert：grid 高度归零不代表链接不可聚焦，
 * 不加的话 Tab 会跳进看不见的卷子里。
 */
export function YearDrawer({ year, count, items, defaultOpen }: Props) {
  const [open, setOpen] = useState(defaultOpen);
  const panelId = `year-panel-${year}`;

  return (
    <section className="glass-card year-drawer" data-open={open ? "1" : "0"}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={panelId}
        className="year-drawer__toggle flex w-full items-center justify-between gap-3 rounded-[16px] px-4 py-3 text-left transition-colors hover:text-accent"
      >
        <span className="flex items-baseline gap-1.5">
          {/* 只写「2026 年 · 6 套」：再加一枚 26 的序号会读成「26 2026 年」，重复 */}
          <span className="font-serif text-[17px] leading-none text-ink tabular-nums">{year}</span>
          <span className="text-[11px] text-ink-mute/80">年</span>
          <span className="text-[12px] text-ink-mute">· {count} 套</span>
        </span>
        <span className="flex shrink-0 items-center gap-2 text-[11px] text-ink-mute">
          <span className="hidden sm:inline">{open ? "收起" : "展开"}</span>
          <span
            aria-hidden="true"
            className={`inline-block transition-transform duration-300 ${open ? "rotate-180" : ""}`}
          >
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
              <path
                d="M1.5 3.6 5 7.1l3.5-3.5"
                stroke="currentColor"
                strokeWidth="1.3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
        </span>
      </button>

      <div id={panelId} className="year-drawer__body" inert={!open}>
        <div className="year-drawer__clip">
          <div className="year-drawer__slide">
            <div className="mx-2 mb-2 border-t border-white/70 px-1 pb-1 pt-3">
              <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {items.map((paper) => (
                  <li key={paper.id} className="min-w-0">
                    {paper.isDraft ? (
                      <div className="paper-chip flex h-full flex-col gap-1.5 p-3 opacity-70">
                        <span className="flex items-center gap-2">
                          <span className="shrink-0 rounded-full bg-white/70 px-1.5 py-0.5 font-mono text-[10px] text-ink-mute">
                            {paper.level}
                          </span>
                          <span className="truncate font-serif text-[14px] text-ink-soft">
                            {paper.title}
                          </span>
                        </span>
                        <span className="mt-1 text-[11px] text-ink-mute">
                          正文还在补齐，先看别的年份
                        </span>
                      </div>
                    ) : (
                      <Link
                        href={`/practice/${paper.id}`}
                        className="paper-chip group flex h-full flex-col gap-1.5 p-3"
                      >
                        <span className="flex items-baseline gap-2">
                          <span
                            className={`shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                              paper.level === "CET4"
                                ? "bg-accent/10 text-accent"
                                : "bg-ink/8 text-ink-soft"
                            }`}
                          >
                            {paper.level}
                          </span>
                          <span className="truncate font-serif text-[14px] text-ink transition-colors group-hover:text-accent">
                            {paper.title}
                          </span>
                        </span>

                        <span className="flex items-center gap-1.5 text-[11px] text-ink-mute">
                          <span
                            className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] ${
                              paper.isOfficial
                                ? "bg-accent/10 text-accent/90"
                                : "bg-white/70 text-ink-soft"
                            }`}
                          >
                            {paper.originLabel}
                          </span>
                          {/* 390 宽下「听力 25 题 · 阅读 30 题 · …」会把「共 57 题」挤掉，
                              只留后半句等于丢信息；手机上直接换成总数，别用省略号猜 */}
                          <span className="truncate">
                            <span className="hidden sm:inline">{paper.summary}</span>
                            <span className="sm:hidden">{paper.short}</span>
                          </span>
                        </span>

                        {/* 0/57 时画一条空轨等于画一条分隔线，看不出是「进度」；
                            没作答就直接写一句状态，有进度才出轨道 */}
                        <span className="mt-auto flex items-center gap-2 pt-2">
                          {paper.progress > 0 ? (
                            <>
                              <span className="h-[3px] min-w-0 flex-1 overflow-hidden rounded-full bg-[rgba(60,48,40,0.09)]">
                                <span
                                  className="block h-full rounded-full bg-accent"
                                  style={{ width: `${paper.progress}%` }}
                                />
                              </span>
                              <span className="shrink-0 font-mono text-[10px] text-ink-mute">
                                {paper.answered}/{paper.questionCount}
                              </span>
                            </>
                          ) : (
                            <span className="text-[10px] text-ink-mute/75">未作答</span>
                          )}
                        </span>
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
