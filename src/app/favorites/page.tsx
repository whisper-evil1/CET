import { Link } from "next-view-transitions";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { loadFavoriteInsights } from "@/lib/insights";
import { SiteHeader } from "@/components/site-header";
import { ColumnChart, DonutGauge, RankedBars, StatTile } from "@/components/charts/plot";

export const dynamic = "force-dynamic";

export default async function FavoritesPage() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) redirect("/login?next=/favorites");

  const [rows, insight] = await Promise.all([
    prisma.favorite.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      include: {
        question: {
          select: {
            id: true,
            number: true,
            stem: true,
            type: true,
            passage: {
              select: { title: true, paper: { select: { id: true, title: true, level: true } } },
            },
          },
        },
      },
    }),
    loadFavoriteInsights(userId),
  ]);

  const groups = new Map<
    string,
    {
      paperId: string;
      paperTitle: string;
      level: string;
      items: { id: string; number: number; stem: string; type: string | null }[];
    }
  >();

  for (const row of rows) {
    const paper = row.question.passage.paper;
    const group = groups.get(paper.id) ?? {
      paperId: paper.id,
      paperTitle: paper.title,
      level: paper.level,
      items: [],
    };
    group.items.push({
      id: row.question.id,
      number: row.question.number,
      stem: row.question.stem,
      type: row.question.type,
    });
    groups.set(paper.id, group);
  }

  const hasRows = rows.length > 0;

  return (
    <div className="ds-skin min-h-screen">
      <SiteHeader active="favorites" />

      <header className="ds-hero">
        <div className="ds-hero-inner mx-auto max-w-[1080px] px-5">
          <div className="ds-rise">
            <p className="ds-kicker">Favorites</p>
            <h1 className="ds-title">收藏的题目 · <em>你的难点清单</em></h1>
            <p className="ds-sub">
              共 {insight.total} 道 · 已练 {insight.done} · 未练 {insight.pending}
            </p>
          </div>
          <div className="ds-hero-pills ds-rise">
            <span className="ds-pill is-accent"><b>{insight.total}</b>已收藏</span>
            <span className="ds-pill is-jade"><b>{insight.done}</b>已练过</span>
            <span className="ds-pill"><b>{insight.pending}</b>待回看</span>
            <Link href="/mistakes" className="ds-chip is-on is-accent" style={{ textDecoration: "none" }}>
              看错题本 →
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1080px] px-5 pb-24">

        {!hasRows ? (
          <div className="py-24 text-center">
            <p className="text-[13.5px] text-ink-soft">还没有收藏任何题目</p>
            <p className="mt-2 text-[12.5px] text-ink-mute">
              刷题时点右上角的 ☆，题就会出现在这里
            </p>
            <Link
              href="/"
              className="mt-6 inline-block rounded-full bg-ink px-5 py-2 text-[13px] text-paper"
            >
              去刷题
            </Link>
          </div>
        ) : (
          <>
            {/* 概览 */}
            <section className="mt-7 grid grid-cols-2 gap-x-6 gap-y-6 glass-card px-5 py-6 sm:grid-cols-4">
              <StatTile
                label="已收藏"
                value={insight.total}
                unit="题"
                hint={`覆盖 ${insight.byPaper.length} 套卷`}
              />
              <StatTile
                label="已练过"
                value={insight.done}
                unit="题"
                hint={`占 ${insight.total ? Math.round((insight.done / insight.total) * 100) : 0}%`}
              />
              <StatTile
                label="待回看"
                value={insight.pending}
                unit="题"
                tone={insight.pending > 0 ? "accent" : "ink"}
                hint="收藏了但还没作答"
              />
              <StatTile
                label="收藏题正确率"
                value={insight.correctRate == null ? "—" : insight.correctRate}
                unit={insight.correctRate == null ? "" : "%"}
                tone={
                  insight.correctRate == null
                    ? "ink"
                    : insight.correctRate >= 70
                      ? "correct"
                      : "wrong"
                }
                hint="只统计已作答的收藏题"
              />
            </section>

            {/* 图区 */}
            <section className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,320px)]">
              <div className="glass-card p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <h2 className="font-serif text-[16px] text-ink">近 30 天收藏节奏</h2>
                    <p className="mt-1 text-[11px] text-ink-mute">哪天收藏得多，说明那天读到的难点密集</p>
                  </div>
                  <span className="font-mono text-[10.5px] text-ink-mute">
                    峰值 {Math.max(0, ...insight.timeline.map((p) => p.total))} 道/天
                  </span>
                </div>
                <div className="mt-4">
                  <ColumnChart
                    points={insight.timeline}
                    height={132}
                    labelEvery={5}
                    gridLines={3}
                  />
                </div>
              </div>

              <div className="flex flex-col glass-card p-5">
                <h2 className="font-serif text-[16px] text-ink">练习进度</h2>
                <p className="mt-1 text-[11px] text-ink-mute">收藏不等于会，练过才算</p>
                <div className="mt-4 flex flex-1 items-center justify-center">
                  <DonutGauge
                    size={140}
                    thickness={13}
                    segments={[
                      { value: insight.done, color: "var(--color-correct)" },
                      { value: insight.pending, color: "var(--color-line)" },
                    ]}
                    center={
                      <>
                        <span className="font-serif text-[24px] leading-none text-ink">
                          {insight.total ? Math.round((insight.done / insight.total) * 100) : 0}%
                        </span>
                        <span className="mt-1 text-[10px] text-ink-mute">已练</span>
                      </>
                    }
                  />
                </div>
                <div className="mt-4 flex items-center justify-between text-[11px]">
                  <span className="flex items-center gap-1.5 text-ink-soft">
                    <span
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: 2,
                        background: "var(--color-correct)",
                      }}
                    />
                    已练 {insight.done}
                  </span>
                  <span className="flex items-center gap-1.5 text-ink-soft">
                    <span
                      style={{ width: 8, height: 8, borderRadius: 2, background: "var(--color-line)" }}
                    />
                    未练 {insight.pending}
                  </span>
                </div>
              </div>
            </section>

            <section className="mt-4 grid gap-4 lg:grid-cols-2">
              <div className="glass-card p-5">
                <h2 className="font-serif text-[16px] text-ink">收藏集中在哪些题型</h2>
                <p className="mt-1 text-[11px] text-ink-mute">哪类题反复被收藏，就是你的阅读难点</p>
                <div className="mt-4">
                  <RankedBars
                    rows={insight.byType.slice(0, 7).map((t) => ({
                      key: t.type,
                      label: t.type,
                      value: t.count,
                    }))}
                    unit=" 道"
                    showPct
                    total={insight.total}
                  />
                </div>
              </div>

              <div className="glass-card p-5">
                <h2 className="font-serif text-[16px] text-ink">集中在哪几套卷</h2>
                <p className="mt-1 text-[11px] text-ink-mute">一套卷收藏多，通常说明那篇长难句多</p>
                <div className="mt-4">
                  <RankedBars
                    rows={insight.byPaper.map((p) => ({
                      key: p.paperId,
                      label: p.title,
                      value: p.count,
                      hint: p.level,
                    }))}
                    unit=" 道"
                    barTone="var(--color-jade-ink)"
                    compact
                  />
                </div>
                <div className="mt-4 flex flex-wrap gap-2 border-t border-line-soft pt-3">
                  {insight.byLevel.map((lv) => (
                    <span
                      key={lv.level}
                      className="rounded-full bg-paper-deep px-2.5 py-1 text-[10.5px] text-ink-soft"
                    >
                      {lv.level === "CET4" ? "四级" : "六级"} {lv.count}
                    </span>
                  ))}
                </div>
              </div>
            </section>
          </>
        )}

        {[...groups.values()].map((group) => (
          <section key={group.paperId} className="mt-10">
            <div className="ds-section-head">
              <span className={`ds-icon-badge ${group.level === "CET4" ? "is-jade" : "is-sky"}`} aria-hidden>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M16 13H8"/><path d="M16 17H8"/></svg>
              </span>
              <h2>{group.paperTitle}</h2>
              <span className="ds-note">{group.level} · {group.items.length} 道</span>
            </div>

            <ul className="mt-3 border-t border-line">
              {group.items.map((item) => (
                <li key={item.id} className="border-b border-line">
                  <Link
                    href={`/practice/${group.paperId}?q=${item.id}`}
                    className="ds-row group"
                  >
                    <span className="ds-row-num">{item.number}</span>
                    <span className="min-w-0 flex-1">
                      <span className="ds-row-title block">
                        {item.stem}
                      </span>
                      {item.type && (
                        <span className="ds-row-meta">
                          <span className="ds-tag">{item.type}</span>
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 text-ink-mute transition-transform group-hover:translate-x-1">
                      →
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </main>
    </div>
  );
}