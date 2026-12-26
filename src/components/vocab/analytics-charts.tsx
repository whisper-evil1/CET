"use client";

/**
 * 单词学习数据的图形组件（交互版 · 纸上仪器风）。
 *
 * 为什么不用图表库：项目要兼容到 Chrome 80 / Safari 13，且全站零图片、零第三方 JS，
 * 引一个 60KB 的图表库只为画几个柱子和环并不划算。这里用 SVG + flex 手写，
 * 服务端直出（客户端组件也会被 SSR，无 JS 时仍是一张完整静态图），
 * 手机上也不会因为 canvas 缩放糊掉。
 *
 * 交互：
 *   - 掌握度环：悬停 / 点击圆环或图例 / 方向键，中心读数切到对应分段并高亮；
 *     点一下固定，Esc 取消；中心数字切换时弹一下。
 *   - 近 14 天复习量：悬停 / 点按 / 按住拖动 / 方向键，查看当天复习、答对、答错明细；
 *     柱子依次从基线长出来。
 *   - 未来 7 天到期：悬停 / 点按 / 按住拖动 / 方向键，查看当天到期词数；柱子生长入场。
 *   - 记忆保持 / 覆盖：行悬停高亮；进度条展开入场。
 *
 * 颜色（信号青 / 靛蓝 / 琥珀 / 绿 / 朱砂）与文字色在暖纸底上取高对比；
 * 动效全部走 student-data-css.ts 里的 .sd-* 动画类，并尊重 prefers-reduced-motion。
 *
 * 注意：e2e-arcade-create.mjs 对 /vocab/stats 的断言依赖
 *   main 里第一个 svg 的 circle[stroke-dasharray]（= 本文件的掌握度环，页面要让
 *   它排在 main 内所有图标之前）、span 的「n%」、div[style*=height] 的柱高、
 *   ul li 里的「n% / —」行 —— 改样式时这些 DOM 结构不要动。
 */

import { useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { CoverageRow, ForecastPoint, RetentionBucket, TrendPoint } from "@/lib/vocab-analytics";

/** 浅色信号色（与 student-data-css.ts 中的 --ch-* 对应） */
const C = {
  teal: "#0e8a80",
  tealB: "#14b8a6",
  blue: "#2563eb",
  amber: "#c2740c",
  amberB: "#f59e0b",
  orange: "#dc5a2a",
  green: "#0f8f63",
  red: "#c2402f",
};

/* ---------------- 掌握度环形 ---------------- */

export function MasteryDonut({
  mastered,
  learning,
  fresh,
}: {
  mastered: number;
  learning: number;
  fresh: number;
}) {
  // 三段必须先算好再求和：fresh 是 learning 的子集，直接相加会把总数算大，
  // 环上每一段的占比随之缩水（上一版就是这样少了将近一半）。
  const segs = [
    {
      value: mastered,
      color: "url(#sdDonA)",
      swatch: `linear-gradient(135deg, ${C.teal}, ${C.green})`,
      label: "已掌握",
    },
    {
      value: Math.max(learning - fresh, 0),
      color: "url(#sdDonB)",
      swatch: `linear-gradient(135deg, ${C.blue}, #3b82f6)`,
      label: "学习中",
    },
    {
      value: fresh,
      color: "url(#sdDonC)",
      swatch: `linear-gradient(135deg, ${C.amberB}, ${C.orange})`,
      label: "未开始",
    },
  ];
  const sum = segs.reduce((s, x) => s + x.value, 0);
  const total = Math.max(sum, 1);
  const r = 58;
  const c = 2 * Math.PI * r;
  const pctOf = (v: number) => (sum > 0 ? Math.round((v / sum) * 100) : 0);

  const [hover, setHover] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  const active = hover ?? pinned;
  const centerPct = active == null ? pctOf(mastered) : pctOf(segs[active].value);
  const centerLabel = active == null ? "已掌握" : segs[active].label;

  const move = (delta: number) => {
    const base = active ?? 0;
    const next = (base + delta + segs.length) % segs.length;
    setPinned(next);
    setHover(null);
  };

  let acc = 0;
  return (
    <div
      className="flex w-full items-center gap-3 rounded-[10px] outline-none focus-visible:ring-2 focus-visible:ring-[rgba(14,138,128,.35)]"
      tabIndex={0}
      role="group"
      aria-label="掌握度环形图；悬停、点按分段或按左右方向键查看，Esc 取消固定"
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
      <div className="relative h-[156px] w-[156px] shrink-0">
        <svg
          viewBox="0 0 144 144"
          className="h-full w-full -rotate-90"
          role="img"
          aria-label={`掌握度环形：已掌握 ${mastered}、学习中 ${segs[1].value}、未开始 ${fresh}`}
        >
          <defs>
            <linearGradient id="sdDonA" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor={C.teal} />
              <stop offset="1" stopColor={C.green} />
            </linearGradient>
            <linearGradient id="sdDonB" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor={C.blue} />
              <stop offset="1" stopColor="#3b82f6" />
            </linearGradient>
            <linearGradient id="sdDonC" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor={C.amberB} />
              <stop offset="1" stopColor={C.orange} />
            </linearGradient>
          </defs>
          {/* 外圈虚线刻度（缓慢旋转） */}
          <circle
            className="sd-core-rot"
            cx="72"
            cy="72"
            r="67"
            fill="none"
            stroke="rgba(14,138,128,.38)"
            strokeWidth="1"
            strokeDasharray="1.5 6"
            style={{ transformOrigin: "72px 72px" }}
          />
          {/* 轨道 */}
          <circle cx="72" cy="72" r={r} fill="none" stroke="rgba(23,24,26,.08)" strokeWidth="12" />
          <g className="sd-donut-in" style={{ transformOrigin: "72px 72px" }}>
            {segs.map((s, i) => {
              const len = (s.value / total) * c;
              const dash = `${len} ${c - len}`;
              const offset = -acc;
              acc += len;
              if (s.value <= 0) return null;
              const on = active === i;
              return (
                <circle
                  key={s.label}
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
                    opacity: active == null || active === i ? 1 : 0.25,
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
            {centerPct}%
          </span>
          <span className="mt-1 text-[10.5px] text-ink-mute">{centerLabel}</span>
        </div>
      </div>
      <ul className="min-w-0 flex-1 space-y-2 text-[12.5px]">
        {segs.map((s, i) => (
          <li
            key={s.label}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover((v) => (v === i ? null : v))}
            onClick={() => setPinned((v) => (v === i ? null : i))}
            className={`flex cursor-default items-center justify-between gap-2 rounded-[8px] px-1.5 py-0.5 transition-colors ${
              active === i ? "bg-paper-deep/75" : ""
            }`}
          >
            <span className="flex min-w-0 items-center gap-2 text-ink-soft">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-sm"
                style={{ background: s.swatch, boxShadow: "0 1px 3px rgba(23,24,26,.18)" }}
              />
              <span className="truncate">{s.label}</span>
            </span>
            <span className="shrink-0 font-mono text-[12px] text-ink-mute">
              {Math.max(s.value, 0)}
              <span className="ml-1.5 text-[10px]">{sum > 0 ? `${pctOf(s.value)}%` : ""}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------------- 近 14 天复习量（正确/错误堆叠柱） ---------------- */

export function ReviewTrend({ trend }: { trend: TrendPoint[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  const rowRef = useRef<HTMLDivElement>(null);

  const max = Math.max(...trend.map((t) => t.total), 1);
  const hasData = trend.some((t) => t.total > 0);
  // 柱高用固定像素而不是百分比：百分比要一路有确定高度的祖先才算得出来，
  // 一旦某一层是 auto 就会塌成 0 —— 上一版就是「图在、柱子没了」。
  const CHART_H = 104;

  const activeIdx = hover ?? pinned;
  const activeT = activeIdx != null ? trend[activeIdx] : null;
  const activePct =
    activeT && activeT.total > 0 ? Math.round((activeT.correct / activeT.total) * 100) : null;

  const pickAt = (clientX: number) => {
    const el = rowRef.current;
    if (!el || trend.length === 0) return null;
    const r = el.getBoundingClientRect();
    if (r.width <= 0) return null;
    return Math.min(
      Math.max(Math.floor(((clientX - r.left) / r.width) * trend.length), 0),
      trend.length - 1,
    );
  };

  return (
    <div className="relative w-full">
      {/* 明细浮层：贴着图表区顶部，不随柱子高低跳动；左右用 clamp 夹住防出界 */}
      {activeT && (
        <div
          className="pointer-events-none absolute top-0 z-20 w-max max-w-[190px] rounded-[8px] border border-line bg-surface px-2.5 py-1.5 shadow-[0_14px_28px_-18px_rgba(23,24,26,0.5)]"
          style={{
            left: `clamp(92px, ${trend.length ? ((activeIdx! + 0.5) / trend.length) * 100 : 50}%, calc(100% - 92px))`,
            transform: "translate(-50%, -6px)",
          }}
          role="status"
        >
          <p className="font-mono text-[9.5px] text-ink-mute">{activeT.label}</p>
          <p className="mt-0.5 text-[11.5px] leading-snug text-ink">
            {activeT.total > 0 ? (
              <>
                复习 <b className="font-mono">{activeT.total}</b> 次 · 对{" "}
                <b className="font-mono text-correct">{activeT.correct}</b> · 错{" "}
                <b className="font-mono text-accent">{activeT.total - activeT.correct}</b>
                {activePct != null && <span className="ml-1 text-ink-mute">（{activePct}%）</span>}
              </>
            ) : (
              "当天没有复习记录"
            )}
          </p>
        </div>
      )}

      <div
        role="group"
        tabIndex={0}
        aria-label={`近 ${trend.length} 天复习量柱状图；悬停、按住拖动或点柱子看当天明细，左右方向键可切换`}
        className="rounded-[6px] outline-none focus-visible:ring-2 focus-visible:ring-[rgba(14,138,128,.35)]"
        onPointerLeave={() => setHover(null)}
        onPointerMove={(e) => {
          if (e.pointerType === "touch") return;
          const i = pickAt(e.clientX);
          if (i != null) setHover(i);
        }}
        onPointerDown={(e) => {
          const i = pickAt(e.clientX);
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
          const base = activeIdx ?? trend.length - 1;
          const next = Math.min(Math.max(base + (e.key === "ArrowRight" ? 1 : -1), 0), trend.length - 1);
          setPinned(next);
          setHover(null);
        }}
        onBlur={() => setHover(null)}
      >
        <svg width="0" height="0" aria-hidden="true" style={{ position: "absolute" }}>
          <defs>
            <linearGradient id="sdRevWrong" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={C.amberB} />
              <stop offset="1" stopColor={C.orange} />
            </linearGradient>
            <linearGradient id="sdRevCorrect" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={C.tealB} />
              <stop offset="1" stopColor={C.green} />
            </linearGradient>
          </defs>
        </svg>
        <div ref={rowRef} className="flex items-end gap-[3px]" style={{ height: CHART_H }}>
          {trend.map((t, i) => {
            const h = t.total ? Math.max(Math.round((t.total / max) * CHART_H), 4) : 2;
            const correctH = t.total ? Math.max(Math.round((t.correct / t.total) * h), t.total === t.correct ? h : 0) : 0;
            // 标签太密会挤成一团：14 天只显示首 / 中 / 末
            const showLabel = i === 0 || i === trend.length - 1 || i === 6;
            const on = activeIdx === i;
            return (
              <div
                key={t.key}
                className="flex min-w-0 flex-1 cursor-pointer flex-col items-center justify-end"
                style={{ height: CHART_H }}
                onMouseEnter={() => setHover(i)}
                onClick={() => setPinned((v) => (v === i ? null : i))}
              >
                <div
                  className="sd-grow w-full overflow-hidden rounded-t-[3px]"
                  style={
                    {
                      height: h,
                      "--d": `${i * 26}ms`,
                      opacity: activeIdx == null || on ? 1 : 0.42,
                      transition: "opacity .15s ease",
                      boxShadow: on ? "0 2px 10px rgba(14,138,128,.35)" : undefined,
                    } as CSSProperties
                  }
                >
                  {t.total > 0 ? (
                    <>
                      <div style={{ height: h - correctH, background: "url(#sdRevWrong)" }} />
                      <div style={{ height: correctH, background: "url(#sdRevCorrect)" }} />
                    </>
                  ) : (
                    <div style={{ height: h, background: "rgba(23,24,26,.1)" }} />
                  )}
                </div>
                <span className="mt-1 h-3 text-[9px] leading-3 text-ink-mute">{showLabel ? t.label : "\u00a0"}</span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-2 flex items-center gap-3 text-[11px] text-ink-mute">
        <span className="flex items-center gap-1">
          <span
            className="h-2 w-2 rounded-sm"
            style={{ background: `linear-gradient(135deg, ${C.tealB}, ${C.green})` }}
          />
          记得住
        </span>
        <span className="flex items-center gap-1">
          <span
            className="h-2 w-2 rounded-sm"
            style={{ background: `linear-gradient(135deg, ${C.amberB}, ${C.orange})` }}
          />
          忘了
        </span>
        <span className="ml-auto font-mono">峰值 {max} 次/天</span>
      </div>
      {!hasData && (
        <p className="mt-2 text-[11.5px] leading-relaxed text-ink-mute">
          这份数据从今天开始记录：做过一关词、或复习过一次生词，柱子就会长出来。
        </p>
      )}
    </div>
  );
}

/* ---------------- 未来 7 天到期预测 ---------------- */

export function ForecastBars({ forecast }: { forecast: ForecastPoint[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  const rowRef = useRef<HTMLDivElement>(null);

  const max = Math.max(...forecast.map((f) => f.count), 1);
  const CHART_H = 96;
  const total = forecast.reduce((s, f) => s + f.count, 0);
  const busy = forecast.filter((f) => f.count > 0).length;
  const activeIdx = hover ?? pinned;
  const activeF = activeIdx != null ? forecast[activeIdx] : null;

  const pickAt = (clientX: number) => {
    const el = rowRef.current;
    if (!el || forecast.length === 0) return null;
    const r = el.getBoundingClientRect();
    if (r.width <= 0) return null;
    return Math.min(
      Math.max(Math.floor(((clientX - r.left) / r.width) * forecast.length), 0),
      forecast.length - 1,
    );
  };

  return (
    <div className="relative w-full">
      {activeF && (
        <div
          className="pointer-events-none absolute top-0 z-20 w-max rounded-[8px] border border-line bg-surface px-2.5 py-1.5 shadow-[0_14px_28px_-18px_rgba(23,24,26,0.5)]"
          style={{
            left: `clamp(84px, ${forecast.length ? ((activeIdx! + 0.5) / forecast.length) * 100 : 50}%, calc(100% - 84px))`,
            transform: "translate(-50%, -6px)",
          }}
          role="status"
        >
          <p className="font-mono text-[9.5px] text-ink-mute">{activeF.label}</p>
          <p className="mt-0.5 text-[11.5px] leading-snug text-ink">
            {activeF.count > 0 ? (
              <>
                <b className="font-mono">{activeF.count}</b> 词到期
              </>
            ) : (
              "没有到期词"
            )}
          </p>
        </div>
      )}
      <div
        role="group"
        tabIndex={0}
        aria-label="未来 7 天到期预测柱状图；悬停、按住拖动或点柱子看当天到期量，左右方向键可切换"
        className="rounded-[6px] outline-none focus-visible:ring-2 focus-visible:ring-[rgba(14,138,128,.35)]"
        onPointerLeave={() => setHover(null)}
        onPointerMove={(e) => {
          if (e.pointerType === "touch") return;
          const i = pickAt(e.clientX);
          if (i != null) setHover(i);
        }}
        onPointerDown={(e) => {
          const i = pickAt(e.clientX);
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
          const base = activeIdx ?? forecast.length - 1;
          const next = Math.min(Math.max(base + (e.key === "ArrowRight" ? 1 : -1), 0), forecast.length - 1);
          setPinned(next);
          setHover(null);
        }}
        onBlur={() => setHover(null)}
      >
        <div ref={rowRef} className="flex w-full items-end gap-2" style={{ height: CHART_H + 20 }}>
          {forecast.map((f, i) => {
            const h = f.count ? Math.max(Math.round((f.count / max) * CHART_H), 4) : 0;
            const on = activeIdx === i;
            return (
              <div
                key={f.key}
                className="flex min-w-0 flex-1 cursor-pointer flex-col items-center justify-end"
                style={{ height: CHART_H + 20 }}
                onMouseEnter={() => setHover(i)}
                onClick={() => setPinned((v) => (v === i ? null : i))}
              >
                {/* 0 不写数字：7 格里 6 格写「0」会变成一排零，真正有量那天反而淹没在里面 */}
                <span className="mb-1 font-mono text-[10px] leading-3 text-ink-mute">{f.count || ""}</span>
                {/*
                  空日不画满宽柱子，改画一道贴着基线的短刻度。
                  原因：2026-12 实测这一档是「今天 52，其后 6 天全 0」，
                  原来每格都画一根 w-full 的柱子 —— 有量那根 60×84，
                  其余六根 60×2，宽高比 30:1，六条几乎看不见的灰线横排在底部，
                  读起来像图没画完，而不是「未来六天确实没有到期」。
                  刻度短、窄、贴基线，语义就清楚了：位置还在，量是零。
                */}
                {f.count > 0 ? (
                  <div
                    className="sd-grow rounded-t-[3px]"
                    style={
                      {
                        height: h,
                        width: "56%",
                        maxWidth: 96,
                        "--d": `${i * 55}ms`,
                        background: `linear-gradient(180deg, ${C.amberB}, ${C.orange})`,
                        opacity: activeIdx == null || on ? 0.96 : 0.4,
                        transition: "opacity .15s ease",
                        boxShadow: on
                          ? "0 2px 14px rgba(194,116,12,.45)"
                          : "0 2px 6px rgba(194,116,12,.2)",
                      } as CSSProperties
                    }
                  />
                ) : (
                  <div
                    style={{
                      height: 3,
                      width: "36%",
                      maxWidth: 48,
                      borderRadius: 2,
                      background: on ? C.amber : "rgba(23,24,26,.16)",
                      transition: "background .15s ease",
                    }}
                  />
                )}
                <span className="mt-1 h-3 text-[10px] leading-3 text-ink-mute">{f.label}</span>
              </div>
            );
          })}
        </div>
      </div>
      {/*
        把「六天是空的」这件事说出来。
        波形图本身只能表达「少」，说不出这是「集中到今天」还是「词库快复习完了」——
        前者要今天把 52 个词过一遍，后者可以踏实休息。这两句结论差别很大，
        所以补一句总量与分布，让图有话可读，而不是一根柱加六个刻度就结束。
      */}
      {total > 0 && (
        <p className="mt-3 text-[11.5px] leading-relaxed text-ink-mute">
          未来 7 天共 {total} 词到期
          {busy === 1 ? (
            <>，全部压在今天 —— 今天这一轮过完，后面六天就没有积压了。</>
          ) : (
            <>，分布在 {busy} 天里，最多的一天是 {max} 词。</>
          )}
        </p>
      )}
    </div>
  );
}

/* ---------------- 记忆保持（按间隔分组的正确率） ---------------- */

export function RetentionBars({ retention }: { retention: RetentionBucket[] }) {
  const filled = retention.filter((b) => b.total > 0).length;
  const empty = filled === 0;
  return (
    <div className="w-full">
      <ul className="space-y-1.5">
        {retention.map((b, i) => {
          const pct = b.total ? Math.round((b.correct / b.total) * 100) : null;
          const has = b.total > 0;
          return (
            <li
              key={b.label}
              title={has ? `答对 ${b.correct} / 共 ${b.total} 次` : "这一档还没有复习记录"}
              className="-mx-1.5 flex items-center gap-3 rounded-[8px] px-1.5 py-1 transition-colors hover:bg-paper-deep/70"
            >
              <span className={`w-[54px] shrink-0 text-[11.5px] ${has ? "text-ink-soft" : "text-ink-mute"}`}>
                {b.label}
              </span>
              {/*
                空档不画满宽轨道，只留一道短刻度。
                原因：2026-12 实测这一档是「首次 0%/1 次，其后 4 档全空」，
                原来 5 行各画一条 324×8 的实心灰轨道 —— 其中 4 条是纯装饰，
                占掉这张卡 80% 的轨道面积，而唯一有数据那行只填了 3px，
                整体读起来像「五条轨道都坏了」。
                短刻度保住「这一档存在」这件事，同时不假装它有量。
              */}
              <span className="flex h-2 min-w-0 flex-1 items-center overflow-hidden">
                {has ? (
                  <span
                    className="sd-fill block h-full rounded-full"
                    style={
                      {
                        width: pct === 0 ? 8 : `${pct}%`,
                        "--d": `${i * 55}ms`,
                        background:
                          pct! >= 80
                            ? `linear-gradient(90deg, ${C.green}, ${C.teal})`
                            : pct! >= 55
                              ? `linear-gradient(90deg, ${C.amberB}, ${C.amber})`
                              : `linear-gradient(90deg, ${C.orange}, ${C.red})`,
                        boxShadow:
                          pct! >= 80
                            ? "0 1px 3px rgba(15,143,99,.35)"
                            : "0 1px 3px rgba(194,116,12,.3)",
                      } as CSSProperties
                    }
                  />
                ) : (
                  <span
                    className="block rounded-full"
                    style={{ width: 14, height: 3, background: "rgba(23,24,26,.16)" }}
                  />
                )}
              </span>
              {/*
                斜杠写法改成括号。
                原来是「0% /1」—— 中间那个斜杠读起来像「0% 比 1」，
                实际意思是「正确率 0%，样本 1 次」。括号把样本量降为附注，
                一眼就是「主数字是正确率」。
              */}
              <span className={`w-[64px] shrink-0 text-right font-mono text-[11.5px] ${has ? "text-ink-soft" : "text-ink-mute"}`}>
                {pct == null ? "—" : `${pct}%`}
                <span className="ml-1 text-[10px] text-ink-mute">{b.total ? `(${b.total})` : ""}</span>
              </span>
            </li>
          );
        })}
      </ul>
      {empty ? (
        <p className="mt-3 text-[11.5px] leading-relaxed text-ink-mute">
          还没有跨间隔的复习记录。等同一个词在 1 天、2 天、7 天后各复习一次，这里就能看出它到底记没记住。
        </p>
      ) : filled < 2 ? (
        <p className="mt-3 text-[11.5px] leading-relaxed text-ink-mute">
          目前只有「{retention.find((b) => b.total > 0)!.label}」这一档有记录，还画不出曲线。
          同一个词隔 1 天、3 天、7 天再各复习一次，上面几档就会长出来 —— 到那时才能比「隔得久了还记不记得住」。
        </p>
      ) : null}
    </div>
  );
}

/* ---------------- 词频 / 考纲覆盖 ---------------- */

export function CoverageBars({ coverage }: { coverage: CoverageRow[] }) {
  return (
    <ul className="space-y-2">
      {coverage.map((row, i) => {
        const pct = row.total ? Math.round((row.reviewed / row.total) * 100) : 0;
        return (
          <li
            key={row.label}
            className="-mx-1.5 rounded-[8px] px-1.5 py-1 transition-colors hover:bg-paper-deep/70"
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="min-w-0 truncate text-[12.5px] text-ink-soft">{row.label}</span>
              <span className="shrink-0 font-mono text-[11px] text-ink-mute">
                {row.reviewed}/{row.total}
                <span className="ml-1.5 text-[10px]" style={{ color: "#0b6f67" }}>
                  {pct}%
                </span>
              </span>
            </div>
            <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-[rgba(23,24,26,0.08)]">
              <span
                className="sd-fill block h-full rounded-full"
                style={
                  {
                    width: `${pct}%`,
                    "--d": `${i * 60}ms`,
                    background: `linear-gradient(90deg, ${C.blue}, ${C.teal})`,
                    boxShadow: "0 1px 3px rgba(37,99,235,.3)",
                  } as CSSProperties
                }
              />
            </span>
            <span className="mt-1 block text-[10.5px] text-ink-mute">{row.hint}</span>
          </li>
        );
      })}
    </ul>
  );
}
