"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import Link from "next/link";
import type { HomeLang } from "./home-copy";
import { barHeightPx, type DailyAccuracySummary } from "@/lib/daily-accuracy";

/**
 * 首页 Hero 左栏的「AI 学习分析」轮播。
 *
 * 四张数据分析图（薄弱点诊断 / 近 7 天正确率 / 错题归因 / 词汇记忆曲线）
 * 每 4.6 秒自动滑到下一张；鼠标悬停或聚焦时暂停，圆点与左右箭头可手动切换。
 * 舞台不再叠边界模糊遮罩（会糊住两侧文字与数值，用户反馈看不清）。
 *
 * 数据口径（首页数据要看得出哪些是真实数据）：
 * - 图 2「近 7 天正确率」：有作答时为真实逐日作答（stats.daily，由服务端
 *   buildDailyAccuracy 算好，与 GET /api/stats/daily 同口径）；整窗无作答时
 *   改画一张带「示例图」标注的示例趋势图（暖棕渐变 + 从 0 描出的金色曲线，贴合首页黄棕 / 红褐配色），
 *   不冒充用户数据。
 * - 图 1 薄弱项横条 / 图 3 错题归因 / 图 4 记忆曲线：产品示意数据，右上角
 *   统一挂「示例图」角标，解读文案以「示例解读」开头；图 4 左侧的
 *   「已掌握 x / y 词 · 今日待复习 n 词」仍是真实词汇数据。
 *
 * 图表全部是手写 SVG / CSS，不引图表库：零额外请求，也不增加首页 JS 体积。
 * 所有图表在被切到时从头播放：柱图 / 横条从 0 展开、环形逐段画出、
 * 折线与示例曲线从左到右描出（stroke-dashoffset 1 → 0）。
 */

const SLIDE_MS = 4600;

export type AiShowcaseStats = {
  accuracy: number;
  totalAnswered: number;
  vocabTotal: number;
  vocabMastered: number;
  dueVocab: number;
  /** 近 7 天逐日正确率（窗口按 UTC+8 切分，最早一天在前，最后一天是今天） */
  daily: DailyAccuracySummary;
};

