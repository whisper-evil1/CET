"use client";

/**
 * 数据看板专用图形（交互版 · 纸上仪器风）。
 *
 * 与 plot.tsx 同一套约定（改之前先读 plot.tsx 顶部那三条）：
 *   1. 只画图，不画卡片；外框与标题由页面给。
 *   2. 服务端直出（客户端组件也会被 SSR），无 JS 时仍是一张完整静态图；
 *      几何一律走 SVG 属性或内联 style —— 老内核不认 Tailwind v4 的 @layer，
 *      h-2/absolute 那批类会整块失效。
 *   3. 颜色只取语义令牌或信号色变量（.sd-root 定义了浅色信号色；管理端暗色
 *      作用域没有 --ch-* 时落回原亮色），不写死「只适用于某种底色」的灰；
 *      没数据就画空态，不造数。
 *
 * 交互（2026-12 增强）：
 *   - 雷达：悬停 / 点按顶点或标签 / 左右方向键切换，明细条显示答对/作答；
 *     点一下「钉住」，点别处或 Esc 取消；扫描线持续旋转。
 *   - 面积图：悬停 / 按下拖动 / 方向键查看每天；按下即钉住，Esc 取消；
 *     线条入场自绘 + 节点依次弹出 + 末点脉冲。
 *   - 指标切换：作答量 / 正确率，同一张卡里切，切换时重播绘制动画。
 *
 * 注意：AbilityRadar 也被管理端 /admin/classes/[id] 复用，所以这里的样式
 * 只依赖语义令牌、--ch-* 变量（带暗色兜底）与内联样式，不依赖 .sd-* 专属类
 * （动画类只在 .sd-root 内定义，不影响管理端渲染）。
 */

import { useRef, useState } from "react";
import type { CSSProperties } from "react";

/* ---------------- 工具 ---------------- */

const clamp01 = (n: number) => Math.min(Math.max(n, 0), 1);

