/**
 * 数据可视化基元。
 *
 * 约定（三条，改之前先读）：
 *   1. 只画图，不画卡片。外框、标题、说明由页面提供，
 *      这样同一张柱状图既能放进纸感 .card-soft，也能放进 .glass-card。
 *   2. 服务端直出，零 JS。几何尺寸一律走内联 style：
 *      老内核不认 Tailwind v4 的 @layer，h-2/absolute 那批工具类会整块失效，
 *      条会塌成 0 高度（错题页上一版踩过）。文字排版仍用类名。
 *   3. 颜色只取 globals.css 里的语义变量，不写死色值；
 *      柱状/环形都在无数据时落到 line-soft，不画假数据。
 */

import type { ReactNode } from "react";

/* ---------------- 基础工具 ---------------- */

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

function pct(part: number, whole: number) {
  if (!whole) return 0;
  return Math.round((part / whole) * 100);
}

/* ================================================================
   环形仪表：一段或多段
   用途：正确率、掌握度、收藏级别占比
   ================================================================ */

export type DonutSegment = { value: number; color: string; label?: string };

export function DonutGauge({
  segments,
  size = 148,
  thickness = 12,
  center,
  caption,
  trackColor = "var(--color-line-soft)",
}: {
  segments: DonutSegment[];
  size?: number;
  thickness?: number;
  center: ReactNode;
  caption?: string;
  trackColor?: string;
}) {
  const total = segments.reduce((s, x) => s + Math.max(x.value, 0), 0);
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  const gap = total > 0 && segments.filter((s) => s.value > 0).length > 1 ? 2 : 0;
  let acc = 0;

  return (
    <div className="flex flex-col items-center" style={{ width: size }}>
      <div className="relative" style={{ width: size, height: size }}>
        <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} aria-hidden="true">
          <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
            <circle
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke={trackColor}
              strokeWidth={thickness}
            />
            {total > 0 &&
              segments.map((s, i) => {
                const shown = Math.max(s.value, 0);
                if (shown <= 0) return null;
                const len = Math.max((shown / total) * c - gap, 1);
                const dash = `${len} ${c - len}`;
                const offset = -acc;
                acc += (shown / total) * c;
                return (
                  <circle
                    key={i}
                    cx={size / 2}
                    cy={size / 2}
                    r={r}
                    fill="none"
                    stroke={s.color}
                    strokeWidth={thickness}
                    strokeLinecap="butt"
                    strokeDasharray={dash}
                    strokeDashoffset={offset}
                  />
                );
              })}
          </g>
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          {center}
        </div>
      </div>
      {caption && <p className="mt-2 text-center text-[10px] text-ink-mute">{caption}</p>}
    </div>
  );
}

/* ================================================================
   柱状图（可堆叠两段）
   用途：近 N 天作答量、复习量、收藏时间线
   ================================================================ */

export type ColumnPoint = { key: string; label: string; total: number; part?: number };