const COPY = {
  zh: {
    badge: "AI",
    title: "AI 学习分析",
    sub: "错题、正确率、词汇掌握，AI 画成图告诉你下一步练什么",
    more: "完整看板",
    dotsAria: "切换 AI 分析图",
    prev: "上一张",
    next: "下一张",
    demoTag: "示例图",
    demoAria: "示例图：当前为演示数据，开始学习后显示你的真实分析",
    slides: [
      {
        chip: "AI 薄弱点诊断",
        title: "五项能力哪里最短",
        desc: "按最近 30 天作答与错题归因",
        note: "示例解读：长难句是最短的一块，先刷 2 组长难句专练，再回阅读整卷。",
      },
      {
        chip: "AI 正确率趋势",
        title: "近 7 天正确率",
        desc: "按每天作答正确率统计，未作答的日子留空",
        note: "",
      },
      {
        chip: "AI 错题归因",
        title: "错题都在错什么",
        desc: "按最近 30 天错题自动归类",
        note: "",
      },
      {
        chip: "AI 记忆曲线",
        title: "生词还记得多少",
        desc: "按复习间隔估算留存率",
        note: "示例解读：7 天是遗忘拐点，今天先把待复习的词过完，再开新词。",
      },
    ],
    weak: ["词汇", "长难句", "细节定位", "推理判断", "主旨概括"],
    weakLow: "短板",
    /** 下标 = weekday（0=周日 … 6=周六） */
    weekLabels: ["日", "一", "二", "三", "四", "五", "六"],
    weekLegend: "每日正确率",
    weekEmptyTitle: "近 7 天还没有作答记录",
    weekEmptyCaption: "示例图 · 下方为示例数据，有作答后自动换成你的真实曲线",
    weekNoteNone: "近 7 天还没有作答记录：今天先做 5 题，下方示例图明天就换成你的真实数据。",
    weekNoteSummary: (n: number, acc: number) => `近 7 天作答 ${n} 题，正确率 ${acc}%`,
    weekNoteBest: (acc: number, day: string) => `最高 ${acc}%（周${day}）`,
    weekNoteToday: (n: number, acc: number, cmp: "above" | "below" | "same") =>
      `今天已做 ${n} 题、正确率 ${acc}%，${cmp === "above" ? "高于" : cmp === "below" ? "低于" : "持平于"}一周均值`,
    weekNoteTodayNone: "今天还没作答，先做 5 题把今天的柱子立起来",
    weekTitle: (date: string, n: number, acc: number | null) =>
      `${date} · ${n > 0 ? `作答 ${n} 题，正确率 ${acc}%` : "未作答"}`,
    causes: ["词汇不认识", "语法结构", "逻辑推理", "粗心看错"],
    causeCenter: "道错题",
    memoryDays: ["1 天", "3 天", "7 天", "14 天", "30 天"],
    memoryRate: "7 日留存率（示例）",
    memoryMastered: (m: number, t: number) => `已掌握 ${m} / ${t} 词`,
    memoryDue: (n: number) => `今日待复习 ${n} 词`,
    memoryEmpty: "开始背词后生成",
    accuracyNow: "累计正确率",
  },
  en: {
    badge: "AI",
    title: "AI Study Insights",
    sub: "Mistakes, accuracy and vocabulary turned into charts — with a clear next step",
    more: "Full dashboard",
    dotsAria: "Switch AI insight chart",
    prev: "Previous",
    next: "Next",
    demoTag: "Sample",
    demoAria: "Sample chart with demo data; your real analysis appears once you start learning",
    slides: [
      {
        chip: "AI weak-point scan",
        title: "Where are you losing marks?",
        desc: "From the last 30 days of answers and mistakes",
        note: "Sample takeaway: long sentences are the weakest area — try two long-sentence sets before a full paper.",
      },
      {
        chip: "AI accuracy trend",
        title: "Accuracy over the last 7 days",
        desc: "Daily accuracy from your answers; days with none stay empty",
        note: "",
      },
      {
        chip: "AI mistake causes",
        title: "What mistakes are made of",
        desc: "Auto-tagged from the last 30 days of mistakes",
        note: "",
      },
      {
        chip: "AI memory curve",
        title: "How much vocabulary sticks",
        desc: "Retention estimated from review intervals",
        note: "Sample takeaway: day 7 is the forgetting corner — finish today's due words first, then add new ones.",
      },
    ],
    weak: ["Vocabulary", "Long sentences", "Detail", "Inference", "Main idea"],
    weakLow: "Weak",
    weekLabels: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
    weekLegend: "Daily accuracy",
    weekEmptyTitle: "No answers in the last 7 days yet",
    weekEmptyCaption: "Sample chart · demo data below; your real trend replaces it once you answer",
    weekNoteNone: "No answers in the last 7 days: do 5 questions today and the sample chart above turns into your real data tomorrow.",
    weekNoteSummary: (n: number, acc: number) => `${n} questions in the last 7 days at ${acc}% accuracy`,
    weekNoteBest: (acc: number, day: string) => `best ${acc}% (${day})`,
    weekNoteToday: (n: number, acc: number, cmp: "above" | "below" | "same") =>
      `Today: ${n} answered at ${acc}%, ${cmp} the weekly average`,
    weekNoteTodayNone: "Nothing answered yet today — 5 questions raise today's bar",
    weekTitle: (date: string, n: number, acc: number | null) =>
      `${date} · ${n > 0 ? `${n} answered, ${acc}% accuracy` : "no answers"}`,
    causes: ["Unknown words", "Grammar", "Logic", "Careless"],
    causeCenter: "mistakes",
    memoryDays: ["1d", "3d", "7d", "14d", "30d"],
    memoryRate: "Day-7 retention (sample)",
    memoryMastered: (m: number, t: number) => `${m} / ${t} words mastered`,
    memoryDue: (n: number) => `${n} due for review`,
    memoryEmpty: "Appears after you start learning words",
    accuracyNow: "Overall accuracy",
  },
} as const;

/** 图 1 示例画像：五项能力得分（短板 48 最低） */
const WEAK_BARS = [
  { value: 62 },
  { value: 48, low: true },
  { value: 83 },
  { value: 71 },
  { value: 66 },
];

