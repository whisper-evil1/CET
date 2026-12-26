"use client";

/**
 * 错题页（/mistakes）的互动数据图表（纸上仪表风 · 与 /insights、/vocab/stats 共用令牌）。
 *
 * 设计目标：把原来静态的环形/条形图换成「可悬停、可点按、可键盘、可点击下钻到清单」的仪表，
 * 并全部带入场动效：
 *   - AccuracySplitRing：对错构成（弧段悬停/点按/← → 切换，中心读数联动）；
 *   - TypeAccuracyBoard：题型正确率（逐条入场填充 + 悬停明细条 + 点击只看该题型错题）；
 *   - WrongChoiceRing：易误选选项环（悬停看占比 + 点选项筛选清单）；
 *   - PaperBoard：出错最多卷子（条形生长 + 点击只看该卷错题）；
 *   - MistakeRhythm：近 14 天错题节奏（柱体错峰生长 + 悬停/按住拖动/方向键看当天）。
 *
 * 颜色走浅色信号色（青 / 靛蓝 / 琥珀 / 朱砂），与 student-data-css 的「纸上仪表」一致；
 * 动画类 .sd-fill/.sd-grow/.sd-donut-in/.sd-core-rot/.sd-pop/.sd-ping 来自该样式表，
 * 因此调用方需把组件放进 .sd-root.sd-embed（继承 --sd-* 变量）。
 */

import { useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Link } from "next-view-transitions";

const CH = {
  teal: "#0e8a80",
  tealB: "#14b8a6",
  blue: "#2563eb",
  blueB: "#60a5fa",
  amber: "#c2740c",
  amberB: "#f59e0b",
  orange: "#dc5a2a",
  green: "#0f8f63",
  greenB: "#34d399",
  red: "#c2402f",
  redB: "#e8674f",
  violet: "#6d5ef2",
  violetB: "#9b8cff",
};

/* ================================================================
   一、对错构成环（替代原静态 DonutGauge）
   ================================================================ */