export function ColumnChart({
  points,
  height = 140,
  barColor = "var(--color-accent)",
  partColor = "var(--color-correct)",
  partLabel,
  totalLabel,
  labelEvery,
  valueFormat = (n: number) => `${n}`,
  gridLines = 3,
}: {
  points: ColumnPoint[];
  height?: number;
  barColor?: string;
  partColor?: string;
  /** 堆叠底段的图例名（例如「答对」） */
  partLabel?: string;
  /** 上段图例名（例如「答错」） */
  totalLabel?: string;
  labelEvery?: number;
  valueFormat?: (n: number) => string;
  gridLines?: number;
}) {
  const max = Math.max(1, ...points.map((p) => p.total));
  const every = labelEvery ?? Math.max(1, Math.ceil(points.length / 7));
  const hasData = points.some((p) => p.total > 0);
  const peakIndex = points.reduce((best, p, i) => (p.total > points[best].total ? i : best), 0);

  return (
    <div className="w-full">
      <div className="relative w-full" style={{ height }}>
        {/* 网格：只在有数据时铺，空图铺网格像坏了 */}
        {hasData &&
          Array.from({ length: gridLines }).map((_, i) => (
            <div
              key={i}
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                bottom: `${((i + 1) / (gridLines + 1)) * 100}%`,
                height: 1,
                background: "var(--color-line-soft)",
              }}
            />
          ))}
        <div className="flex h-full w-full items-end" style={{ gap: points.length > 20 ? 2 : 4 }}>
          {points.map((p, i) => {
            const h = p.total ? Math.max(Math.round((p.total / max) * (height - 4)), 3) : 0;
            const part = clamp(p.part ?? 0, 0, p.total);
            const partH = p.total ? Math.round((part / p.total) * h) : 0;
            return (
              <div
                key={p.key}
                className="group relative flex min-w-0 flex-1 flex-col items-center justify-end"
                style={{ height: "100%" }}
                title={`${p.label} · ${valueFormat(p.total)}`}
              >
                {i === peakIndex && p.total > 0 && (
                  <span
                    className="absolute -top-1 z-[1] font-mono text-[10px] text-ink-soft"
                    style={{ transform: "translateY(-100%)" }}
                  >
                    {valueFormat(p.total)}
                  </span>
                )}
                <div
                  style={{
                    width: "100%",
                    height: h || 2,
                    borderRadius: "3px 3px 0 0",
                    overflow: "hidden",
                    background: p.total ? "transparent" : "var(--color-line-soft)",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "flex-end",
                  }}
                >
                  {p.total > 0 && (
                    <>
                      {/* 只传 total 不传 part 时，整根柱子应该是实色：
                          以前一律拆成「42% 淡色 + 深色段」，没有 part 的图就只剩一层粉色 */}
                      {part > 0 ? (
                        <>
                          <div style={{ height: h - partH, background: barColor, opacity: 0.42 }} />
                          <div style={{ height: partH, background: partColor }} />
                        </>
                      ) : (
                        <div style={{ height: h, background: barColor }} />
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 横轴标签：不换行，否则 11-14 会被拆成「11-」+「14」两行 */}
      <div className="mt-1.5 flex w-full" style={{ gap: points.length > 20 ? 2 : 4 }}>
        {points.map((p, i) => (
          <div key={p.key} className="min-w-0 flex-1 text-center">
            {i % every === 0 && (
              <span className="whitespace-nowrap font-mono text-[10px] leading-none text-ink-mute">
                {p.label}
              </span>
            )}
          </div>
        ))}
      </div>

      {/* 图例 */}
      {(partLabel || totalLabel) && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-ink-mute">
          {partLabel && (
            <span className="flex items-center gap-1">
              <span style={{ width: 8, height: 8, borderRadius: 2, background: partColor }} />
              {partLabel}
            </span>
          )}
          {totalLabel && (
            <span className="flex items-center gap-1">
              <span
                style={{ width: 8, height: 8, borderRadius: 2, background: barColor, opacity: 0.42 }}
              />
              {totalLabel}
            </span>
          )}
          <span className="ml-auto font-mono">峰值 {valueFormat(max)}</span>
        </div>
      )}
    </div>
  );
}

/* ================================================================
   水平条形排行
   用途：题型分布、试卷错误数、误选选项、词频覆盖
   ================================================================ */

export type BarRow = {
  key: string;
  label: string;
  value: number;
  hint?: string;
  color?: string;
};

export function RankedBars({
  rows,
  max,
  unit = "",
  showPct,
  total,
  barTone = "var(--color-accent)",
  compact,
}: {
  rows: BarRow[];
  max?: number;
  unit?: string;
  showPct?: boolean;
  /** 百分比的分母；不传则用行内最大值 */
  total?: number;
  barTone?: string;
  compact?: boolean;
}) {
  if (rows.length === 0) {
    return <p className="py-6 text-center text-[12px] text-ink-mute">暂无数据</p>;
  }
  const peak = Math.max(1, max ?? Math.max(...rows.map((r) => r.value)));
  const sum = total ?? rows.reduce((s, r) => s + r.value, 0);

  return (
    <ul style={{ display: "flex", flexDirection: "column", gap: compact ? 8 : 12 }}>
      {rows.map((row, i) => {
        const w = pct(row.value, peak);
        const share = pct(row.value, sum);
        return (
          <li key={row.key}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2">
                <span className="shrink-0 font-mono text-[10px] text-ink-mute">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span className="min-w-0 truncate text-[12px] text-ink-soft">{row.label}</span>
              </span>
              <span className="shrink-0 font-mono text-[11px] text-ink-mute">
                <span className="text-ink">{row.value}</span>
                {unit}
                {showPct && <span className="ml-1.5 text-ink-mute">{share}%</span>}
              </span>
            </div>
            <div
              style={{
                marginTop: 5,
                height: compact ? 4 : 6,
                borderRadius: 99,
                background: "var(--color-line-soft)",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  height: "100%",
                  width: `${w}%`,
                  borderRadius: 99,
                  background: row.color ?? barTone,
                  minWidth: row.value > 0 ? 2 : 0,
                }}
              />
            </div>
            {row.hint && <p className="mt-1 text-[10px] text-ink-mute">{row.hint}</p>}
          </li>
        );
      })}
    </ul>
  );
}

/* ================================================================
   对比条：我 vs 榜首 / 中位数
   用途：排行榜、我的页
   ================================================================ */

export type CompareRow = {
  key: string;
  label: string;
  mine: number;
  ref: number;
  /** 数值格式化，例如正确率要带 % */
  format?: (n: number) => string;
  /** 越高越好的指标（默认 true）；打卡天数、答题量都是 */
  higherBetter?: boolean;
};

export function CompareBars({
  rows,
  refLabel,
  mineLabel = "我",
}: {
  rows: CompareRow[];
  refLabel: string;
  mineLabel?: string;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div className="flex items-center gap-3 text-[10px] text-ink-mute">
        <span className="flex items-center gap-1">
          <span style={{ width: 8, height: 8, borderRadius: 2, background: "var(--color-accent)" }} />
          {mineLabel}
        </span>
        <span className="flex items-center gap-1">
          <span
            style={{ width: 8, height: 8, borderRadius: 2, background: "var(--color-ink)", opacity: 0.24 }}
          />
          {refLabel}
        </span>
      </div>
      {rows.map((row) => {
        const max = Math.max(row.mine, row.ref, 1);
        const fmt = row.format ?? ((n: number) => `${Math.round(n)}`);
        const lead = row.mine === row.ref ? 0 : row.mine > row.ref ? 1 : -1;
        const diff = fmt(Math.abs(row.mine - row.ref));
        return (
          <div key={row.key}>
            <div className="flex items-baseline justify-between gap-2">
              {/* 差值和指标名放同一行：原来单独占一行，三组下来多出 45px，
                  整块被撑得很松，反而不像一张对照表 */}
              <span className="text-[11px] text-ink-soft">
                {row.label}
                {lead !== 0 && (
                  <span className="ml-1.5 text-[10px] text-ink-mute">
                    {lead > 0 ? "高" : "低"} {diff}
                  </span>
                )}
              </span>
              {/* 两个数值必须各自带归属，否则「0% 78%」读不出哪个是我 */}
              <span className="flex items-baseline gap-2 font-mono text-[11px]">
                <span className="text-accent">
                  <span className="mr-0.5 font-sans text-[9.5px] text-ink-mute">{mineLabel}</span>
                  {fmt(row.mine)}
                </span>
                <span className="text-ink-mute">
                  <span className="mr-0.5 font-sans text-[9.5px]">{refLabel}</span>
                  {fmt(row.ref)}
                </span>
              </span>
            </div>
            <div style={{ position: "relative", marginTop: 5, height: 16 }}>
              <div
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  height: 7,
                  width: `${pct(row.mine, max)}%`,
                  borderRadius: 99,
                  background: "var(--color-accent)",
                }}
              />
              <div
                style={{
                  position: "absolute",
                  top: 9,
                  left: 0,
                  height: 7,
                  width: `${pct(row.ref, max)}%`,
                  borderRadius: 99,
                  background: "var(--color-ink)",
                  opacity: 0.24,
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ================================================================
   迷你折线（带面积）
   用途：指标卡里的一周趋势
   ================================================================ */

export function Sparkline({
  values,
  width = 96,
  height = 30,
  stroke = "var(--color-accent)",
}: {
  values: number[];
  width?: number;
  height?: number;
  stroke?: string;
}) {
  if (values.length === 0) return null;
  const max = Math.max(...values, 1);
  const step = values.length > 1 ? width / (values.length - 1) : width;
  const pts = values.map((v, i) => {
    const x = i * step;
    const y = height - 2 - (v / max) * (height - 6);
    return [x, y] as const;
  });
  const line = pts.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${line} L${width},${height} L0,${height} Z`;
  const last = pts[pts.length - 1];
  const id = `sp-${values.length}-${Math.round(max)}`;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.22" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={stroke} strokeWidth="1.4" strokeLinejoin="round" />
      <circle cx={last[0]} cy={last[1]} r="2" fill={stroke} />
    </svg>
  );
}

/* ================================================================
   柱形直方图（带分级刻度）
   用途：排行榜分数分布
   ================================================================ */

export type HistogramBin = { key: string; label: string; count: number; mine?: boolean; hint?: string };

export function Histogram({
  bins,
  height = 120,
  color = "var(--color-accent)",
  /**
   * 柱底深色。柱子改成「上亮下深」的渐变，比原来 50% 透明度的浅朱砂更压得住纸底；
   * 2026-12 用户反馈「排行榜柱形图要加深」——之前非我的档位 opacity 0.5，
   * 在白卡上几乎褪成粉灰色，看不出柱高差。
   */
  deepColor = "#74231a",
  /** 柱宽占槽宽的比例。档位少时槽子很宽，柱子要按比例铺开才不会缩成细签 */
  fill = 0.6,
  /**
   * 柱宽上限（px）。这个值不能只按「别变成大方块」定，还得看柱高。
   * 2026-12 实测：积分分布只有 3 档、柱高 108，上限放到 160 时柱子实测 134×108 ——
   * 宽高接近 1:1，画出来是一块方砖，不再是柱子。收到 72 之后是 72×108，
   * 竖向的柱感才回来。柱高固定在一百出头，所以上限就按这个量级取。
   */
  maxBarWidth = 72,
}: {
  bins: HistogramBin[];
  height?: number;
  color?: string;
  deepColor?: string;
  fill?: number;
  maxBarWidth?: number;
}) {
  const max = Math.max(1, ...bins.map((b) => b.count));
  /*
   * 柱宽的原写法是「宽度 100%，但封顶 56px」。
   * 那在档位多时是对的（防止柱子被拉成大方块），档位少时就偏窄 ——
   * 2026-12 实测积分分布只有 3 档，每槽 223px 宽，柱子被 56 卡住，
   * 左右各空 80 多像素，读起来像「只有一格有数据」。
   *
   * 现在按槽宽比例算宽、再用 72 封顶：3 档时取 72，8 档时约 47，两头都像柱子。
   */
  const slotShare = `${Math.round(fill * 100)}%`;
  return (
    <div>
      <div className="flex items-end" style={{ height, gap: 6 }}>
        {bins.map((b) => {
          const h = b.count ? Math.max(Math.round((b.count / max) * (height - 16)), 4) : 0;
          return (
            <div key={b.key} className="flex min-w-0 flex-1 flex-col items-center justify-end">
              <span className="mb-1 font-mono text-[10px] text-ink-mute">{b.count || ""}</span>
              {/* 0 人的档位不画柱子：留一根 2px 浅线看起来像断图，刻度本身就够了 */}
              {b.count > 0 && (
                <div
                  style={{
                    width: slotShare,
                    maxWidth: maxBarWidth,
                    height: h,
                    borderRadius: "4px 4px 0 0",
                    background: `linear-gradient(180deg, ${color} 0%, ${deepColor} 100%)`,
                    opacity: b.mine ? 1 : 0.92,
                    outline: b.mine ? "1.5px solid var(--color-accent)" : "none",
                    outlineOffset: 2,
                    boxShadow: b.mine
                      ? "inset 0 1px 0 rgba(255,255,255,.32), 0 5px 14px -4px rgba(118,35,26,.55)"
                      : "inset 0 1px 0 rgba(255,255,255,.24), 0 3px 8px -4px rgba(118,35,26,.42)",
                  }}
                  title={`${b.label}：${b.count} 人`}
                />
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-1.5 flex" style={{ gap: 6 }}>
        {bins.map((b) => (
          <div key={b.key} className="min-w-0 flex-1 text-center">
            {/* 标签是区间下界；末档含最高分，用 265+ 表示上限开口 */}
            <span
              className={`whitespace-nowrap font-mono text-[10px] leading-none ${
                b.mine ? "text-accent" : "text-ink-mute"
              }`}
            >
              {b.label}
              {b.hint ?? ""}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ================================================================
   日历热力图
   用途：打卡日历（周一行起，7 列）
   ================================================================ */

export type HeatCell = { key: string; day: number; level: number; title: string };

export function CalendarHeat({
  cells,
  weekdays = ["一", "二", "三", "四", "五", "六", "日"],
  lead = 0,
  maxWidth = 336,
}: {
  cells: HeatCell[];
  weekdays?: string[];
  /** 月初是周几（周一=0），用于前面补空位 */
  lead?: number;
  /** 格子按 1:1 排，不限制宽度时会被容器撑成大方块，必须封顶 */
  maxWidth?: number;
}) {
  const shades = [
    "var(--color-line-soft)",
    "rgba(166,57,43,0.24)",
    "rgba(166,57,43,0.48)",
    "rgba(166,57,43,0.72)",
    "var(--color-accent)",
  ];
  return (
    <div style={{ maxWidth }}>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(7, minmax(0, 1fr))",
          gap: 4,
          marginBottom: 4,
        }}
      >
        {weekdays.map((w) => (
          <span key={w} className="text-center font-mono text-[10px] text-ink-mute">
            {w}
          </span>
        ))}
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(7, minmax(0, 1fr))",
          gap: 4,
        }}
      >
        {Array.from({ length: lead }).map((_, i) => (
          <span key={`lead-${i}`} />
        ))}
        {cells.map((cell) => {
          const lv = clamp(cell.level, 0, 4);
          return (
            <div
              key={cell.key}
              title={cell.title}
              style={{
                aspectRatio: "1 / 1",
                borderRadius: 5,
                background: shades[lv],
                display: "grid",
                placeItems: "center",
                fontFamily: "var(--font-mono)",
                fontSize: 10,
                color: lv >= 3 ? "#fff" : "var(--color-ink-mute)",
              }}
            >
              {cell.day}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ================================================================
   指标格：数字 + 迷你趋势 + 附注
   ================================================================ */

export function StatTile({
  label,
  value,
  unit,
  hint,
  spark,
  tone = "ink",
}: {
  label: string;
  value: number | string;
  unit?: string;
  hint?: string;
  spark?: number[];
  tone?: "ink" | "correct" | "wrong" | "accent";
}) {
  const color =
    tone === "correct"
      ? "text-correct"
      : tone === "wrong"
        ? "text-wrong"
        : tone === "accent"
          ? "text-accent"
          : "text-ink";
  return (
    <div className="min-w-0">
      <p className="text-[10px] tracking-[0.14em] text-ink-mute uppercase">{label}</p>
      <div className="mt-1.5 flex items-end justify-between gap-2">
        <p className={`font-serif text-[26px] leading-none ${color}`}>
          {value}
          {unit && <span className="ml-1 font-sans text-[10px] text-ink-mute">{unit}</span>}
        </p>
        {spark && spark.length > 1 && <Sparkline values={spark} width={64} height={24} />}
      </div>
      {hint && <p className="mt-1.5 truncate text-[10px] text-ink-mute">{hint}</p>}
    </div>
  );
}