"use client";

import Link from "next/link";
import { useSiteLang } from "@/components/site-lang";
import { HOME_COPY } from "./home-copy";
import { HomeAiShowcase } from "./home-ai-showcase";
import { HomeSchedule } from "./home-schedule";
import type { DailyAccuracySummary } from "@/lib/daily-accuracy";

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
  /** 近 7 天逐日正确率（服务端按 buildDailyAccuracy 算好；无作答的日子 accuracy=null） */
  daily: DailyAccuracySummary;
  /** 连续登录天数（服务端按 LoginDay 表实时算，真实数据，不读 localStorage） */
  loginStreak: number;
};

/**
 * 首页主体（客户端）：文案读 HOME_COPY（默认中文，语言在登录页选择）。
 * 所有数据由服务端 page.tsx 查好后以纯数字传入。
 *
 * v5 信息架构：标题出卡片 → Hero（左 AI 学习分析轮播 + 右可编辑日程表）
 * → 三条学习线 → 创作 → 页脚。「今日任务」小栏与「学习工具」板块按反馈撤掉，
 * 首页聚焦在 AI 分析与今日日程上。
 */
export function HomeBody({ stats }: { stats: HomeStats }) {
  const { lang } = useSiteLang();
  const t = HOME_COPY[lang].home;
  const {
    paperTotal,
    totalAnswered,
    accuracy,
    vocabTotal,
    vocabMastered,
    dueVocab,
    creationCount,
    favoriteCount,
    daily,
    loginStreak,
  } = stats;

  const cardHover =
    "transition duration-300 hover:-translate-y-0.5 hover:border-accent/30 hover:shadow-[0_2px_4px_rgba(40,32,20,0.05),0_20px_44px_-26px_rgba(40,32,20,0.42)]";

  const lines = [
    { href: "/arcade/vocab", seal: t.lines.vocab.seal, name: t.lines.vocab.name, desc: t.lines.vocab.desc, tint: "tile-jade" },
    { href: "/arcade/reading", seal: t.lines.reading.seal, name: t.lines.reading.name, desc: t.lines.reading.desc, tint: "tile-amber" },
    { href: "/arcade/writing", seal: t.lines.writing.seal, name: t.lines.writing.name, desc: t.lines.writing.desc, tint: "tile-indigo" },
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
    /* home-main：首页的静态纸感光斑改由 page.tsx 里的 <HomeAmbient />（动态柔光画布 + 鼠标光晕）承担，
       CSS 里 .home-main.glass-scope--paper::before 已隐藏；glass-scope 仍保留给玻璃卡建层叠上下文。 */
    <main className="home-main glass-scope glass-scope--paper mx-auto max-w-[1180px] px-4 pb-16 sm:px-5">
      {/* ============ 顶部标题区：原来在卡片里的主张与副标题，上移到卡片外 ============ */}
      <header className="home-masthead mt-5 sm:mt-6">
        <div className="home-masthead-l">
          <p className="text-[10px] tracking-[0.24em] text-accent uppercase">{t.hero.eyebrow}</p>
          <h1 className="mt-1.5 font-serif text-[28px] leading-[1.16] tracking-tight text-ink sm:text-[38px]">
            {t.hero.title}
          </h1>
        </div>
        <p className="home-masthead-lead text-[13px] leading-[1.85] text-ink-soft">
          {t.hero.lead1}
          <br />
          {t.hero.lead2}
        </p>
      </header>

      {/* ============ Hero 卡片：左侧 AI 学习分析轮播 + 右侧今日学习日程 ============ */}
      <section className="hero-paper glass-card mt-4 rounded-[16px] p-4 sm:mt-5 sm:p-5">
        <div className="grid items-stretch gap-5 lg:grid-cols-[minmax(0,1fr)_338px] lg:gap-6">
          {/* 左：AI 板块（多张数据分析图自动轮播，边界模糊） */}
          <div className="flex min-w-0 flex-col">
            <HomeAiShowcase
              lang={lang}
              stats={{ accuracy, totalAnswered, vocabTotal, vocabMastered, dueVocab, daily }}
            />

            <div className="mt-3 flex flex-wrap items-center gap-2.5">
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

          </div>

          {/* 右：今日日程表（可勾选、改色、编辑；桌面端高度跟随左栏并由卡片内部滚动；
              连续登录天数由服务端传入，约 N 分钟由下方任务时长实时相加） */}
          <div className="hero-sched-col min-w-0">
            <HomeSchedule lang={lang} loginStreak={loginStreak} />
          </div>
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