/** 图 3 示例画像：错因占比 —— 淡粉 / 暖黄 / 淡蓝 / 淡绿，温馨色系 */
const CAUSE_SEGMENTS = [
  { pct: 38, color: "#ee8ca2" },
  { pct: 27, color: "#f0bb63" },
  { pct: 21, color: "#82b3e6" },
  { pct: 14, color: "#7fceac" },
];

/**
 * 图 4 记忆曲线（示例画像）：viewBox 560×132，点位铺满宽度并按比例下降，
 * 不再用 preserveAspectRatio="none" 拉伸，所以图表不会被压扁。
 */
const MEM_POINTS = [
  { v: 100, x: 40, y: 28, r: 4.2 },
  { v: 86, x: 160, y: 57, r: 4.2 },
  { v: 78, x: 280, y: 73, r: 6.2 },
  { v: 71, x: 400, y: 88, r: 4.2 },
  { v: 66, x: 520, y: 98, r: 4.2 },
];
const MEM_LINE = "M40 28 C 80 36, 120 50, 160 57 S 240 69, 280 73 S 360 84, 400 88 S 480 96, 520 98";
const MEM_AREA = `${MEM_LINE} L520 112 L40 112 Z`;

/** 零作答时的示例曲线（暖棕仪表盘：黄棕到红褐渐变底 + 金色发光面积线 + 暖赭远山，与首页配色一致） */
const DEMO_LINE =
  "M0 104 C 28 98, 60 96, 90 100 S 140 84, 170 90 S 230 74, 260 82 S 320 62, 350 56 S 408 54, 440 36 S 500 34, 530 20 S 552 22, 560 28";
const DEMO_AREA = `${DEMO_LINE} L560 128 L0 128 Z`;
const DEMO_TEAL =
  "M0 106 L36 86 L72 94 L108 72 L144 84 L180 60 L216 74 L252 50 L288 68 L324 44 L360 62 L396 38 L432 56 L468 32 L504 50 L540 26 L560 38 L560 128 L0 128 Z";
const DEMO_DOTS = [
  [90, 100],
  [170, 90],
  [260, 82],
  [350, 56],
  [440, 36],
  [530, 20],
] as const;

function SlideIcon({ index }: { index: number }) {
  const common = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  if (index === 0) {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="7.6" />
        <circle cx="12" cy="12" r="3.1" />
        <path d="M12 2.6v3M12 18.4v3M2.6 12h3M18.4 12h3" />
      </svg>
    );
  }
  if (index === 1) {
    return (
      <svg {...common}>
        <path d="M3.5 17.5 9 11l4 3.6 7-8.1" />
        <path d="M15.5 6.5H20V11" />
      </svg>
    );
  }
  if (index === 2) {
    return (
      <svg {...common}>
        <path d="M12 3.5a8.5 8.5 0 1 0 8.5 8.5H12Z" />
        <path d="M14.5 3.9A8.5 8.5 0 0 1 20.1 9.5h-5.6Z" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M4 18.5V9M9.5 18.5V5M15 18.5v-6.4M20.5 18.5V7.6" />
    </svg>
  );
}

/** 零作答账号的示例趋势图：暖棕卡片里金色曲线从左到右描出（带「示例图」水印） */
function WeekDemoChart({ label, watermark }: { label: string; watermark: string }) {
  return (
    <div className="ai-demo" role="img" aria-label={label}>
      <span className="ai-demo-tag">{watermark}</span>
      <svg viewBox="0 0 560 128" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <linearGradient id="aiDemoOrange" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffe2a6" stopOpacity="0.92" />
            <stop offset="52%" stopColor="#f3af5c" stopOpacity="0.5" />
            <stop offset="100%" stopColor="#d98b3c" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="aiDemoLine" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#ffcc85" />
            <stop offset="100%" stopColor="#fff2d8" />
          </linearGradient>
          <linearGradient id="aiDemoTeal" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#e8b26c" stopOpacity="0.36" />
            <stop offset="100%" stopColor="#a86d3a" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <path className="ai-demo-teal" d={DEMO_TEAL} fill="url(#aiDemoTeal)" />
        <path className="ai-demo-area" d={DEMO_AREA} fill="url(#aiDemoOrange)" />
        <path
          className="ai-demo-line"
          d={DEMO_LINE}
          pathLength={1}
          fill="none"
          stroke="url(#aiDemoLine)"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {DEMO_DOTS.map(([x, y], i) => (
          <circle
            key={i}
            className="ai-demo-dot"
            cx={x}
            cy={y}
            r={i === DEMO_DOTS.length - 1 ? 3.8 : 2.6}
            fill="#fff4de"
            stroke="#f0a04e"
            strokeWidth="1.4"
            style={{ "--i": i } as CSSProperties}
          />
        ))}
      </svg>
    </div>
  );
}

