"use client";

/**
 * 糯米 —— 站点常驻的学习伙伴形象。
 *
 * 造型上的取舍（都不是随手定的）：
 *   1. **头身一体**。分开画头身要靠四肢撑起「可爱的重心」，
 *      而这里只有 60px 的显示尺寸，四肢会糊成一团黑边。整团更干净。
 *   2. **豆豆眼，不做高光大眼**。大眼高光是「猛萌」路线，
 *      和站内纸感衬线排版放在一起会显得油。豆豆眼反而显得安静、可信。
 *   3. **耳朵偏外、略下垂**。贴太近像老鼠，立太直像猫；外撇一点点最像毛团。
 *   4. 颜色取自站内纸感（#FBF3E8 ~ #F0E2CD），落进页面像本来就长在那。
 *
 * 动效遵循 prefers-reduced-motion：截图、录屏、低配设备上全部静止，
 * 但**表情本身仍会变** —— 状态是信息，不该因为关掉动画就丢失。
 */

export type PetMood = "idle" | "happy" | "talk" | "think" | "sleepy" | "listen";

export function PetAvatar({
  mood = "idle",
  size = 64,
  className,
}: {
  mood?: PetMood;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      className={className}
      data-pet-mood={mood}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <radialGradient id="pet-body" cx="38%" cy="30%" r="78%">
          <stop offset="0%" stopColor="#fffdf8" />
          <stop offset="58%" stopColor="#fbf3e8" />
          <stop offset="100%" stopColor="#efe0c9" />
        </radialGradient>
        <radialGradient id="pet-ear" cx="50%" cy="60%" r="70%">
          <stop offset="0%" stopColor="#fdf9f2" />
          <stop offset="100%" stopColor="#f4e7d4" />
        </radialGradient>
      </defs>

      {/* 落影：比身体窄、压得低，才有「坐在桌面上」的感觉 */}
      <ellipse cx="60" cy="107" rx="23" ry="3.8" fill="#17181a" opacity="0.07" />

      <g className="pet-breathe">
        <g className="pet-ear-l">
          <ellipse cx="31" cy="33" rx="11" ry="12.5" fill="url(#pet-ear)" />
          <ellipse cx="31" cy="34.5" rx="5.6" ry="6.6" fill="#f1c7bb" opacity="0.85" />
        </g>
        <ellipse cx="89" cy="33" rx="11" ry="12.5" fill="url(#pet-ear)" />
        <ellipse cx="89" cy="34.5" rx="5.6" ry="6.6" fill="#f1c7bb" opacity="0.85" />

        <ellipse cx="60" cy="66" rx="38" ry="36.5" fill="url(#pet-body)" />
        {/* 顶部柔光：让圆团有体积，不至于像一张贴纸 */}
        <ellipse cx="49" cy="44" rx="15" ry="8.5" fill="#fff" opacity="0.5" />
      </g>

      <ellipse cx="31" cy="76" rx="8.2" ry="5" fill="#f0b9ab" opacity="0.55" />
      <ellipse cx="89" cy="76" rx="8.2" ry="5" fill="#f0b9ab" opacity="0.55" />

      {mood === "happy" ? (
        <>
          <path d="M38.5 64.5q5-6 10 0" fill="none" stroke="#3a322c" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M71.5 64.5q5-6 10 0" fill="none" stroke="#3a322c" strokeWidth="2.6" strokeLinecap="round" />
        </>
      ) : mood === "sleepy" ? (
        <>
          <path d="M38.5 62.5q5 4.5 10 0" fill="none" stroke="#3a322c" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M71.5 62.5q5 4.5 10 0" fill="none" stroke="#3a322c" strokeWidth="2.4" strokeLinecap="round" />
        </>
      ) : (
        <g className={mood === "talk" ? "" : "pet-blink"}>
          {/* 思考时眼珠上移，是「在想」最省笔墨的表达 */}
          <g transform={mood === "think" ? "translate(0 -2.6)" : undefined}>
            <circle cx="43.5" cy="62" r="4.6" fill="#3a322c" />
            <circle cx="76.5" cy="62" r="4.6" fill="#3a322c" />
            <circle cx="45.1" cy="60.3" r="1.4" fill="#fff" opacity="0.9" />
            <circle cx="78.1" cy="60.3" r="1.4" fill="#fff" opacity="0.9" />
          </g>
        </g>
      )}

      {/* 鼻与嘴：嘴的形态就是语气 */}
      <ellipse cx="60" cy="71.5" rx="2.5" ry="1.9" fill="#c08a7c" />
      {mood === "talk" ? (
        <ellipse className="pet-mouth" cx="60" cy="79" rx="4.4" ry="3.2" fill="#c9948a" />
      ) : mood === "happy" ? (
        <path
          d="M54.5 76.5q5.5 5 11 0"
          fill="none"
          stroke="#8b7365"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
      ) : (
        <path
          d="M56.5 76.5q3.5 3.2 7 0"
          fill="none"
          stroke="#8b7365"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      )}

      {mood === "think" && (
        <g className="pet-think-dots" fill="#b99e86">
          <circle cx="48" cy="23" r="2" />
          <circle cx="60" cy="19" r="2" />
          <circle cx="72" cy="23" r="2" />
        </g>
      )}

      {mood === "listen" && (
        <g fill="none" stroke="#b99e86" strokeWidth="2" strokeLinecap="round" opacity="0.85">
          <path d="M100 49q4 7.5 0 15" />
          <path d="M107.5 44q6.5 12.5 0 25" />
        </g>
      )}
    </svg>
  );
}