/** 极坐标转直角，角度以「正上方」为 0，顺时针 */
function polar(cx: number, cy: number, r: number, deg: number) {
  const rad = ((deg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

/** 浅色信号色（页面间共用；AbilityRadar 在暗色后台里用 --ch-* 的暗色兜底） */
const CH = {
  teal: "var(--ch-1, #38e0d6)",
  blue: "var(--ch-2, #4c9dff)",
  violet: "var(--ch-3, #8b8cff)",
  amber: "var(--ch-amber, #ffa24b)",
};

/* ================================================================
   一、能力雷达图（悬停 / 点按 / 键盘，可钉住查看单轴明细）
   ================================================================ */

export type RadarAxis = { label: string; value: number; hint?: string };

export function AbilityRadar({
  axes,
  size = 260,
  max = 100,
}: {
  axes: RadarAxis[];
  size?: number;
  max?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);

  if (axes.length < 3) {
    /*
     * 少于 3 个维度画不出多边形，只能给空态 —— 绝不为了「有图」把 2 个轴
     * 连成一条线，那看着像数据，其实是假的。
     */
    const have = axes.map((a) => `${a.label} ${a.value}%`).join("、");
    const need = 3 - axes.length;
    return (
      <div
        className="flex flex-col items-center justify-center px-2 text-center"
        style={{ height: size }}
      >
        <div className="flex items-center gap-2" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className="block rounded-full"
              style={{
                width: i < axes.length ? 9 : 7,
                height: i < axes.length ? 9 : 7,
                background: i < axes.length ? CH.teal : "transparent",
                border: i < axes.length ? "none" : "1px dashed var(--color-line)",
                boxShadow: i < axes.length ? `0 0 8px ${CH.teal}` : "none",
                opacity: i < axes.length ? 0.85 : 1,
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
  // 半径：size/2 扣掉标签占位（与旧版一致，避免图形被等比缩小）
  const r = size / 2 - 34;
  const step = 360 / axes.length;

  const rings = [0.25, 0.5, 0.75, 1];

  const points = axes.map((a, i) => {
    const ratio = clamp01(a.value / max);
    const p = polar(cx, cy, r * ratio, i * step);
    return { ...p, ratio, label: a.label, value: a.value };
  });

  const poly = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

  // 周长：给描边自绘动画用（.sd-trace 读 --sd-len）
  let perimeter = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    perimeter += Math.hypot(a.x - b.x, a.y - b.y);
  }

  const labelGap = 12;
  const textW = (s: string) =>
    [...s].reduce((w, ch) => w + (/[\u4e00-\u9fa5]/.test(ch) ? 11 : 6.2), 0);
  const widest = Math.max(
    ...axes.map((a) => Math.max(textW(a.label), textW(`${a.value}%`))),
  );
  const slack = size / 2 - (r + labelGap);
  const bleed = Math.max(0, Math.ceil(widest - slack) + 4);
  const vbW = size + bleed * 2;

  const cur = hover ?? pinned;
  const activeAxis = cur != null ? axes[cur] : null;
  const activePoint = cur != null ? points[cur] : null;

  const move = (delta: number) => {
    const base = cur ?? axes.length - 1;
    const next = (base + delta + axes.length) % axes.length;
    setPinned(next);
    setHover(null);
  };

  return (
    <div
      className="flex w-full flex-col items-center rounded-[10px] outline-none focus-visible:ring-2 focus-visible:ring-[rgba(14,138,128,.35)]"
      tabIndex={0}
      role="group"
      aria-label="能力雷达图；悬停、点按顶点或按左右方向键切换题型，Esc 取消固定"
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
      <svg
        viewBox={`${-bleed} 0 ${vbW} ${size}`}
        width="100%"
        height={size}
        role="img"
        aria-label="各题型正确率能力图"
      >
        <defs>
          <linearGradient id="sdRadarFill" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" style={{ stopColor: CH.teal }} stopOpacity="0.28" />
            <stop offset="0.6" style={{ stopColor: CH.blue }} stopOpacity="0.13" />
            <stop offset="1" style={{ stopColor: CH.violet }} stopOpacity="0.05" />
          </linearGradient>
          <linearGradient id="sdRadarLine" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" style={{ stopColor: CH.teal }} />
            <stop offset="1" style={{ stopColor: CH.blue }} />
          </linearGradient>
          <linearGradient id="sdRadarSweep" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" style={{ stopColor: CH.teal }} stopOpacity="0" />
            <stop offset="1" style={{ stopColor: CH.teal }} stopOpacity="0.75" />
          </linearGradient>
        </defs>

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
              stroke={i === rings.length - 1 ? "var(--color-line)" : "var(--color-line-soft)"}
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

        {/* 扫描线：一圈 9s，只在学生端 .sd-root 里有旋转动效定义（管理端保持静态） */}
        <g className="sd-radar-sweep" aria-hidden="true">
          <animateTransform
            attributeName="transform"
            type="rotate"
            from={`0 ${cx} ${cy}`}
            to={`360 ${cx} ${cy}`}
            dur="9s"
            repeatCount="indefinite"
          />
          <line
            x1={cx}
            y1={cy}
            x2={cx}
            y2={cy - r}
            stroke="url(#sdRadarSweep)"
            strokeWidth={1.6}
            strokeLinecap="round"
          />
        </g>

        {/* 当前轴高亮：从圆心拉一条虚线到顶点 */}
        {activePoint && (
          <line
            x1={cx}
            y1={cy}
            x2={activePoint.x}
            y2={activePoint.y}
            stroke={CH.teal}
            strokeWidth={1.3}
            strokeDasharray="4 3"
            strokeLinecap="round"
            opacity={0.9}
          />
        )}

        {/* 数据面：填充淡入 + 描边自绘 */}
        <polygon
          className="sd-fade"
          points={poly}
          fill="url(#sdRadarFill)"
          stroke="none"
        />
        <polygon
          className="sd-trace"
          points={poly}
          fill="none"
          stroke="url(#sdRadarLine)"
          strokeWidth={cur != null ? 2.2 : 1.8}
          strokeLinejoin="round"
          style={
            {
              "--sd-len": perimeter.toFixed(1),
              filter: "drop-shadow(0 2px 4px rgba(14,138,128,.35))",
            } as CSSProperties
          }
        />

        {/* 顶点：脉冲圈 + 实心点 + 命中区（半径 15 的透明圆，手机好点） */}
        {points.map((p, i) => {
          const on = cur === i;
          return (
            <g key={i}>
              <circle
                className="sd-ping"
                cx={p.x}
                cy={p.y}
                r={on ? 4.2 : 2.6}
                fill="none"
                stroke={CH.teal}
                strokeWidth={1.1}
                style={{ animationDelay: `${i * 0.32}s`, opacity: 0.5 }}
              />
              <circle
                cx={p.x}
                cy={p.y}
                r={on ? 4.4 : 2.8}
                fill={on ? "#ffffff" : CH.teal}
                stroke={CH.teal}
                strokeWidth={on ? 1.8 : 0.8}
                style={{
                  transition: "r .15s ease, fill .15s ease",
                  filter: `drop-shadow(0 0 4px ${CH.teal})`,
                }}
              />
              <circle
                cx={p.x}
                cy={p.y}
                r={15}
                fill="transparent"
                style={{ cursor: "pointer", outline: "none" }}
                tabIndex={0}
                role="button"
                aria-label={`${axes[i].label}：正确率 ${axes[i].value}%${axes[i].hint ? `，${axes[i].hint}` : ""}`}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover((v) => (v === i ? null : v))}
                onFocus={() => setHover(i)}
                onBlur={() => setHover((v) => (v === i ? null : v))}
                onClick={() => setPinned((v) => (v === i ? null : i))}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setPinned((v) => (v === i ? null : i));
                  }
                }}
              />
            </g>
          );
        })}

        {/* 轴标签 + 数值 */}
        {axes.map((a, i) => {
          const p = polar(cx, cy, r + labelGap, i * step);
          const anchor = Math.abs(p.x - cx) < 8 ? "middle" : p.x > cx ? "start" : "end";
          const on = cur === i;
          return (
            <g key={i}>
              <text
                x={p.x}
                y={p.y}
                textAnchor={anchor}
                dominantBaseline="middle"
                fill={on ? CH.teal : "var(--color-ink-mute)"}
                style={{
                  fontSize: 10.5,
                  cursor: "pointer",
                  transition: "fill .15s ease",
                  fontWeight: on ? 600 : 400,
                }}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover((v) => (v === i ? null : v))}
                onClick={() => setPinned((v) => (v === i ? null : i))}
              >
                {a.label}
              </text>
              <text
                x={p.x}
                y={p.y + 12}
                textAnchor={anchor}
                dominantBaseline="middle"
                fill={on ? CH.teal : "var(--color-ink)"}
                style={{ fontSize: 10.5, fontWeight: 600, transition: "fill .15s ease" }}
              >
                {a.value}%
              </text>
            </g>
          );
        })}
      </svg>

      {/* 明细条：不把提示塞进图里，避免和标签打架；键盘/读屏也能拿到同一句话 */}
      <div
        className="mt-1 min-h-[38px] w-full rounded-[10px] border border-line-soft bg-paper-deep/60 px-3 py-2 text-[11px] leading-relaxed text-ink-soft"
        aria-live="polite"
      >
        {activeAxis ? (
          <>
            <span className="font-medium text-ink">{activeAxis.label}</span> · 正确率{" "}
            <span className="font-mono font-semibold" style={{ color: "#0b6f67" }}>
              {activeAxis.value}%
            </span>
            {activeAxis.hint ? ` · ${activeAxis.hint}` : ""}
          </>
        ) : (
          <span className="text-ink-mute">
            悬停、点按顶点或按 ← → 切换题型；凹进去的一角就是该补的短板
          </span>
        )}
      </div>
    </div>
  );
}

/* ================================================================
   二、趋势面积图（发光面积 + 网格 + 交互浮层 + 拖动读数）
   ================================================================ */

export type AreaPoint = { label: string; value: number; hint?: string };

export function TrendArea({
  points,
  height = 132,
  color = "#0e8a80",
  unit = "",
}: {
  points: AreaPoint[];
  height?: number;
  color?: string;
  unit?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);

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

  // 线长：给描边自绘动画用
  let lineLen = 0;
  for (let i = 1; i < coords.length; i++) {
    lineLen += Math.hypot(coords[i].x - coords[i - 1].x, coords[i].y - coords[i - 1].y);
  }
  lineLen = Math.max(lineLen, 1);

  const labelIdx = new Set<number>();
  if (points.length <= 8) {
    points.forEach((_, i) => labelIdx.add(i));
  } else {
    labelIdx.add(0);
    labelIdx.add(Math.floor((points.length - 1) / 2));
    labelIdx.add(points.length - 1);
  }

  const last = coords[coords.length - 1];
  const activeIdx = hover ?? pinned;
  const active = activeIdx != null ? coords[activeIdx] : null;

  const peakIdx = coords.reduce((bi, c, i) => (c.value > coords[bi].value ? i : bi), 0);
  const peak = coords[peakIdx];
  const peakLeftPct = W > 0 ? (peak.x / W) * 100 : 0;
  const peakTopPct = H > 0 ? (peak.y / H) * 100 : 0;

  const activeLeftPct = active ? (active.x / W) * 100 : 0;
  const activeTopPct = active ? (active.y / H) * 100 : 0;
  const tipBelow = activeTopPct < 38;

  const pickAt = (clientX: number) => {
    const el = boxRef.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width <= 0) return null;
    const ratio = Math.min(Math.max((clientX - r.left) / r.width, 0), 1);
    return Math.round(ratio * (points.length - 1));
  };

  const activePoint = activeIdx != null ? points[activeIdx] : null;

  return (
    <div className="w-full">
      <div
        ref={boxRef}
        className="relative cursor-crosshair rounded-[6px] outline-none focus-visible:ring-2 focus-visible:ring-[rgba(14,138,128,.35)]"
        style={{ height: H, touchAction: "pan-y" }}
        tabIndex={0}
        role="group"
        aria-label={`趋势面积图，共 ${points.length} 个点；悬停、按住拖动或按左右方向键看具体一天，Esc 取消固定`}
        onPointerMove={(e) => {
          if (e.pointerType === "touch") return;
          if (points.length === 0) return;
          const i = pickAt(e.clientX);
          if (i != null) setHover(i);
        }}
        onPointerLeave={() => setHover(null)}
        onPointerDown={(e) => {
          const i = pickAt(e.clientX);
          if (i == null) return;
          setPinned(i);
          setHover(i);
          try {
            (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
          } catch {
            /* 老内核没有 pointer capture，拖动会随之停止 */
          }
        }}
        onPointerUp={(e) => {
          try {
            (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
          } catch {
            /* 同上 */
          }
        }}
        onPointerCancel={() => setHover(null)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setPinned(null);
            setHover(null);
            return;
          }
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          const base = activeIdx ?? points.length - 1;
          const next = Math.min(Math.max(base + (e.key === "ArrowRight" ? 1 : -1), 0), points.length - 1);
          setPinned(next);
          setHover(null);
        }}
        onFocus={() => {
          if (pinned == null) setHover(points.length - 1);
        }}
        onBlur={() => setHover(null)}
      >
        {peak.value > 0 && activeIdx == null && (
          <span
            className="sd-pop pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-[4px] border px-1.5 py-[1px] font-mono text-[10px] font-semibold"
            style={{
              left: `${Math.min(Math.max(peakLeftPct, 6), 94)}%`,
              top: `${peakTopPct}%`,
              marginTop: -3,
              color: "#0b6f67",
              borderColor: "rgba(14,138,128,.4)",
              background: "#ffffff",
              boxShadow: "0 6px 14px -8px rgba(14,138,128,.65)",
              animationDelay: "520ms",
            }}
          >
            {peak.value}
          </span>
        )}
        <svg
          viewBox={`0 0 ${W} ${H}`}
          width="100%"
          height={H}
          preserveAspectRatio="none"
          role="img"
          aria-label="趋势面积图"
        >
          <defs>
            <linearGradient id="sdTrendFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#0e8a80" stopOpacity="0.26" />
              <stop offset="0.55" stopColor="#2563eb" stopOpacity="0.1" />
              <stop offset="1" stopColor="#2563eb" stopOpacity="0.01" />
            </linearGradient>
            <linearGradient id="sdTrendLine" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#0e8a80" />
              <stop offset="1" stopColor="#3b82f6" />
            </linearGradient>
          </defs>

          {/* 水平网格：压得很淡，只给读数一个参照 */}
          {[0.25, 0.5, 0.75].map((k) => (
            <line
              key={k}
              x1={0}
              y1={padTop + innerH * k}
              x2={W}
              y2={padTop + innerH * k}
              stroke="var(--color-line-soft)"
              strokeWidth={0.7}
              strokeDasharray="3 5"
            />
          ))}

          <line
            x1={0}
            y1={padTop + innerH}
            x2={W}
            y2={padTop + innerH}
            stroke="var(--color-line)"
            strokeWidth={1}
          />
          <polygon className="sd-fade" points={area} fill="url(#sdTrendFill)" />
          <polyline
            className="sd-trace"
            points={line}
            fill="none"
            stroke="url(#sdTrendLine)"
            strokeWidth={2.3}
            strokeLinejoin="round"
            strokeLinecap="round"
            style={
              {
                "--sd-len": lineLen.toFixed(1),
                filter: "drop-shadow(0 2px 4px rgba(14,138,128,.35))",
              } as CSSProperties
            }
          />
          {coords.map((c, i) =>
            c.value > 0 && i !== coords.length - 1 ? (
              <circle
                key={i}
                className="sd-pop"
                cx={c.x}
                cy={c.y}
                r={2.6}
                fill="#ffffff"
                stroke={color}
                strokeWidth={1.3}
                style={{ animationDelay: `${180 + i * 26}ms` }}
              />
            ) : null,
          )}
          {/* 末点：脉冲圈 + 光晕 + 实心点 */}
          <circle
            className="sd-ping"
            cx={last.x}
            cy={last.y}
            r={4}
            fill="none"
            stroke={color}
            strokeWidth={1.3}
          />
          <circle cx={last.x} cy={last.y} r={8} fill={color} fillOpacity={0.16} />
          <circle
            cx={last.x}
            cy={last.y}
            r={3.8}
            fill={color}
            style={{ filter: "drop-shadow(0 0 5px rgba(14,138,128,.55))" }}
          />
          {active && activeIdx !== coords.length - 1 && (
            <circle
              cx={active.x}
              cy={active.y}
              r={4.8}
              fill="#ffffff"
              stroke={color}
              strokeWidth={2}
              style={{ filter: "drop-shadow(0 0 6px rgba(14,138,128,.55))" }}
            />
          )}
        </svg>

        {active && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute z-10 w-px"
            style={{
              left: `${activeLeftPct}%`,
              top: padTop,
              height: innerH,
              background: "linear-gradient(180deg, transparent, rgba(14,138,128,.75), transparent)",
              opacity: 0.85,
            }}
          />
        )}

        {active && activePoint && (
          <div
            className="pointer-events-none absolute z-20 w-max max-w-[180px] rounded-[8px] border border-line bg-surface px-2.5 py-1.5 shadow-[0_14px_28px_-18px_rgba(23,24,26,0.5)]"
            style={{
              left: `clamp(92px, ${activeLeftPct}%, calc(100% - 92px))`,
              top: `${activeTopPct}%`,
              transform: tipBelow ? "translate(-50%, 10px)" : "translate(-50%, calc(-100% - 10px))",
            }}
          >
            <p className="font-mono text-[9.5px] text-ink-mute">{activePoint.label}</p>
            <p className="mt-0.5 font-mono text-[15px] leading-none text-ink">
              {activePoint.value}
              {unit && <span className="ml-0.5 text-[10px] font-normal text-ink-mute">{unit}</span>}
            </p>
            {activePoint.hint && (
              <p className="mt-1 text-[10px] leading-snug text-ink-soft">{activePoint.hint}</p>
            )}
          </div>
        )}
      </div>
      <div className="mt-1 flex justify-between font-mono text-[9.5px] text-ink-mute">
        {[...labelIdx].map((i) => (
          <span key={i}>{points[i].label}</span>
        ))}
      </div>
    </div>
  );
}