export function AccuracySplitRing({
  correct,
  wrong,
  accuracy,
}: {
  correct: number;
  wrong: number;
  accuracy: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  const total = Math.max(correct + wrong, 0);
  const denom = Math.max(total, 1);

  const segs = [
    {
      key: "correct",
      label: "答对",
      value: correct,
      color: "url(#mkSplitOk)",
      swatch: `linear-gradient(135deg, ${CH.teal}, ${CH.green})`,
    },
    {
      key: "wrong",
      label: "答错",
      value: wrong,
      color: "url(#mkSplitBad)",
      swatch: `linear-gradient(135deg, ${CH.amberB}, ${CH.red})`,
    },
  ].filter((s) => s.value > 0);

  if (total === 0 || segs.length === 0) {
    return (
      <p className="py-8 text-center text-[12px] leading-relaxed text-ink-mute">
        还没有作答记录；答完第一套卷子，这里会画出对错构成。
      </p>
    );
  }

  const active = hover ?? pinned;
  const activeSeg = active != null ? segs[active] : null;
  const r = 58;
  const c = 2 * Math.PI * r;
  const pctOf = (v: number) => (total ? Math.round((v / total) * 100) : 0);

  let acc = 0;
  const move = (delta: number) => {
    const base = active ?? 0;
    const next = (base + delta + segs.length) % segs.length;
    setPinned(next);
    setHover(null);
  };

  return (
    <div
      className="flex w-full flex-col items-center rounded-[10px] outline-none focus-visible:ring-2 focus-visible:ring-[rgba(14,138,128,.35)]"
      tabIndex={0}
      role="group"
      aria-label="对错构成环形图；悬停、点按分段或按左右方向键切换，Esc 取消固定"
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          move(-1);
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          move(1);
        } else if (e.key === "Escape") {
          setPinned(null);
          setHover(null);
        }
      }}
    >
      <div className="relative h-[158px] w-[158px] shrink-0">
        <svg
          viewBox="0 0 144 144"
          className="h-full w-full -rotate-90"
          role="img"
          aria-label={`对错构成：答对 ${correct} 题，答错 ${wrong} 题，正确率 ${accuracy}%`}
        >
          <defs>
            <linearGradient id="mkSplitOk" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor={CH.teal} />
              <stop offset="1" stopColor={CH.green} />
            </linearGradient>
            <linearGradient id="mkSplitBad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor={CH.amberB} />
              <stop offset="1" stopColor={CH.red} />
            </linearGradient>
            <radialGradient id="mkSplitHalo" cx="50%" cy="50%" r="50%">
              <stop offset="0" stopColor={CH.teal} stopOpacity="0.1" />
              <stop offset="1" stopColor={CH.teal} stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle cx="72" cy="72" r="64" fill="url(#mkSplitHalo)" />
          <circle
            className="sd-core-rot"
            cx="72"
            cy="72"
            r="67"
            fill="none"
            stroke="rgba(14,138,128,.36)"
            strokeWidth="1"
            strokeDasharray="1.5 6"
            style={{ transformOrigin: "72px 72px" }}
          />
          <circle cx="72" cy="72" r={r} fill="none" stroke="rgba(23,24,26,.08)" strokeWidth="12" />
          <g className="sd-donut-in" style={{ transformOrigin: "72px 72px" }}>
            {segs.map((s, i) => {
              const len = (s.value / denom) * c;
              const dash = `${len} ${c - len}`;
              const offset = -acc;
              acc += len;
              const on = active === i;
              return (
                <circle
                  key={s.key}
                  cx="72"
                  cy="72"
                  r={r}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={on ? 15 : 12}
                  strokeDasharray={dash}
                  strokeDashoffset={offset}
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover((v) => (v === i ? null : v))}
                  onClick={() => setPinned((v) => (v === i ? null : i))}
                  style={{
                    cursor: "pointer",
                    opacity: active == null || on ? 1 : 0.25,
                    transition: "opacity .18s ease, stroke-width .18s ease",
                    filter: "drop-shadow(0 2px 3px rgba(23,24,26,.18))",
                  }}
                />
              );
            })}
          </g>
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span
            key={active ?? "all"}
            className="sd-pop leading-none text-ink"
            style={{
              fontFamily: "var(--sd-num, sans-serif)",
              fontWeight: 700,
              fontSize: 30,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {activeSeg ? `${pctOf(activeSeg.value)}%` : `${accuracy}%`}
          </span>
          <span className="mt-1 text-[10.5px] text-ink-mute">
            {activeSeg ? `${activeSeg.label} · ${activeSeg.value} 题` : "总正确率"}
          </span>
        </div>
      </div>

      <ul className="mt-3 w-full space-y-1.5 text-[12px]">
        {segs.map((s, i) => {
          const on = active === i;
          return (
            <li
              key={s.key}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover((v) => (v === i ? null : v))}
              onClick={() => setPinned((v) => (v === i ? null : i))}
              className={`flex cursor-default items-center justify-between gap-2 rounded-[8px] px-2 py-1 transition-colors ${
                on ? "bg-paper-deep/75" : ""
              }`}
            >
              <span className="flex items-center gap-2 text-ink-soft">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.swatch }} />
                {s.label}
              </span>
              <span className="font-mono text-[11.5px] text-ink">
                {s.value}
                <span className="ml-1.5 text-[10px] text-ink-mute">{pctOf(s.value)}%</span>
              </span>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 w-full text-center text-[10px] text-ink-mute">
        悬停 / 点按分段查看；点圆环可钉住，Esc 取消
      </p>
    </div>
  );
}

/* ================================================================
   二、题型正确率看板（替代原 RankedBars，可下钻到清单）
   ================================================================ */

export type TypeAccuracyCell = {
  type: string;
  answered: number;
  correct: number;
  wrong: number;
  accuracy: number;
};

export function TypeAccuracyBoard({
  cells,
  hrefBase = "/mistakes",
  wrongTotal = 0,
}: {
  cells: TypeAccuracyCell[];
  hrefBase?: string;
  wrongTotal?: number;
}) {
  const [active, setActive] = useState<number | null>(null);
  const sorted = [...cells]
    .filter((c) => c.answered > 0)
    .sort((a, b) => a.accuracy - b.accuracy || b.wrong - a.wrong)
    .slice(0, 8);

  if (sorted.length === 0) {
    return (
      <p className="py-8 text-center text-[12px] leading-relaxed text-ink-mute">
        还没有题型作答记录；完成一套卷子后，这里会按正确率排出你的薄弱题型。
      </p>
    );
  }

  const cur = active != null ? sorted[active] : null;
  const tier = (acc: number) =>
    acc >= 80
      ? { bg: `linear-gradient(90deg, ${CH.green}, ${CH.teal})`, shadow: "0 1px 3px rgba(15,143,99,.3)" }
      : acc >= 60
        ? { bg: `linear-gradient(90deg, ${CH.amberB}, ${CH.amber})`, shadow: "0 1px 3px rgba(194,116,12,.3)" }
        : { bg: `linear-gradient(90deg, ${CH.orange}, ${CH.red})`, shadow: "0 1px 3px rgba(194,64,47,.3)" };

  return (
    <div className="w-full">
      <ul className="space-y-1">
        {sorted.map((c, i) => {
          const t = tier(c.accuracy);
          const on = active === i;
          const thin = c.answered < 5;
          return (
            <li key={c.type}>
              <Link
                href={`${hrefBase}?type=${encodeURIComponent(c.type)}#mistakes-list`}
                title={`只看「${c.type}」的错题`}
                aria-label={`${c.type}：正确率 ${c.accuracy}%，错 ${c.wrong} 道 / 作答 ${c.answered} 道；点击只看这类错题`}
                onMouseEnter={() => setActive(i)}
                onMouseLeave={() => setActive((v) => (v === i ? null : v))}
                onFocus={() => setActive(i)}
                onBlur={() => setActive((v) => (v === i ? null : v))}
                className="-mx-1.5 block rounded-[8px] px-1.5 py-1.5 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[rgba(14,138,128,.35)]"
                style={{ background: on ? "rgba(14,138,128,.07)" : "transparent" }}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="font-mono text-[9.5px] text-ink-mute">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span className="truncate text-[12.5px] text-ink">
                      {c.type}
                      {thin && <span className="ml-1.5 text-[10px] text-ink-mute">样本仅 {c.answered} 题</span>}
                    </span>
                  </span>
                  <span
                    className="shrink-0 font-mono text-[12px] text-ink"
                    style={{ fontFamily: "var(--sd-num, sans-serif)", fontVariantNumeric: "tabular-nums" }}
                  >
                    {c.accuracy}%
                    <span className="ml-1.5 font-sans text-[10px] font-normal text-ink-mute">
                      错 {c.wrong}/{c.answered}
                    </span>
                  </span>
                </div>
                <span
                  className="relative mt-1.5 block h-[6px] w-full rounded-full"
                  style={{ background: "rgba(23,24,26,.08)" }}
                >
                  <span
                    className="sd-fill block h-full rounded-full"
                    style={
                      {
                        width: `${c.accuracy}%`,
                        background: t.bg,
                        boxShadow: t.shadow,
                        opacity: thin ? 0.5 : 1,
                        "--d": `${i * 45}ms`,
                      } as CSSProperties
                    }
                  />
                  {[60, 80].map((m) => (
                    <span
                      key={m}
                      aria-hidden="true"
                      style={{
                        position: "absolute",
                        left: `${m}%`,
                        top: 0,
                        bottom: 0,
                        width: 1,
                        background: "rgba(23,24,26,.18)",
                      }}
                    />
                  ))}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <div
        className="mt-3 min-h-[38px] rounded-[10px] border border-line-soft bg-paper-deep/60 px-3 py-2 text-[11px] leading-relaxed text-ink-soft"
        aria-live="polite"
      >
        {cur ? (
          <>
            <span className="font-medium text-ink">{cur.type}</span> · 正确率{" "}
            <span className="font-mono font-semibold" style={{ color: "#0b6f67" }}>
              {cur.accuracy}%
            </span>
            {` · 答对 ${cur.correct} / 作答 ${cur.answered} 题 · 错 ${cur.wrong} 道`}
            {wrongTotal > 0 && `（占全部错题 ${Math.round((cur.wrong / wrongTotal) * 100)}%）`}
            {` · 样本${cur.answered >= 5 ? "充足" : "偏少，仅供参考"} · 点击只看这类错题`}
          </>
        ) : (
          <span className="text-ink-mute">悬停或聚焦任意题型查看明细；点一下只看这类错题</span>
        )}
      </div>
    </div>
  );
}

/* ================================================================
   三、易误选选项环
   ================================================================ */

export function WrongChoiceRing({
  rows,
  totalWrong,
  hrefBase = "/mistakes",
}: {
  rows: { choice: string; count: number }[];
  totalWrong: number;
  hrefBase?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);

  const palette: [string, string][] = [
    [CH.amberB, CH.orange],
    [CH.blue, CH.blueB],
    [CH.teal, CH.tealB],
    [CH.violet, CH.violetB],
    [CH.red, CH.redB],
    [CH.green, CH.greenB],
  ];
  const top = rows.slice(0, 6);
  if (top.length === 0) {
    return (
      <p className="py-8 text-center text-[12px] leading-relaxed text-ink-mute">
        还没有误选记录；答错后这里会统计你最容易栽在哪个选项上。
      </p>
    );
  }

  const total = Math.max(
    top.reduce((s, x) => s + x.count, 0),
    1,
  );
  const active = hover ?? pinned;
  const activeRow = active != null ? top[active] : null;
  const topRow = top[0];
  const pct = (n: number) => Math.round((n / total) * 100);
  const r = 54;
  const c = 2 * Math.PI * r;
  let acc = 0;

  return (
    <div className="flex w-full flex-col items-center">
      <div className="relative h-[150px] w-[150px] shrink-0">
        <svg
          viewBox="0 0 144 144"
          className="h-full w-full -rotate-90"
          role="img"
          aria-label={`易误选选项环形：${top.map((x) => `选项 ${x.choice} ${x.count} 次`).join("、")}`}
        >
          <defs>
            {top.map((x, i) => (
              <linearGradient key={x.choice} id={`mkWc${i}`} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor={palette[i % palette.length][0]} />
                <stop offset="1" stopColor={palette[i % palette.length][1]} />
              </linearGradient>
            ))}
          </defs>
          <circle
            className="sd-core-rot"
            cx="72"
            cy="72"
            r="66"
            fill="none"
            stroke="rgba(14,138,128,.32)"
            strokeWidth="1"
            strokeDasharray="1.5 6"
            style={{ transformOrigin: "72px 72px" }}
          />
          <circle cx="72" cy="72" r={r} fill="none" stroke="rgba(23,24,26,.08)" strokeWidth="11" />
          <g className="sd-donut-in" style={{ transformOrigin: "72px 72px" }}>
            {top.map((x, i) => {
              const len = (x.count / total) * c;
              const dash = `${len} ${c - len}`;
              const offset = -acc;
              acc += len;
              const on = active === i;
              return (
                <circle
                  key={x.choice}
                  cx="72"
                  cy="72"
                  r={r}
                  fill="none"
                  stroke={`url(#mkWc${i})`}
                  strokeWidth={on ? 14 : 11}
                  strokeDasharray={dash}
                  strokeDashoffset={offset}
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover((v) => (v === i ? null : v))}
                  onClick={() => setPinned((v) => (v === i ? null : i))}
                  style={{
                    cursor: "pointer",
                    opacity: active == null || on ? 1 : 0.25,
                    transition: "opacity .18s ease, stroke-width .18s ease",
                    filter: "drop-shadow(0 2px 3px rgba(23,24,26,.16))",
                  }}
                />
              );
            })}
          </g>
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span
            key={active ?? "top"}
            className="sd-pop leading-none text-ink"
            style={{
              fontFamily: "var(--sd-num, sans-serif)",
              fontWeight: 700,
              fontSize: 28,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {pct(activeRow ? activeRow.count : topRow.count)}%
          </span>
          <span className="mt-1 max-w-[110px] truncate px-1 text-center text-[10.5px] text-ink-mute">
            {activeRow ? `选项 ${activeRow.choice} · ${activeRow.count} 次` : `最易误选 · 选项 ${topRow.choice}`}
          </span>
        </div>
      </div>

      <ul className="mt-3 w-full space-y-1 text-[11.5px]">
        {top.map((x, i) => {
          const on = active === i;
          const [c1] = palette[i % palette.length];
          return (
            <li key={x.choice}>
              <Link
                href={`${hrefBase}?choice=${encodeURIComponent(x.choice)}#mistakes-list`}
                title={`只看误选选项 ${x.choice} 的错题`}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover((v) => (v === i ? null : v))}
                onFocus={() => setHover(i)}
                onBlur={() => setHover((v) => (v === i ? null : v))}
                className={`flex items-center justify-between gap-2 rounded-[8px] px-2 py-1 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[rgba(14,138,128,.35)] ${
                  on ? "bg-paper-deep/75" : ""
                }`}
              >
                <span className="flex min-w-0 items-center gap-2 text-ink-soft">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: c1 }} />
                  <span className="truncate">选项 {x.choice}</span>
                  <span className="shrink-0 text-[10px] text-ink-mute">· {pct(x.count)}%</span>
                </span>
                <span className="shrink-0 font-mono text-[11px] text-ink">
                  {x.count} 次<span className="ml-1 text-accent">→</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 w-full text-center text-[10px] text-ink-mute">
        悬停看占比；点选项只看这类误选（合计误选 {totalWrong} 次）
      </p>
    </div>
  );
}

/* ================================================================
   四、出错最多的卷子
   ================================================================ */

export function PaperBoard({
  rows,
  totalWrong,
  hrefBase = "/mistakes",
}: {
  rows: { paperId: string; title: string; wrongCount: number }[];
  totalWrong: number;
  hrefBase?: string;
}) {
  const top = rows.slice(0, 4);
  if (top.length === 0) {
    return (
      <p className="py-8 text-center text-[12px] leading-relaxed text-ink-mute">
        还没有按卷子归类的错题记录。
      </p>
    );
  }
  const max = Math.max(...top.map((r) => r.wrongCount), 1);
  return (
    <div className="w-full">
      <ul className="space-y-1.5">
        {top.map((r, i) => {
          const pct = totalWrong ? Math.round((r.wrongCount / totalWrong) * 100) : 0;
          return (
            <li key={r.paperId}>
              <Link
                href={`${hrefBase}?paper=${encodeURIComponent(r.title)}#mistakes-list`}
                title={`只看《${r.title}》的错题`}
                className="group block rounded-[9px] border border-transparent px-2 py-1.5 outline-none transition-colors hover:border-line hover:bg-paper-deep/60 focus-visible:ring-2 focus-visible:ring-[rgba(14,138,128,.35)]"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="font-mono text-[9.5px] text-ink-mute">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span className="truncate text-[12px] text-ink-soft group-hover:text-ink">{r.title}</span>
                  </span>
                  <span className="shrink-0 font-mono text-[11px] text-ink">
                    {r.wrongCount} 道
                    <span className="ml-1.5 text-[10px] text-ink-mute">{pct}%</span>
                  </span>
                </div>
                <span
                  className="relative mt-1.5 block h-[5px] overflow-hidden rounded-full"
                  style={{ background: "rgba(23,24,26,.08)" }}
                >
                  <span
                    className="sd-fill block h-full rounded-full"
                    style={
                      {
                        width: `${Math.max((r.wrongCount / max) * 100, 4)}%`,
                        background: `linear-gradient(90deg, ${CH.blue}, ${CH.teal})`,
                        boxShadow: "0 1px 3px rgba(37,99,235,.28)",
                        "--d": `${i * 55}ms`,
                      } as CSSProperties
                    }
                  />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-[10px] text-ink-mute">条长按该卷错题数归一；点一套卷子只看它的错题</p>
    </div>
  );
}

/* ================================================================
   五、近 14 天错题节奏
   ================================================================ */

export function MistakeRhythm({
  points,
}: {
  points: { key: string; label: string; count: number }[];
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const n = points.length;
  const max = Math.max(...points.map((p) => p.count), 1);
  const total = points.reduce((s, p) => s + p.count, 0);
  const hasData = total > 0;
  const activeIdx = hover ?? pinned;
  const active = activeIdx != null ? points[activeIdx] : null;
  const H = 88;

  const pick = (clientX: number) => {
    const el = rowRef.current;
    if (!el || n === 0) return null;
    const r = el.getBoundingClientRect();
    if (r.width <= 0) return null;
    return Math.min(Math.max(Math.floor(((clientX - r.left) / r.width) * n), 0), n - 1);
  };

  return (
    <div className="w-full">
      <div
        role="group"
        tabIndex={0}
        aria-label={`近 ${n} 天错题节奏柱状图；悬停、按住拖动或按左右方向键看每天新增，Esc 取消固定`}
        className="rounded-[6px] outline-none focus-visible:ring-2 focus-visible:ring-[rgba(14,138,128,.35)]"
        onPointerLeave={() => setHover(null)}
        onPointerMove={(e) => {
          if (e.pointerType === "touch") return;
          const i = pick(e.clientX);
          if (i != null) setHover(i);
        }}
        onPointerDown={(e) => {
          const i = pick(e.clientX);
          if (i == null) return;
          setPinned(i);
          setHover(i);
          try {
            (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
          } catch {
            /* 老内核无 pointer capture */
          }
        }}
        onPointerUp={(e) => {
          try {
            (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
          } catch {
            /* 同上 */
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setPinned(null);
            setHover(null);
            return;
          }
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          const base = activeIdx ?? n - 1;
          const next = Math.min(Math.max(base + (e.key === "ArrowRight" ? 1 : -1), 0), n - 1);
          setPinned(next);
          setHover(null);
        }}
        onBlur={() => setHover(null)}
      >
        <div ref={rowRef} className="flex w-full items-end gap-[4px]" style={{ height: H + 18 }}>
          {points.map((p, i) => {
            const h = p.count ? Math.max(Math.round((p.count / max) * H), 4) : 0;
            const on = activeIdx === i;
            const showLabel = i === 0 || i === n - 1 || i === Math.floor((n - 1) / 2);
            return (
              <div
                key={p.key}
                className="flex min-w-0 flex-1 cursor-pointer flex-col items-center justify-end"
                style={{ height: H + 18 }}
                onMouseEnter={() => setHover(i)}
                onClick={() => setPinned((v) => (v === i ? null : i))}
              >
                {p.count > 0 ? (
                  <span
                    className="sd-grow rounded-t-[3px]"
                    style={
                      {
                        height: h,
                        width: "66%",
                        maxWidth: 22,
                        "--d": `${i * 26}ms`,
                        background: on
                          ? `linear-gradient(180deg, #fbbf24, ${CH.orange})`
                          : `linear-gradient(180deg, ${CH.amberB}, ${CH.orange})`,
                        opacity: activeIdx == null || on ? 0.95 : 0.4,
                        transition: "opacity .15s ease",
                        boxShadow: on ? "0 2px 10px rgba(194,116,12,.45)" : "0 1px 4px rgba(194,116,12,.18)",
                      } as CSSProperties
                    }
                  />
                ) : (
                  <span
                    style={{
                      height: 3,
                      width: "42%",
                      maxWidth: 12,
                      borderRadius: 2,
                      background: on ? CH.amber : "rgba(23,24,26,.16)",
                      transition: "background .15s ease",
                    }}
                  />
                )}
                <span className="mt-1 h-3 text-[8.5px] leading-3 text-ink-mute">
                  {showLabel ? p.label.slice(3) : "\u00a0"}
                </span>
              </div>
            );
          })}
        </div>
      </div>
      <div
        className="mt-2 min-h-[34px] rounded-[10px] border border-line-soft bg-paper-deep/60 px-3 py-2 text-[11px] leading-relaxed text-ink-soft"
        aria-live="polite"
      >
        {active ? (
          <>
            <span className="font-mono text-ink">{active.key}</span> ·{" "}
            {active.count > 0 ? (
              <>
                新增错题{" "}
                <span className="font-mono font-semibold" style={{ color: "#a64b0a" }}>
                  {active.count} 道
                </span>
              </>
            ) : (
              "当天没有新增错题"
            )}
          </>
        ) : hasData ? (
          <>
            近 {n} 天新增 {total} 道错题，峰值 {max} 道/天；悬停或拖动查看每天
          </>
        ) : (
          <>近 {n} 天没有新增错题；更早的错题仍在下方收纳清单里，可检索回看</>
        )}
      </div>
    </div>
  );
}
