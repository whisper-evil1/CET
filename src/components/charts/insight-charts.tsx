/**
 * 数据看板专用图形。
 *
 * 与 plot.tsx 同一套约定（改之前先读 plot.tsx 顶部那三条）：
 *   1. 只画图，不画卡片；外框与标题由页面给。
 *   2. 服务端直出、零 JS，几何一律走 SVG 属性或内联 style ——
 *      老内核不认 Tailwind v4 的 @layer，h-2/absolute 那批类会整块失效。
 *   3. 颜色只取 globals.css 的语义变量，不写死色值；没数据就画空态，不造数。
 *
 * 这里只放 plot.tsx 没有、而看板需要的三种形状：
 *   雷达图（多维度能力画像）、面积图（趋势带量感）、分档条（正确率分段）。
 */

import type { ReactNode } from "react";

/* ---------------- 工具 ---------------- */

const clamp01 = (n: number) => Math.min(Math.max(n, 0), 1);

/** 极坐标转直角，角度以「正上方」为 0，顺时针 */
function polar(cx: number, cy: number, r: number, deg: number) {
  const rad = ((deg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

/* ================================================================
   一、能力雷达图
   ------------------------------------------------------------------
   把「各题型正确率」画成一张多边形的轮廓：
   轮廓越往外越稳，凹进去的地方就是短板，一眼能看出形状而不是读 6 个数字。
   维度少于 3 个时雷达图会退化成线段，所以少于 3 维直接返回空态。
   ================================================================ */

export type RadarAxis = { label: string; value: number };

export function AbilityRadar({
  axes,
  size = 260,
  max = 100,
}: {
  axes: RadarAxis[];
  size?: number;
  max?: number;
}) {
  if (axes.length < 3) {
    /*
     * 少于 3 个维度画不出多边形，只能给空态 —— 绝不为了「有图」把 2 个轴
     * 连成一条线，那看着像数据，其实是假的。
     *
     * 但空态不能只丢一句限制：新用户第一次进看板就是这个状态，
     * 一句「至少要三个题型」既没有安抚也没有下一步。所以这里说清楚
     * ①已完成几类 ②还差几类 ③做完什么就能出图。
     */
    const have = axes.map((a) => `${a.label} ${a.value}%`).join("、");
    const need = 3 - axes.length;
    return (
      <div
        className="flex flex-col items-center justify-center px-2 text-center"
        style={{ height: size }}
      >
        {/* 用三个灰点示意「凑齐三点才成形」，比纯文字更快看懂缺的是结构 */}
        <div className="flex items-center gap-2" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className="block rounded-full"
              style={{
                width: i < axes.length ? 9 : 7,
                height: i < axes.length ? 9 : 7,
                background: i < axes.length ? "var(--color-accent)" : "transparent",
                border: i < axes.length ? "none" : "1px dashed var(--color-line)",
                opacity: i < axes.length ? 0.75 : 1,
              }}
            />
          ))}
        </div>
        <p className="mt-3 text-[12px] leading-[1.8] text-ink-soft">
          已记录 {axes.length} 类题型，还差 {need} 类就能画出能力轮廓
        </p>
        {have && (
          <p className="mt-1 text-[11px] leading-[1.7] text-ink-mute">{have}</p>
        )}
        <p className="mt-2 text-[10.5px] leading-[1.7] text-ink-mute">
          轮廓需要三个点才成形，再刷几道不同题型的题即可
        </p>
      </div>
    );
  }

  const cx = size / 2;
  const cy = size / 2;
  // 留出标签的边距：标签在圆外，半径要收一点，否则长题型名会被裁掉
  const r = size / 2 - 42;
  const step = 360 / axes.length;

  const rings = [0.25, 0.5, 0.75, 1];

  const points = axes.map((a, i) => {
    const ratio = clamp01(a.value / max);
    const p = polar(cx, cy, r * ratio, i * step);
    return { ...p, ratio, label: a.label, value: a.value };
  });

  const poly = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

  // 标签锚点离轴末端的距离
  const labelGap = 16;
  /**
   * 横向出血。
   *
   * 左右两个轴的标签（题型名 + 百分比）是从锚点向外画的，宽度实测约 44px；
   * 而锚点只离末端 labelGap，`r + labelGap` 之外就贴着 viewBox 边缘。
   * 2026-12 实测：280 的 viewBox 下「细节题 / 50%」被裁成「题 / 0%」，
   * 「选词填空 / 10%」右侧同样被切 —— 读图的人会把它当成「这一项是 0%」，
   * 是真误读，不是排版瑕疵。
   *
   * 修法：viewBox 左右各外扩 bleed，绘图原点整体平移 bleed，
   * 这样标签有地方落，半径与字号都不用缩。
   */
  const bleed = 46;
  const vbW = size + bleed * 2;

  return (
    <div className="flex flex-col items-center">
      <svg
        viewBox={`${-bleed} 0 ${vbW} ${size}`}
        width="100%"
        height={size}
        role="img"
        aria-label="各题型正确率能力图"
      >
        {/* 同心网格 */}
        {rings.map((k, i) => {
          const ringPts = axes
            .map((_, j) => {
              const p = polar(cx, cy, r * k, j * step);
              return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
            })
            .join(" ");
          return (
            <polygon
              key={i}
              points={ringPts}
              fill="none"
              stroke="var(--color-line-soft)"
              strokeWidth={i === rings.length - 1 ? 1 : 0.8}
            />
          );
        })}

        {/* 轴线 */}
        {axes.map((_, i) => {
          const p = polar(cx, cy, r, i * step);
          return (
            <line
              key={i}
              x1={cx}
              y1={cy}
              x2={p.x}
              y2={p.y}
              stroke="var(--color-line-soft)"
              strokeWidth={0.8}
            />
          );
        })}

        {/* 数据面：朱砂半透明，边框实一点 */}
        <polygon
          points={poly}
          fill="var(--color-accent)"
          fillOpacity={0.16}
          stroke="var(--color-accent)"
          strokeWidth={1.6}
          strokeLinejoin="round"
        />

        {/* 顶点 */}
        {points.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={2.6} fill="var(--color-accent)" />
        ))}

        {/* 轴标签 + 数值 */}
        {axes.map((a, i) => {
          const p = polar(cx, cy, r + labelGap, i * step);
          const anchor = Math.abs(p.x - cx) < 8 ? "middle" : p.x > cx ? "start" : "end";
          return (
            <g key={i}>
              <text
                x={p.x}
                y={p.y}
                textAnchor={anchor}
                dominantBaseline="middle"
                fill="var(--color-ink-mute)"
                style={{ fontSize: 10.5 }}
              >
                {a.label}
              </text>
              <text
                x={p.x}
                y={p.y + 12}
                textAnchor={anchor}
                dominantBaseline="middle"
                fill="var(--color-ink)"
                style={{ fontSize: 10.5, fontWeight: 600 }}
              >
                {a.value}%
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/* ================================================================
   二、趋势面积图
   ------------------------------------------------------------------
   和柱状图不同的地方：柱子回答「每天多少」，面积回答「一路怎么走」。
   看板要的是后者 —— 一眼看出最近是在爬坡还是掉下来。
   ================================================================ */

export type AreaPoint = { label: string; value: number };

export function TrendArea({
  points,
  height = 132,
  color = "var(--color-accent)",
}: {
  points: AreaPoint[];
  height?: number;
  color?: string;
}) {
  if (points.length === 0) {
    return (
      <div
        className="flex items-center justify-center text-[12px] text-ink-mute"
        style={{ height }}
      >
        暂无趋势数据
      </div>
    );
  }

  // 宽度用固定坐标系 + preserveAspectRatio="none" 会被拉伸变形，
  // 所以宽度按点数算一个合适的 viewBox，再交给 CSS 撑满容器。
  const W = 560;
  const H = height;
  const padTop = 14;
  const padBottom = 22;
  const innerH = H - padTop - padBottom;

  const maxV = Math.max(...points.map((p) => p.value), 1);
  const stepX = points.length > 1 ? W / (points.length - 1) : 0;

  const coords = points.map((p, i) => {
    const x = points.length > 1 ? i * stepX : W / 2;
    const y = padTop + innerH * (1 - p.value / maxV);
    return { x, y, value: p.value, label: p.label };
  });

  const line = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const area = `${coords[0].x.toFixed(1)},${(padTop + innerH).toFixed(1)} ${line} ${coords[
    coords.length - 1
  ].x.toFixed(1)},${(padTop + innerH).toFixed(1)}`;

  // 标签只画首、中、尾，防止 30 天全画上去糊成一片
  const labelIdx = new Set<number>();
  if (points.length <= 8) {
    points.forEach((_, i) => labelIdx.add(i));
  } else {
    labelIdx.add(0);
    labelIdx.add(Math.floor((points.length - 1) / 2));
    labelIdx.add(points.length - 1);
  }

  const last = coords[coords.length - 1];

  return (
    <div>
      {/* preserveAspectRatio="none" 让面积随容器宽度自适应，
          代价是内部文字会被横向拉伸 —— 所以 SVG 里一个 <text> 都不放，
          刻度改用 HTML 铺在下面，字形不走 SVG 坐标系。 */}
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        height={H}
        preserveAspectRatio="none"
        role="img"
        aria-label="趋势面积图"
      >
        <line
          x1={0}
          y1={padTop + innerH}
          x2={W}
          y2={padTop + innerH}
          stroke="var(--color-line-soft)"
          strokeWidth={1}
        />
        <polygon points={area} fill={color} fillOpacity={0.12} />
        <polyline points={line} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />
        {/* 末点强调：那是「现在」。半径按 viewBox 单位给，横向拉伸后仍可见 */}
        <circle cx={last.x} cy={last.y} r={4} fill={color} />
      </svg>
      <div className="mt-1 flex justify-between text-[10px] text-ink-mute">
        {[...labelIdx].map((i) => (
          <span key={i}>{points[i].label}</span>
        ))}
      </div>
    </div>
  );
}

/* ================================================================
   三、分档条（正确率分段）
   ------------------------------------------------------------------
   把一条 0–100% 的横轴切成「不稳 / 待稳 / 已稳」三段，
   一个游标标出当前位置。比单个百分比数字更有位置感 ——
   56% 到底算差还是还行，看它在刻度上落在哪一段比读数字直观。
   ================================================================ */

export function BandMeter({
  value,
  bands = [
    { upTo: 60, label: "不稳", color: "var(--color-wrong)" },
    { upTo: 80, label: "待稳", color: "var(--color-accent)" },
    { upTo: 100, label: "已稳", color: "var(--color-correct)" },
  ],
  height = 10,
}: {
  value: number;
  bands?: { upTo: number; label: string; color: string }[];
  height?: number;
}) {
  const v = Math.min(Math.max(value, 0), 100);
  const active = bands.find((b) => v <= b.upTo) ?? bands[bands.length - 1];

  return (
    <div>
      <div
        style={{
          position: "relative",
          display: "flex",
          width: "100%",
          height,
          borderRadius: 9999,
          overflow: "hidden",
          background: "rgba(60,48,40,0.08)",
        }}
      >
        {bands.map((b, i) => {
          const prev = i === 0 ? 0 : bands[i - 1].upTo;
          const w = b.upTo - prev;
          return (
            <div
              key={b.label}
              style={{
                width: `${w}%`,
                height: "100%",
                background: b.color,
                opacity: 0.22,
              }}
            />
          );
        })}
        {/* 游标：用朱砂实心点标当前位置 */}
        <div
          style={{
            position: "absolute",
            top: -3,
            left: `calc(${v}% - 2px)`,
            width: 4,
            height: height + 6,
            borderRadius: 9999,
            background: active.color,
          }}
        />
      </div>
      <div className="mt-2 flex justify-between text-[10px] text-ink-mute">
        {bands.map((b) => (
          <span key={b.label}>{b.label}</span>
        ))}
      </div>
    </div>
  );
}

/* ================================================================
   四、指标卡（带同比刻度）
   ------------------------------------------------------------------
   看板顶部那一排核心数字。比单纯的大字多一条细刻度，
   用来表达「这个值在整体里占多少」，避免数字悬空无参照。
   ================================================================ */

export function MetricCard({
  label,
  value,
  unit,
  hint,
  ratio,
  tone = "accent",
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  hint?: string;
  ratio?: number | null;
  tone?: "accent" | "correct" | "neutral";
}) {
  const color =
    tone === "correct"
      ? "var(--color-correct)"
      : tone === "accent"
        ? "var(--color-accent)"
        : "var(--color-ink-mute)";

  return (
    <div className="glass-card px-4 py-4">
      <p className="text-[10.5px] tracking-[0.14em] text-ink-mute">{label}</p>
      <p className="mt-1.5 flex items-baseline gap-1 font-serif text-[26px] leading-none text-ink tabular-nums">
        {value}
        {unit && <span className="text-[11px] font-normal text-ink-mute">{unit}</span>}
      </p>
      {hint && <p className="mt-1.5 truncate text-[10.5px] text-ink-mute">{hint}</p>}
      {/* 刻度槽恒定占 2px，有没有值都占位，一排卡片底边才对得齐 */}
      <span className="mt-2 block h-[2px] w-full" aria-hidden="true">
        {ratio != null && ratio > 0 && (
          <span className="block h-full w-full overflow-hidden rounded-full bg-[rgba(60,48,40,0.1)]">
            <span
              className="block h-full rounded-full"
              style={{ width: `${Math.min(ratio, 100)}%`, background: color }}
            />
          </span>
        )}
      </span>
    </div>
  );
}