/* ================================================================
   二·附、趋势指标切换（作答量 / 正确率）
   ================================================================ */

export type TrendDay = { key?: string; label: string; total: number; correct: number };

export function TrendSwitch({ days, height = 140 }: { days: TrendDay[]; height?: number }) {
  const [mode, setMode] = useState<"total" | "accuracy">("total");

  const points: AreaPoint[] =
    mode === "total"
      ? days.map((d) => ({
          label: d.label,
          value: d.total,
          hint: d.total ? `答对 ${d.correct} / 作答 ${d.total} 题` : "当天没有作答",
        }))
      : days.map((d) => ({
          label: d.label,
          value: d.total ? Math.round((d.correct / d.total) * 100) : 0,
          hint: d.total
            ? `答对 ${d.correct} / 作答 ${d.total} 题`
            : "当天没有作答，正确率不计入",
        }));

  return (
    <div className="w-full">
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] text-ink-mute">
          {mode === "total" ? "DAILY VOLUME · 每天作答量（题）" : "DAILY ACCURACY · 每天正确率（%）"}
        </span>
        <div
          role="tablist"
          aria-label="趋势指标"
          className="inline-flex items-center gap-0.5 rounded-full border border-line bg-paper-deep/70 p-0.5"
        >
          {(
            [
              ["total", "作答量"],
              ["accuracy", "正确率"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={mode === k}
              onClick={() => setMode(k)}
              className={`rounded-full px-2.5 py-[3px] text-[11px] transition-all ${
                mode === k
                  ? "bg-ink font-semibold text-paper shadow-[0_6px_14px_-8px_rgba(23,24,26,0.55)]"
                  : "text-ink-soft hover:bg-surface hover:text-ink"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {/* key=mode：切换指标时重播面积绘制动画 */}
      <TrendArea
        key={mode}
        points={points}
        height={height}
        unit={mode === "total" ? "题" : "%"}
      />
    </div>
  );
}

/* ================================================================
   三、分档条（正确率分段）
   ================================================================ */

export function BandMeter({
  value,
  bands = [
    { upTo: 60, label: "不稳", color: "#dc5a2a" },
    { upTo: 80, label: "待稳", color: "#d97706" },
    { upTo: 100, label: "已稳", color: "#0f8f63" },
  ],
  height = 8,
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
        role="img"
        aria-label={`正确率位置 ${v}%，当前处于「${active.label}」段`}
        style={{
          position: "relative",
          display: "flex",
          width: "100%",
          height,
          borderRadius: 9999,
          background: "rgba(23,24,26,.08)",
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
                opacity: 0.24,
                borderRadius: i === 0 ? 9999 : 0,
                borderTopRightRadius: i === bands.length - 1 ? 9999 : 0,
                borderBottomRightRadius: i === bands.length - 1 ? 9999 : 0,
              }}
            />
          );
        })}
        <div
          className="sd-bandpin"
          style={
            {
              position: "absolute",
              top: -3,
              left: `calc(${v}% - 2px)`,
              "--sd-left": `calc(${v}% - 2px)`,
              width: 4,
              height: height + 6,
              borderRadius: 9999,
              background: active.color,
              boxShadow: `0 0 0 2px #fff, 0 0 10px ${active.color}`,
            } as CSSProperties
          }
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
