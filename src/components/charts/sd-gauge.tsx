/**
 * 数据页的环形主仪表（「纸上仪器」版）。
 *
 * 外圈：总正确率（信号青→靛蓝→紫渐变弧 + 轻微投影），带刻度环与旋转虚点环；
 * 内圈：词库已掌握率（琥珀渐变弧）；
 * 中心：Rajdhani 大数字（0→目标值滚动）+ 口径说明。
 *
 * 动态：两条弧线入场按各自长度「画」出来（.sd-arc，--sd-from 由 JS 给出）、
 * 虚点环持续慢转、弧线末端小圆点脉冲（.sd-ping）。
 * 纯服务端 SVG（SdCount 是客户端小组件）；strokeDasharray 也顺带满足
 * e2e 对页面「有环」的静态检查。
 */

import type { CSSProperties } from "react";
import { SdCount } from "./sd-count";

/** 信号色（.sd-root 里定义为浅色版；管理端暗色作用域没有这些变量时落回原亮色） */
const TEAL = "var(--ch-1, #38e0d6)";
const BLUE = "var(--ch-2, #4c9dff)";
const VIOLET = "var(--ch-3, #8b8cff)";
const AMBER = "var(--ch-amber, #ffa24b)";
const ORANGE = "var(--ch-orange, #ff7a59)";

/** 以「正上方」为 0°、顺时针的圆上一点 */
function tip(cx: number, cy: number, r: number, deg: number) {
  const rad = ((deg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

export function CoreRing({
  accuracy,
  answered,
  correct,
  masteryPct,
  mastered,
  total,
  dueToday,
}: {
  accuracy: number;
  answered: number;
  correct: number;
  masteryPct: number;
  mastered: number;
  total: number;
  dueToday: number;
}) {
  const R1 = 88;
  const C1 = 2 * Math.PI * R1;
  const R2 = 68;
  const C2 = 2 * Math.PI * R2;
  const acc = Math.min(Math.max(accuracy, 0), 100);
  const mas = Math.min(Math.max(masteryPct, 0), 100);
  const accLen = (acc / 100) * C1;
  const masLen = (mas / 100) * C2;

  const accTip = tip(120, 120, R1, acc * 3.6);
  const masTip = tip(120, 120, R2, mas * 3.6);

  return (
    <div className="sd-core">
      <div className="sd-core-ring">
        <svg
          className="sd-core-svg"
          viewBox="0 0 240 240"
          role="img"
          aria-label={`综合正确率 ${acc}%（答对 ${correct} / 作答 ${answered} 题），词库掌握 ${mas}%（${mastered}/${total} 词）`}
        >
          <defs>
            <linearGradient id="sdCoreArc" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" style={{ stopColor: TEAL }} />
              <stop offset="0.55" style={{ stopColor: BLUE }} />
              <stop offset="1" style={{ stopColor: VIOLET }} />
            </linearGradient>
            <linearGradient id="sdCoreIn" x1="1" y1="0" x2="0" y2="1">
              <stop offset="0" style={{ stopColor: AMBER }} />
              <stop offset="1" style={{ stopColor: ORANGE }} />
            </linearGradient>
            <radialGradient id="sdCoreHalo" cx="50%" cy="50%" r="50%">
              <stop offset="0" style={{ stopColor: TEAL }} stopOpacity="0.14" />
              <stop offset="0.7" style={{ stopColor: BLUE }} stopOpacity="0.05" />
              <stop offset="1" style={{ stopColor: BLUE }} stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* 内晕 */}
          <circle cx="120" cy="120" r="96" fill="url(#sdCoreHalo)" />

          {/* 静态刻度环：60 格，每 5 格加长 */}
          {Array.from({ length: 60 }).map((_, i) => {
            const major = i % 5 === 0;
            return (
              <line
                key={i}
                x1={120}
                y1={major ? 9 : 10.5}
                x2={120}
                y2={14.5}
                stroke={major ? "rgba(23,24,26,.3)" : "rgba(23,24,26,.13)"}
                strokeWidth={major ? 1 : 0.7}
                transform={`rotate(${i * 6} 120 120)`}
              />
            );
          })}

          {/* 旋转虚点环：让仪表看上去一直在运转 */}
          <circle
            className="sd-core-rot"
            cx="120"
            cy="120"
            r="100"
            fill="none"
            stroke="rgba(14,138,128,.42)"
            strokeWidth="1"
            strokeDasharray="2 8"
          />

          {/* 外环：总正确率 */}
          <circle cx="120" cy="120" r={R1} fill="none" stroke="rgba(23,24,26,.08)" strokeWidth="9" />
          <circle
            className="sd-arc"
            cx="120"
            cy="120"
            r={R1}
            fill="none"
            stroke="url(#sdCoreArc)"
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={`${accLen.toFixed(1)} ${C1.toFixed(1)}`}
            transform="rotate(-90 120 120)"
            style={
              {
                "--sd-from": accLen.toFixed(1),
                filter: "drop-shadow(0 2px 4px rgba(14,138,128,.32))",
              } as CSSProperties
            }
          />

          {/* 内环：词库掌握率 */}
          <circle cx="120" cy="120" r={R2} fill="none" stroke="rgba(23,24,26,.07)" strokeWidth="5" />
          <circle
            className="sd-arc"
            cx="120"
            cy="120"
            r={R2}
            fill="none"
            stroke="url(#sdCoreIn)"
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={`${masLen.toFixed(1)} ${C2.toFixed(1)}`}
            transform="rotate(-90 120 120)"
            style={
              {
                "--sd-from": masLen.toFixed(1),
                "--d": "120ms",
                filter: "drop-shadow(0 1px 3px rgba(194,116,12,.35))",
              } as CSSProperties
            }
          />

          {/* 弧线末端：发光点 + 脉冲圈（0 值时不画，避免停在 12 点方向假装有量） */}
          {acc >= 3 && (
            <g>
              <circle
                className="sd-ping"
                cx={accTip.x}
                cy={accTip.y}
                r="3.2"
                fill="none"
                stroke={TEAL}
                strokeWidth="1.4"
              />
              <circle cx={accTip.x} cy={accTip.y} r="3.4" fill={TEAL} />
            </g>
          )}
          {mas >= 3 && (
            <g>
              <circle
                className="sd-ping"
                cx={masTip.x}
                cy={masTip.y}
                r="2.6"
                fill="none"
                stroke={ORANGE}
                strokeWidth="1.2"
              />
              <circle cx={masTip.x} cy={masTip.y} r="2.8" fill={ORANGE} />
            </g>
          )}
        </svg>

        <div className="sd-core-center">
          <span className="sd-core-kicker">OVERALL</span>
          <span className="sd-core-num">
            <SdCount value={acc} />
            <small>%</small>
          </span>
          <span className="sd-core-cap">总正确率</span>
          <span className="sd-core-sub">
            答对 {correct} / 作答 {answered} 题
          </span>
        </div>
      </div>

      <div className="sd-core-legend">
        <span>
          <i style={{ background: "linear-gradient(135deg,#0e8a80,#2563eb)" }} />
          生词掌握 {mas}%（{mastered}/{total} 词）
        </span>
        <span>
          <i style={{ background: "linear-gradient(135deg,#f59e0b,#dc5a2a)" }} />
          今日待复习 {dueToday} 词
        </span>
      </div>
    </div>
  );
}