export function HomeAiShowcase({
  lang,
  stats,
}: {
  lang: HomeLang;
  stats: AiShowcaseStats;
}) {
  const t = COPY[lang];
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const slideCount = t.slides.length;

  // 自动轮播：悬停/聚焦暂停；减少动态偏好时不自动；标签页在后台时不推进
  useEffect(() => {
    if (paused) return;
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      setIndex((i) => (i + 1) % slideCount);
    }, SLIDE_MS);
    return () => window.clearInterval(timer);
  }, [paused, slideCount]);

  const donut = useMemo(() => {
    const radius = 44;
    const circ = 2 * Math.PI * radius;
    let acc = 0;
    return CAUSE_SEGMENTS.map((seg, i) => {
      const len = (circ * seg.pct) / 100;
      const dash = Math.max(0, len - 3.5);
      const item = {
        key: i,
        pct: seg.pct,
        color: seg.color,
        dashArray: `${dash} ${circ - dash}`,
        dashOffset: -acc,
      };
      acc += len;
      return item;
    });
  }, []);

  // 近 7 天柱图 = 真实逐日作答（stats.daily）：未作答的日子 accuracy 为 null → 占位空柱 + 「—」，
  // 不补 0、不拿示例值填充；整窗 0 作答时改画带「示例图」标注的示例趋势图。
  const week = stats.daily;
  const weekHasData = week.answered > 0;
  const weekNote = useMemo(() => {
    if (week.answered === 0) return t.weekNoteNone;
    const parts: string[] = [t.weekNoteSummary(week.answered, week.accuracy ?? 0)];
    const withData = week.days.filter((d) => d.answered > 0 && d.accuracy !== null);
    const best = withData.reduce<(typeof withData)[number] | null>(
      (a, b) => (!a || (b.accuracy ?? 0) > (a.accuracy ?? 0) ? b : a),
      null,
    );
    if (best && best.accuracy !== null) {
      parts.push(t.weekNoteBest(best.accuracy, t.weekLabels[best.weekday]));
    }
    const today = week.days.find((d) => d.isToday);
    if (today && today.answered > 0 && today.accuracy !== null) {
      const avg = week.accuracy ?? 0;
      const cmp: "above" | "below" | "same" =
        today.accuracy > avg ? "above" : today.accuracy < avg ? "below" : "same";
      parts.push(t.weekNoteToday(today.answered, today.accuracy, cmp));
    } else {
      parts.push(t.weekNoteTodayNone);
    }
    return parts.join(lang === "zh" ? "；" : "; ") + (lang === "zh" ? "。" : ".");
  }, [week, t, lang]);

  const memoryLabel = useMemo(() => {
    if (stats.vocabTotal > 0) {
      return `${t.memoryMastered(stats.vocabMastered, stats.vocabTotal)} · ${t.memoryDue(stats.dueVocab)}`;
    }
    return t.memoryEmpty;
  }, [stats, t]);

  return (
    <section className="ai-deck" aria-roledescription="carousel" aria-label={t.title}>
      <header className="flex min-w-0 items-center justify-between gap-3">
        <div className="flex min-w-0 items-baseline gap-2.5">
          <span className="ai-deck-kicker">{t.badge}</span>
          <h2 className="truncate font-serif text-[17px] leading-none text-ink">{t.title}</h2>
          <span className="hidden min-w-0 truncate text-[11px] text-ink-mute md:inline">
            {t.sub}
          </span>
        </div>
        <Link
          href="/insights"
          className="shrink-0 text-[12px] text-ink-mute transition-colors hover:text-accent"
        >
          {t.more} →
        </Link>
      </header>

      <div
        className="ai-stage mt-3"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocusCapture={() => setPaused(true)}
        onBlurCapture={() => setPaused(false)}
      >
        <div
          className="ai-track"
          style={{ transform: `translate3d(-${index * 100}%, 0, 0)` }}
          aria-live="off"
        >
          {t.slides.map((slide, i) => {
            // 图 1/3/4 是示意画像；图 2 只在整窗零作答时才显示示例图
            const isDemo = i !== 1 || !weekHasData;
            const noteText = i === 1 ? weekNote : slide.note;
            return (
              <article
                key={slide.chip}
                className={`ai-slide${i === index ? " is-active" : ""}`}
                aria-hidden={i !== index}
                aria-roledescription="slide"
                aria-label={`${i + 1} / ${slideCount}`}
              >
                <div className="ai-slide-head">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className={`ai-slide-ic tile-${["rose", "amber", "sky", "jade"][i]}`}>
                      <SlideIcon index={i} />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[13.5px] font-semibold leading-tight text-ink">
                        {slide.title}
                      </p>
                      <p className="mt-0.5 truncate text-[10.5px] leading-tight text-ink-mute">
                        {slide.desc}
                      </p>
                    </div>
                  </div>
                  <div className="ai-slide-tags">
                    {isDemo && (
                      <span className="ai-demo-badge" title={t.demoAria}>
                        {t.demoTag}
                      </span>
                    )}
                    <span className="ai-chip">{slide.chip}</span>
                  </div>
                </div>

                <div className="ai-slide-body">
                  {/* 1) 薄弱点诊断：五项能力横条（示例画像） */}
                  {i === 0 && (
                    <div className="ai-bars">
                      {WEAK_BARS.map((bar, bi) => (
                        <div key={bi} className="ai-bar-row" style={{ "--i": bi } as CSSProperties}>
                          <span className="ai-bar-label">{t.weak[bi]}</span>
                          <span className="ai-bar-track">
                            <span
                              className={`ai-bar-fill${bar.low ? " is-low" : ""}`}
                              style={{ width: `${bar.value}%` }}
                            />
                          </span>
                          <span className={`ai-bar-val${bar.low ? " is-low" : ""}`}>
                            {bar.value}
                          </span>
                          {bar.low && <span className="ai-bar-flag">{t.weakLow}</span>}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* 2) 近 7 天正确率：真实数据柱图；零作答时显示带「示例图」的示例曲线 */}
                  {i === 1 && (
                    <div className="ai-cols-wrap">
                      {weekHasData ? (
                        <div className="ai-cols">
                          {week.days.map((d, wi) => (
                            <div
                              key={d.date}
                              className={`ai-col${d.isToday ? " is-now" : ""}${d.accuracy === null ? " is-empty" : ""}`}
                              style={{ "--h": `${barHeightPx(d.accuracy)}px`, "--i": wi } as CSSProperties}
                              title={t.weekTitle(d.date, d.answered, d.accuracy)}
                            >
                              <span className="ai-col-val">{d.accuracy === null ? "—" : `${d.accuracy}%`}</span>
                              <span className="ai-col-bar" />
                              <span className="ai-col-day">{t.weekLabels[d.weekday]}</span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <WeekDemoChart label={t.weekEmptyCaption} watermark={t.demoTag} />
                      )}
                      <p className="ai-cols-cap">
                        <span>{weekHasData ? t.weekLegend : t.weekEmptyTitle}</span>
                        <span>
                          {t.accuracyNow} <b>{stats.totalAnswered >= 5 ? `${stats.accuracy}%` : "—"}</b>
                        </span>
                      </p>
                    </div>
                  )}

                  {/* 3) 错题归因：环形图 + 图例（示例画像，暖色淡彩） */}
                  {i === 2 && (
                    <div className="ai-donut-wrap">
                      <div className="ai-donut">
                        <svg viewBox="0 0 120 120" aria-hidden="true">
                          <circle cx="60" cy="60" r="44" fill="none" stroke="#f6eae4" strokeWidth="15" />
                          <g transform="rotate(-90 60 60)">
                            {donut.map((seg) => (
                              <circle
                                key={seg.key}
                                className="ai-donut-seg"
                                cx="60"
                                cy="60"
                                r="44"
                                fill="none"
                                stroke={seg.color}
                                strokeWidth="15"
                                strokeDashoffset={seg.dashOffset}
                                style={
                                  {
                                    "--dash": seg.dashArray,
                                    "--i": seg.key,
                                  } as CSSProperties
                                }
                              />
                            ))}
                          </g>
                        </svg>
                        <div className="ai-donut-center">
                          <b>36</b>
                          <span>{t.causeCenter}</span>
                        </div>
                      </div>
                      <ul className="ai-legend">
                        {CAUSE_SEGMENTS.map((seg, si) => (
                          <li key={si}>
                            <span className="ai-legend-dot" style={{ background: seg.color }} />
                            <span className="ai-legend-name">{t.causes[si]}</span>
                            <span className="ai-legend-pct">{seg.pct}%</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* 4) 词汇记忆曲线（示例画像；左侧词汇进度为真实数据） */}
                  {i === 3 && (
                    <div className="ai-mem">
                      <div className="ai-mem-side">
                        <p className="ai-mem-rate">
                          78<span>%</span>
                        </p>
                        <p className="ai-mem-rate-lbl">{t.memoryRate}</p>
                        <p className="ai-mem-sub">{memoryLabel}</p>
                      </div>
                      <div className="ai-mem-chart">
                        <svg viewBox="0 0 560 132" aria-hidden="true">
                          <defs>
                            <linearGradient id="aiMemFill" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#c0564a" stopOpacity="0.22" />
                              <stop offset="100%" stopColor="#c0564a" stopOpacity="0" />
                            </linearGradient>
                          </defs>
                          {[28, 70, 112].map((y) => (
                            <line
                              key={y}
                              x1="24"
                              x2="536"
                              y1={y}
                              y2={y}
                              stroke="#efe3d8"
                              strokeWidth="1"
                              strokeDasharray={y === 112 ? undefined : "3 5"}
                            />
                          ))}
                          <path className="ai-mem-area" d={MEM_AREA} fill="url(#aiMemFill)" />
                          <path
                            className="ai-mem-line"
                            d={MEM_LINE}
                            pathLength={1}
                            fill="none"
                            stroke="#b8483a"
                            strokeWidth="2.6"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                          {MEM_POINTS.map((p, pi) => (
                            <circle
                              key={pi}
                              className="ai-mem-dot"
                              cx={p.x}
                              cy={p.y}
                              r={p.r}
                              fill="#fffdf8"
                              stroke="#b8483a"
                              strokeWidth={pi === 2 ? 2.8 : 2}
                              style={{ "--i": pi } as CSSProperties}
                            />
                          ))}
                          <text
                            className="ai-mem-tag"
                            x="280"
                            y="58"
                            textAnchor="middle"
                            fontSize="15"
                            fontWeight="700"
                            fill="#b8483a"
                          >
                            78%
                          </text>
                          {MEM_POINTS.map((p, pi) => (
                            <text key={pi} className="ai-mem-day" x={p.x} y="127" textAnchor="middle" fontSize="11" fill="#8a7a6b">
                              {t.memoryDays[pi]}
                            </text>
                          ))}
                        </svg>
                      </div>
                    </div>
                  )}
                </div>

                {noteText && (
                  <p className="ai-slide-note">
                    <svg viewBox="0 0 12 12" aria-hidden="true">
                      <path
                        d="M6 1.2 7.4 4.4l3.4.3-2.6 2.2.8 3.4L6 8.5 3 10.3l.8-3.4L1.2 4.7l3.4-.3Z"
                        fill="currentColor"
                      />
                    </svg>
                    <span>{noteText}</span>
                  </p>
                )}
              </article>
            );
          })}
        </div>
      </div>

      <footer className="mt-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5" role="tablist" aria-label={t.dotsAria}>
          {t.slides.map((slide, i) => (
            <button
              key={slide.chip}
              type="button"
              role="tab"
              aria-selected={i === index}
              aria-label={slide.chip}
              className={`ai-dot${i === index ? " is-on" : ""}`}
              onClick={() => setIndex(i)}
            />
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            className="ai-nav"
            aria-label={t.prev}
            onClick={() => setIndex((i) => (i - 1 + slideCount) % slideCount)}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M9.8 3.6 5.4 8l4.4 4.4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button
            type="button"
            className="ai-nav"
            aria-label={t.next}
            onClick={() => setIndex((i) => (i + 1) % slideCount)}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M6.2 3.6 10.6 8l-4.4 4.4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </footer>
    </section>
  );
}
