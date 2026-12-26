/**
 * 学生端数据页（/insights、/vocab/stats）共用件：面板、面板标题、指标卡。
 *
 * 服务端组件；所有样式走 .sd-* 类（student-data-css.ts）与 .sd-tone-* 色调变量。
 * 2026-12 起整页回到学生端暖纸底（SiteHeader + 1080 容器），面板是「纸上仪表」：
 * 纸白卡 + 信号色刻度 + 扫光顶线；只有 Agent 的终端输出区是深墨块。
 */

import type { CSSProperties, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { SdCount } from "./sd-count";

export type SdTone = "cyan" | "blue" | "amber" | "green" | "red" | "violet";

export function SdPanel({
  children,
  className = "",
  delay,
  glow = false,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  glow?: boolean;
}) {
  return (
    <section
      className={`sd-panel sd-rise${glow ? " sd-panel--glow" : ""} ${className}`}
      style={delay != null ? { animationDelay: `${delay}ms` } : undefined}
    >
      {children}
    </section>
  );
}

export function SdHead({
  icon: Icon,
  code,
  title,
  tail,
  sub,
}: {
  icon?: LucideIcon;
  code?: string;
  title: ReactNode;
  tail?: ReactNode;
  sub?: ReactNode;
}) {
  return (
    <>
      <div className="sd-phead">
        <div className="sd-ph-l">
          {code && <span className="sd-code">{code}</span>}
          {Icon && (
            <span className="sd-ic" aria-hidden="true">
              <Icon size={13} strokeWidth={1.8} />
            </span>
          )}
          <h2 className="sd-htitle">{title}</h2>
        </div>
        {tail != null && <span className="sd-tail">{tail}</span>}
      </div>
      {sub != null && <p className="sd-sub">{sub}</p>}
    </>
  );
}

export function SdStat({
  icon: Icon,
  label,
  value,
  unit,
  hint,
  ratio,
  tone = "cyan",
  delay,
}: {
  icon: LucideIcon;
  label: string;
  /** 纯数字会做 0→目标值的滚动动画；非数字（如 "—"）原样渲染 */
  value: ReactNode;
  unit?: string;
  hint?: ReactNode;
  ratio?: number | null;
  tone?: SdTone;
  delay?: number;
}) {
  return (
    <div
      className={`sd-stat sd-tone-${tone} sd-rise`}
      style={delay != null ? { animationDelay: `${delay}ms` } : undefined}
    >
      <div className="sd-stat-top">
        <span className="sd-ic" aria-hidden="true">
          <Icon size={13} strokeWidth={1.8} />
        </span>
        <span className="sd-stat-label">{label}</span>
      </div>
      <div className="sd-stat-val">
        {typeof value === "number" ? <SdCount value={value} /> : value}
        {unit && <small>{unit}</small>}
      </div>
      {hint && <div className="sd-stat-hint">{hint}</div>}
      <span className="sd-stat-bar" aria-hidden="true">
        {ratio != null && ratio > 0 && (
          <i
            className="sd-fill"
            style={
              {
                width: `${Math.min(ratio, 100)}%`,
                "--d": `${(delay ?? 0) + 140}ms`,
              } as CSSProperties
            }
          />
        )}
      </span>
    </div>
  );
}
