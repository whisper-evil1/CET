"use client";

import Link from "next/link";
import { HeroArt } from "@/components/hero-art";
import { useSiteLang } from "@/components/site-lang";
import { HOME_COPY } from "./home-copy";

export type HomeStats = {
  signedIn: boolean;
  paperTotal: number;
  totalAnswered: number;
  todayAnswered: number;
  accuracy: number;
  wrongCount: number;
  vocabTotal: number;
  vocabMastered: number;
  dueVocab: number;
  todayCreations: number;
  creationCount: number;
  favoriteCount: number;
  vocabRatio: number;
};

/**
 * 首页主体（客户端）：文案全部读 HOME_COPY，跟随右上角语言下拉切换中英文。
 * 所有数据由服务端 page.tsx 查好后以纯数字传入，切语言不重新请求。
 */
export function HomeBody({ stats }: { stats: HomeStats }) {
  const { lang } = useSiteLang();
  const t = HOME_COPY[lang].home;
  const {
    signedIn,
    paperTotal,
    totalAnswered,
    todayAnswered,
    accuracy,
    wrongCount,
    vocabTotal,
    vocabMastered,
    dueVocab,
    todayCreations,
    creationCount,
    favoriteCount,
    vocabRatio,
  } = stats;

  // 今日任务：背 / 读 / 写各一件
  const tasks = [
    {
      label: dueVocab > 0 ? t.today.vocabDue(dueVocab) : t.today.vocabNew,
      href: dueVocab > 0 ? "/arcade/vocab" : "/vocab",
      done: dueVocab === 0 && vocabTotal > 0,
    },
    {
      label: todayAnswered > 0 ? t.today.readDone(todayAnswered) : t.today.readNew,
      href: "/arcade/reading",
      done: todayAnswered >= 5,
    },
    {
      label: todayCreations > 0 ? t.today.createDone(todayCreations) : t.today.createNew,
      href: "/create",
      done: todayCreations > 0,
    },
  ];
  const doneCount = tasks.filter((task) => task.done).length;

  // Hero 右栏四个数：登录看自己，游客看题库规模。
  const statCells = signedIn
    ? [
        { k: t.progress.answered.label, v: totalAnswered, u: t.progress.answered.unit, ratio: null as number | null, color: "" },
        { k: t.progress.accuracy.label, v: accuracy, u: t.progress.accuracy.unit, ratio: totalAnswered ? accuracy : null, color: "var(--color-accent)" },
        { k: t.progress.words.label, v: vocabTotal, u: t.progress.words.unit, ratio: null as number | null, color: "" },
        { k: t.progress.mastered.label, v: vocabMastered, u: t.progress.mastered.unit, ratio: vocabTotal ? vocabRatio : null, color: "var(--color-correct)" },
      ]
    : [
        { k: t.progress.papers.label, v: paperTotal, u: t.progress.papers.unit, ratio: null as number | null, color: "" },
        { k: t.progress.span.label, v: 5, u: t.progress.span.unit, ratio: null as number | null, color: "" },
        { k: t.progress.builtIn.label, v: 3800, u: t.progress.builtIn.unit, ratio: null as number | null, color: "" },
        { k: t.progress.games.label, v: 14, u: t.progress.games.unit, ratio: null as number | null, color: "" },
      ];

  const cardHover =
    "transition duration-300 hover:-translate-y-0.5 hover:border-accent/30 hover:shadow-[0_2px_4px_rgba(40,32,20,0.05),0_20px_44px_-26px_rgba(40,32,20,0.42)]";

  const lines = [
    { href: "/arcade/vocab", seal: t.lines.vocab.seal, name: t.lines.vocab.name, desc: t.lines.vocab.desc, tint: "tile-jade" },
    { href: "/arcade/reading", seal: t.lines.reading.seal, name: t.lines.reading.name, desc: t.lines.reading.desc, tint: "tile-amber" },
    { href: "/arcade/writing", seal: t.lines.writing.seal, name: t.lines.writing.name, desc: t.lines.writing.desc, tint: "tile-indigo" },
  ];

  const miniTools = [
    { href: "/papers", seal: "卷", name: t.tools.papers.name, desc: t.tools.papers.desc, tint: "tile-sky", metric: paperTotal as number | null, unit: t.tools.unit.papers },
    { href: "/solve/photo", seal: "搜", name: t.tools.solve.name, desc: t.tools.solve.desc, tint: "tile-amber", metric: null as number | null, unit: "" },
    { href: "/favorites", seal: "藏", name: t.tools.favorites.name, desc: t.tools.favorites.desc, tint: "tile-indigo", metric: favoriteCount as number | null, unit: t.tools.unit.favorites },
  ];

  const wideTools = [
    { href: "/leaderboard", seal: "榜", name: t.tools.leaderboard.name, desc: t.tools.leaderboard.desc, tint: "tile-sky" },
    { href: "/profile", seal: "我", name: t.tools.profile.name, desc: t.tools.profile.desc, tint: "tile-jade" },
  ];

  const creations = [
    {
      href: "/create/novel",
      seal: t.creations.novel.seal,
      eyebrow: t.creations.novel.eyebrow,
      name: t.creations.novel.name,
      desc: t.creations.novel.desc,
      tint: "tile-indigo",
      wash: "rgba(67,69,127,0.12)",
    },
    {
      href: "/create/video",
      seal: t.creations.video.seal,
      eyebrow: t.creations.video.eyebrow,
      name: t.creations.video.name,
      desc: t.creations.video.desc,
      tint: "tile-amber",
      wash: "rgba(138,100,32,0.13)",
    },
  ];

  return (
    /* glass-scope 铺在 main 上而不是单给工具区：::before 是 fixed + z-index:-1，
       挂在后置 section 上会把光斑盖到上面的 Hero 文字上；挂在 main 上才是「整页背后」，
       Hero 自己的 paper 渐变照旧压在上面，只有玻璃卡会把这些光斑折射出来。 */
    <main className="glass-scope glass-scope--paper mx-auto max-w-[1180px] px-4 pb-16 sm:px-5">
      {/* ============ Hero：一句话主张 + 三个入口 + 今日进度 ============ */}
      <section className="hero-paper glass-card mt-5 rounded-[16px] px-5 py-6 sm:mt-6 sm:px-8 sm:py-8">
        <div className="grid gap-7 lg:grid-cols-[minmax(0,1fr)_248px] lg:gap-10">
          <div className="relative min-w-0">
            {/* 右上的自绘图示：只在 lg 出现。 */}
            <HeroArt className="pointer-events-none absolute -top-1 right-0 hidden w-[260px] text-ink-mute/70 xl:block" />
            <p className="text-[10px] tracking-[0.24em] text-accent uppercase">{t.hero.eyebrow}</p>
            <h1 className="mt-3 font-serif text-[28px] leading-[1.22] tracking-tight text-ink sm:text-[36px]">
              {t.hero.title}
            </h1>
            <p className="mt-3.5 max-w-[34rem] text-[14px] leading-[1.9] text-ink-soft">
              {t.hero.lead1}
              <br />
              {t.hero.lead2}
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              <Link href="/papers" className="btn-game-lg">
                {t.hero.ctaPapers}
              </Link>
              <Link href="/arcade" className="btn-game-ghost-lg">
                {t.hero.ctaArcade}
              </Link>
              <Link href="/create" className="btn-game-ghost-lg">
                {t.hero.ctaCreate}
              </Link>
            </div>

            {/* 今日进度：三个点，比进度环轻，也更容易一眼扫完 */}
            <div className="mt-6 border-t border-line-soft pt-4">
              <div className="flex items-center justify-between">
                <span className="text-[12px] tracking-[0.06em] text-ink-mute">{t.today.label}</span>
                <span className="font-mono text-[10px] text-ink-mute">{doneCount}/3</span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1.5">
                {tasks.map((task) => (
                  <Link
                    key={task.href}
                    href={task.href}
                    className="group flex items-center gap-1.5 text-[12px] text-ink-soft transition-colors hover:text-ink"
                  >
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                        task.done ? "bg-correct" : "bg-line"
                      }`}
                      aria-hidden="true"
                    />
                    {task.label}
                  </Link>
                ))}
              </div>
            </div>
          </div>

          {/* 右栏：一块「成绩单」。登录看自己，未登录看规模。 */}
          <aside className="glass-inset flex flex-col self-start p-4 pb-5">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-[11px] tracking-[0.16em] text-ink-mute">
                {signedIn ? t.progress.mine : t.progress.bank}
              </p>
              <span className="font-mono text-[10px] tracking-[0.06em] text-ink-mute/65">
                {signedIn ? t.progress.todayCount(doneCount) : t.progress.range}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-[10px] border border-white/55 bg-[rgba(60,48,40,0.1)] sm:grid-cols-4 lg:grid-cols-2">
              {statCells.map((cell) => (
                <div key={cell.k} className="bg-white/45 px-3 py-2.5">
                  <p className="flex items-baseline gap-1 font-serif text-[23px] leading-none tracking-tight text-ink tabular-nums sm:text-[26px] lg:text-[23px]">
                    {cell.v}
                    <span className="text-[11px] font-normal tracking-normal text-ink-mute">
                      {cell.u}
                    </span>
                  </p>
                  <p className="mt-1.5 text-[10px] tracking-[0.1em] text-ink-mute">{cell.k}</p>
                  <span className="mt-2 block h-[2px] w-full" aria-hidden="true">
                    {cell.ratio !== null && cell.ratio > 0 && (
                      <span className="block h-full w-full overflow-hidden rounded-full bg-[rgba(60,48,40,0.1)]">
                        <span
                          className="block h-full rounded-full transition-[width] duration-700"
                          style={{ width: `${cell.ratio}%`, background: cell.color }}
                        />
                      </span>
                    )}
                  </span>
                </div>
              ))}
            </div>

            <Link
              href={signedIn ? "/insights" : "/login"}
              className="group mt-4 flex items-center justify-between rounded-[9px] border border-accent/20 bg-accent-soft/55 px-3 py-2 text-[11px] text-accent transition-colors hover:border-accent/40 hover:bg-accent-soft"
            >
              <span>{signedIn ? t.progress.dashboard : t.progress.signInTrack}</span>
              <span
                aria-hidden="true"
                className="transition-transform duration-200 group-hover:translate-x-0.5"
              >
                →
              </span>
            </Link>
          </aside>
        </div>
      </section>

      {/* ============ 三条学习线 ============ */}
      <section className="mt-10">
        <div className="mb-3 flex items-baseline justify-between border-b border-line-soft pb-2.5">
          <div className="flex items-baseline gap-2.5">
            <span className="font-mono text-[10px] tracking-[0.2em] text-ink-mute/55">{t.lines.num}</span>
            <h2 className="font-serif text-[20px] text-ink">{t.lines.title}</h2>
          </div>
          <Link
            href="/arcade"
            className="text-[12px] text-ink-mute transition-colors hover:text-accent"
          >
            {t.lines.all}
          </Link>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {lines.map((item, index) => (
            <Link
              key={item.href}
              href={item.href}
              className={`group relative flex min-w-0 flex-col overflow-hidden rounded-[18px] border border-line bg-surface p-5 shadow-soft ${cardHover}`}
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-6 -right-1 select-none font-serif text-[88px] leading-none text-ink/[0.045]"
              >
                {item.seal}
              </span>
              <div className="relative z-[1] flex items-start justify-between">
                <span
                  className={`flex h-11 w-11 items-center justify-center rounded-[12px] font-serif text-[19px] transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-105 ${item.tint}`}
                >
                  {item.seal}
                </span>
                <span className="font-mono text-[10px] tracking-[0.2em] text-ink-mute/60">
                  0{index + 1}
                </span>
              </div>
              <span className="relative z-[1] mt-4 font-serif text-[17px] text-ink">{item.name}</span>
              <span className="relative z-[1] mt-1.5 text-[12px] leading-[1.7] text-ink-mute">
                {item.desc}
              </span>
              <span className="relative z-[1] mt-auto pt-4 text-[12px] text-accent/55 transition-all duration-200 group-hover:translate-x-0.5 group-hover:text-accent">
                {t.lines.enter}
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* ============ 学习工具：bento 布局 ============ */}
      <section className="mt-10">
        <div className="mb-3 flex items-baseline justify-between border-b border-line-soft pb-2.5">
          <div className="flex items-baseline gap-2.5">
            <span className="font-mono text-[10px] tracking-[0.2em] text-ink-mute/55">{t.tools.num}</span>
            <h2 className="font-serif text-[20px] text-ink">{t.tools.title}</h2>
          </div>
          <span className="text-[12px] text-ink-mute">{t.tools.note}</span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          {/* 主卡 1：生词本 */}
          <Link
            href="/vocab"
            className="group relative flex min-w-0 flex-col gap-4 tool-glass glass-card px-5 py-5 sm:col-span-2 lg:col-span-3"
          >
            <div className="flex min-w-0 items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <span className="tile-jade flex h-10 w-10 shrink-0 items-center justify-center rounded-[11px] font-serif text-[17px] transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-105">
                  本
                </span>
                <div className="min-w-0">
                  <p className="font-serif text-[16px] text-ink">{t.tools.vocab.name}</p>
                  <p className="mt-0.5 truncate text-[12px] text-ink-mute">
                    {t.tools.vocab.desc}
                  </p>
                </div>
              </div>
              {dueVocab > 0 && (
                <span className="shrink-0 rounded-full bg-accent-soft px-2.5 py-1 text-[11px] text-accent">
                  {t.tools.vocab.due(dueVocab)}
                </span>
              )}
            </div>

            <div>
              {vocabTotal > 0 ? (
                <>
                  <div className="flex items-baseline justify-between text-[11px] text-ink-mute">
                    <span>{t.tools.vocab.mastered(vocabMastered, vocabTotal)}</span>
                    <span className="font-mono">{vocabRatio}%</span>
                  </div>
                  <div className="mt-2 h-[5px] w-full overflow-hidden rounded-full bg-line-soft">
                    <div
                      className="h-full rounded-full bg-correct transition-[width] duration-700"
                      style={{ width: `${vocabRatio}%` }}
                    />
                  </div>
                </>
              ) : (
                <p className="text-[11px] text-ink-mute">{t.tools.vocab.empty}</p>
              )}
            </div>
          </Link>

          {/* 主卡 2：错题 */}
          <Link
            href="/mistakes"
            className="group relative flex min-w-0 flex-col gap-4 tool-glass glass-card px-5 py-5 sm:col-span-2 lg:col-span-3"
          >
            <div className="flex min-w-0 items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <span className="tile-rose flex h-10 w-10 shrink-0 items-center justify-center rounded-[11px] font-serif text-[17px] transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-105">
                  错
                </span>
                <div className="min-w-0">
                  <p className="font-serif text-[16px] text-ink">{t.tools.mistakes.name}</p>
                  <p className="mt-0.5 truncate text-[12px] text-ink-mute">
                    {t.tools.mistakes.desc}
                  </p>
                </div>
              </div>
              {wrongCount > 0 && (
                <span className="shrink-0 rounded-full bg-wrong-soft px-2.5 py-1 text-[11px] text-wrong">
                  {t.tools.mistakes.wrong(wrongCount)}
                </span>
              )}
            </div>

            <div className="mt-auto">
              {totalAnswered > 0 ? (
                <>
                  <div className="flex items-baseline justify-between text-[11px] text-ink-mute">
                    <span>{t.tools.mistakes.total(totalAnswered)}</span>
                    <span className="font-mono">{t.tools.mistakes.accuracy(accuracy)}</span>
                  </div>
                  <div className="mt-2 h-[5px] w-full overflow-hidden rounded-full bg-line-soft">
                    <div
                      className="h-full rounded-full bg-accent transition-[width] duration-700"
                      style={{ width: `${accuracy}%` }}
                    />
                  </div>
                </>
              ) : (
                <p className="text-[11px] text-ink-mute">{t.tools.mistakes.empty}</p>
              )}
            </div>
          </Link>

          {/* 中卡：试卷库 / 搜题 / 收藏 */}
          {miniTools.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="group flex min-w-0 items-start gap-3 tool-glass tool-glass--sm glass-card px-4 py-4 sm:col-span-1 lg:col-span-2"
            >
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] font-serif text-[15px] transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-105 ${item.tint}`}
              >
                {item.seal}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate font-serif text-[15px] text-ink">{item.name}</span>
                  {item.metric !== null && (
                    <span className="shrink-0 font-mono text-[12px] text-ink-mute">
                      {item.metric}
                      <span className="ml-0.5 text-[10px]">{item.unit}</span>
                    </span>
                  )}
                </span>
                <span className="mt-1 block text-[12px] leading-[1.6] text-ink-mute">
                  {item.desc}
                </span>
              </span>
            </Link>
          ))}

          {/* 宽卡：排行 / 我的 */}
          {wideTools.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="group flex min-w-0 items-center gap-3.5 tool-glass tool-glass--sm glass-card px-4 py-4 lg:col-span-3"
            >
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] font-serif text-[15px] transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-105 ${item.tint}`}
              >
                {item.seal}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-serif text-[15px] text-ink">{item.name}</span>
                <span className="mt-0.5 block truncate text-[12px] text-ink-mute">{item.desc}</span>
              </span>
              <span className="shrink-0 text-[12px] text-accent opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                →
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* ============ 创作：两张宽卡 ============ */}
      <section className="mt-10">
        <div className="mb-3 flex items-baseline justify-between border-b border-line-soft pb-2.5">
          <div className="flex items-baseline gap-2.5">
            <span className="font-mono text-[10px] tracking-[0.2em] text-ink-mute/55">{t.creations.num}</span>
            <h2 className="font-serif text-[20px] text-ink">{t.creations.title}</h2>
          </div>
          <Link href="/create" className="text-[12px] text-ink-mute transition-colors hover:text-accent">
            {t.creations.all}
          </Link>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {creations.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`group relative flex min-w-0 items-start gap-4 overflow-hidden rounded-[18px] border border-line bg-surface px-5 py-5 shadow-soft ${cardHover}`}
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -right-10 -top-12 h-40 w-40 rounded-full blur-2xl transition-opacity duration-500"
                style={{ background: item.wash }}
              />
              <span
                className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] font-serif text-[19px] transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-105 ${item.tint}`}
              >
                {item.seal}
              </span>
              <span className="relative min-w-0 flex-1">
                <span className="font-mono text-[10px] tracking-[0.18em] text-ink-mute uppercase">
                  {item.eyebrow}
                </span>
                <span className="mt-1.5 block font-serif text-[16px] text-ink">{item.name}</span>
                <span className="mt-1 block text-[12px] leading-[1.7] text-ink-mute">
                  {item.desc}
                </span>
                <span className="mt-3 inline-block text-[12px] text-accent opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                  {t.creations.enter}
                </span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* ============ 页脚信息：一行收口 ============ */}
      <footer className="mt-10 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-line-soft pt-4 text-[12px] text-ink-mute">
        <span>{t.footer.saved(favoriteCount)}</span>
        <span className="text-line">·</span>
        <span>{t.footer.works(creationCount)}</span>
        <span className="text-line">·</span>
        <span>{t.footer.span(paperTotal)}</span>
        <Link href="/insights" className="ml-auto transition-colors hover:text-accent">
          {t.footer.dashboard}
        </Link>
      </footer>
    </main>
  );
}
