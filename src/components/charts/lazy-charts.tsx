"use client";

/**
 * 互动图表的动态加载边界。
 *
 * insight-charts / mistake-charts / study-agent-panel / tool-agent-panel
 * 都是 "use client" 大组件（合计 2400+ 行），只在 /insights、/mistakes、
 * /vocab/stats、班级详情等页面用到。从这里 re-export 时各切一块异步 chunk，
 * 页面主包不再捆图表实现。
 *
 * 2026-12-26：每个 dynamic 配 loading 骨架（骨架用语义令牌、零 JS 动画），
 * 慢网下图表区不再空白闪烁，占位高度与成图接近，减少 CLS。
 *
 * 注意：plot.tsx（服务端直出、零 JS 的 SVG 基元）与 sd-ui / sd-gauge
 * 不走这里 —— 它们没有客户端运行时，拆了反而多一层请求。仍然静态 import。
 */

import dynamic from "next/dynamic";

/** 图表懒加载占位：高度对齐成图，避免 chunk 到达时页面跳动。 */
function ChartSkeleton({
  minH = 220,
  label = "图表加载中",
}: {
  minH?: number;
  label?: string;
}) {
  return (
    <div
      aria-busy="true"
      aria-label={label}
      className="animate-pulse rounded-xl border border-line bg-surface p-4"
      style={{ minHeight: minH }}
    >
      <div className="mb-4 h-3 w-24 rounded bg-line-soft" />
      <div
        className="w-full rounded bg-line-soft opacity-60"
        style={{ minHeight: Math.max(0, minH - 52) }}
      />
    </div>
  );
}

/* ---------- insight-charts ---------- */
export const AbilityRadar = dynamic(
  () => import("./insight-charts").then((m) => m.AbilityRadar),
  { loading: () => <ChartSkeleton minH={280} label="能力雷达加载中" /> },
);
export const BandMeter = dynamic(
  () => import("./insight-charts").then((m) => m.BandMeter),
  { loading: () => <ChartSkeleton minH={120} label="分数带加载中" /> },
);
export const TrendArea = dynamic(
  () => import("./insight-charts").then((m) => m.TrendArea),
  { loading: () => <ChartSkeleton minH={240} label="趋势图加载中" /> },
);
export const TrendSwitch = dynamic(
  () => import("./insight-charts").then((m) => m.TrendSwitch),
  { loading: () => <ChartSkeleton minH={260} label="趋势切换加载中" /> },
);

/* ---------- mistake-charts ---------- */
export const AccuracySplitRing = dynamic(
  () => import("./mistake-charts").then((m) => m.AccuracySplitRing),
  { loading: () => <ChartSkeleton minH={240} label="正确率环加载中" /> },
);
export const TypeAccuracyBoard = dynamic(
  () => import("./mistake-charts").then((m) => m.TypeAccuracyBoard),
  { loading: () => <ChartSkeleton minH={300} label="题型正确率加载中" /> },
);
export const WrongChoiceRing = dynamic(
  () => import("./mistake-charts").then((m) => m.WrongChoiceRing),
  { loading: () => <ChartSkeleton minH={220} label="错项分布加载中" /> },
);
export const PaperBoard = dynamic(
  () => import("./mistake-charts").then((m) => m.PaperBoard),
  { loading: () => <ChartSkeleton minH={280} label="套卷面板加载中" /> },
);
export const MistakeRhythm = dynamic(
  () => import("./mistake-charts").then((m) => m.MistakeRhythm),
  { loading: () => <ChartSkeleton minH={240} label="错题节奏加载中" /> },
);

/* ---------- agent 面板 ---------- */
export const StudyAgentPanel = dynamic(
  () => import("./study-agent-panel").then((m) => m.StudyAgentPanel),
  { loading: () => <ChartSkeleton minH={320} label="学习助手加载中" /> },
);
export const ToolAgentPanel = dynamic(
  () => import("./tool-agent-panel").then((m) => m.ToolAgentPanel),
  { loading: () => <ChartSkeleton minH={320} label="工具助手加载中" /> },
);

export type { TrendDay } from "./insight-charts";
