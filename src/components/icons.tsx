/**
 * 自绘 SVG 图标库（无外部依赖、无图片请求）。
 *
 * 为什么不用图标字体或图片：
 *   - 图标字体要多一次字体请求，且老内核里 FOUT 会让图标闪成方块；
 *   - 图片图标在高分屏发虚，还要为每种颜色各备一份；
 *   - 内联 SVG 随 HTML 一起到，颜色走 currentColor，一个路径适配所有场合。
 *
 * 统一规格：24×24 viewBox、stroke 1.7、round 线帽。
 * 尺寸由 size 控制，颜色由父级 text-* 或 currentColor 决定，
 * 不在图标内部写死颜色 —— 否则在深色/玻璃底上会打架。
 *
 * 老内核提示：只用了 path/circle/line/rect 与 stroke-* 属性，
 * 不用 CSS 变量、不用 mask，Chrome 60 起就能正确渲染。
 */
type IconProps = {
  size?: number;
  className?: string;
  /** 仅装饰用途时为 true：屏幕阅读器跳过，避免重复朗读 */
  decorative?: boolean;
};

function base(props: IconProps) {
  const { size = 20, className, decorative = true } = props;
  return {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none" as const,
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className,
    "aria-hidden": decorative ? (true as const) : undefined,
    focusable: "false" as const,
  };
}

/* ---------------- 导航类 ---------------- */

export function IconHome(p: IconProps) {
  return (
    <svg {...base(p)}>
      <path d="M3.5 10.5 12 3.5l8.5 7" />
      <path d="M5.5 9.5V20h13V9.5" />
      <path d="M9.5 20v-5.5h5V20" />
    </svg>
  );
}

export function IconArcade(p: IconProps) {
  return (
    <svg {...base(p)}>
      <rect x="3" y="7" width="18" height="12" rx="3.5" />
      <path d="M9 7V5.2A1.2 1.2 0 0 1 10.2 4h3.6A1.2 1.2 0 0 1 15 5.2V7" />
      <path d="M7.5 12.5v3M6 14h3" />
      <circle cx="16" cy="13" r="1.05" fill="currentColor" stroke="none" />
      <circle cx="18" cy="15.5" r="1.05" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconCreate(p: IconProps) {
  return (
    <svg {...base(p)}>
      <path d="M4 20h4.2L19 9.2a2.1 2.1 0 0 0 0-3L17.8 5a2.1 2.1 0 0 0-3 0L4 15.8V20Z" />
      <path d="M13.8 6.2 17.8 10.2" />
    </svg>
  );
}

export function IconVocab(p: IconProps) {
  return (
    <svg {...base(p)}>
      <path d="M5 4.5h9.5A3.5 3.5 0 0 1 18 8v11.5H8.5A3.5 3.5 0 0 1 5 16V4.5Z" />
      <path d="M5 16a3.5 3.5 0 0 1 3.5-3.5H18" />
      <path d="M8.8 8h5.4" />
    </svg>
  );
}

export function IconSearch(p: IconProps) {
  return (
    <svg {...base(p)}>
      <circle cx="10.8" cy="10.8" r="6.3" />
      <path d="m15.6 15.6 4.1 4.1" />
    </svg>
  );
}

export function IconPapers(p: IconProps) {
  return (
    <svg {...base(p)}>
      <path d="M7 3.5h7l4 4V20a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z" />
      <path d="M14 3.5V8h4" />
      <path d="M9 12.5h6M9 16h4.5" />
    </svg>
  );
}

export function IconMistake(p: IconProps) {
  return (
    <svg {...base(p)}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="m9.2 9.2 5.6 5.6M14.8 9.2l-5.6 5.6" />
    </svg>
  );
}

export function IconStar(p: IconProps) {
  return (
    <svg {...base(p)}>
      <path d="m12 3.8 2.6 5.3 5.9.86-4.25 4.14 1 5.87L12 17.2l-5.25 2.77 1-5.87L3.5 9.96l5.9-.86L12 3.8Z" />
    </svg>
  );
}

export function IconRank(p: IconProps) {
  return (
    <svg {...base(p)}>
      <rect x="4" y="12" width="4.4" height="8" rx="1.2" />
      <rect x="9.8" y="7.5" width="4.4" height="12.5" rx="1.2" />
      <rect x="15.6" y="10" width="4.4" height="10" rx="1.2" />
    </svg>
  );
}

export function IconUser(p: IconProps) {
  return (
    <svg {...base(p)}>
      <circle cx="12" cy="8.3" r="3.9" />
      <path d="M4.8 20.2a7.2 7.2 0 0 1 14.4 0" />
    </svg>
  );
}

/* ---------------- 功能类 ---------------- */

export function IconCamera(p: IconProps) {
  return (
    <svg {...base(p)}>
      <path d="M3.5 9.2A2.2 2.2 0 0 1 5.7 7h1.9l1.2-2h6.4l1.2 2h1.9a2.2 2.2 0 0 1 2.2 2.2v8.1a2.2 2.2 0 0 1-2.2 2.2H5.7a2.2 2.2 0 0 1-2.2-2.2V9.2Z" />
      <circle cx="12" cy="13.2" r="3.3" />
    </svg>
  );
}

export function IconChart(p: IconProps) {
  return (
    <svg {...base(p)}>
      <path d="M4 20V4" />
      <path d="M4 20h16" />
      <path d="M8 16v-4M12.5 16V8M17 16v-6" />
    </svg>
  );
}

export function IconTarget(p: IconProps) {
  return (
    <svg {...base(p)}>
      <circle cx="12" cy="12" r="8.2" />
      <circle cx="12" cy="12" r="4.2" />
      <circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconFlame(p: IconProps) {
  return (
    <svg {...base(p)}>
      <path d="M12 3.5c3.4 3 5.2 5.6 5.2 8.4a5.2 5.2 0 0 1-10.4 0c0-1.3.5-2.5 1.5-3.7.5 1.2 1.2 1.9 2 2.1-.4-2.3 0-4.4 1.7-6.8Z" />
    </svg>
  );
}

export function IconClock(p: IconProps) {
  return (
    <svg {...base(p)}>
      <circle cx="12" cy="12" r="8.3" />
      <path d="M12 7.4V12l3.1 1.9" />
    </svg>
  );
}

export function IconCheck(p: IconProps) {
  return (
    <svg {...base(p)}>
      <path d="m5 12.5 4.4 4.4L19 7.3" />
    </svg>
  );
}

export function IconArrowRight(p: IconProps) {
  return (
    <svg {...base(p)}>
      <path d="M4.5 12h14" />
      <path d="m13 6.5 5.5 5.5L13 17.5" />
    </svg>
  );
}

export function IconSparkle(p: IconProps) {
  return (
    <svg {...base(p)}>
      <path d="M12 3.6c.7 3.6 1.8 4.7 5.4 5.4-3.6.7-4.7 1.8-5.4 5.4-.7-3.6-1.8-4.7-5.4-5.4 3.6-.7 4.7-1.8 5.4-5.4Z" />
      <path d="M17.8 15c.35 1.8.9 2.35 2.7 2.7-1.8.35-2.35.9-2.7 2.7-.35-1.8-.9-2.35-2.7-2.7 1.8-.35 2.35-.9 2.7-2.7Z" />
    </svg>
  );
}

export function IconBook(p: IconProps) {
  return (
    <svg {...base(p)}>
      <path d="M12 6.5C10.3 5.2 8.4 4.6 6 4.6v13c2.4 0 4.3.6 6 1.9 1.7-1.3 3.6-1.9 6-1.9v-13c-2.4 0-4.3.6-6 1.9Z" />
      <path d="M12 6.5v13" />
    </svg>
  );
}

export function IconPlay(p: IconProps) {
  return (
    <svg {...base(p)}>
      <path d="M8.5 5.6 18 12l-9.5 6.4V5.6Z" />
    </svg>
  );
}

/* ---------------- 闯关十四关 ----------------
   emoji 在不同系统上字形完全不同（Windows 是平面彩色方块，iOS 是拟物，
   部分国产浏览器还会因缺字体退成空白）。这里全部换成线条画，
   14 个图标同一套笔画、同一套比例，一眼看过去是一组而不是拼凑。 */

/** 趣味背单词 —— 摊开的书 */
export function IconGameVocab(p: IconProps) {
  return (
    <svg {...base(p)}>
      <path d="M12 7c-1.6-1.2-3.4-1.8-5.6-1.8v11.2c2.2 0 4 .6 5.6 1.8 1.6-1.2 3.4-1.8 5.6-1.8V5.2c-2.2 0-4 .6-5.6 1.8Z" />
      <path d="M12 7v11.2" />
      <path d="M9.4 10.4h1.6M9.4 13.2h1.6" />
    </svg>
  );
}

/** 词义消除 —— 两张卡相抵 */
export function IconGameBlast(p: IconProps) {
  return (
    <svg {...base(p)}>
      <rect x="3.2" y="5" width="8" height="10" rx="2" />
      <rect x="12.8" y="9" width="8" height="10" rx="2" />
      <path d="M5.4 9h3.6M5.4 11.6h2.2" />
      <path d="m15.6 12.6 2.6 2.6M18.2 12.6l-2.6 2.6" />
    </svg>
  );
}

/** 单词打地鼠 —— 洞里探头 */
export function IconGameMole(p: IconProps) {
  return (
    <svg {...base(p)}>
      <path d="M3.4 19.6h17.2" />
      <path d="M6.2 19.4c0-3.3 2.6-5.9 5.8-5.9s5.8 2.6 5.8 5.9" />
      <circle cx="10.2" cy="10.2" r="1" fill="currentColor" stroke="none" />
      <circle cx="13.8" cy="10.2" r="1" fill="currentColor" stroke="none" />
      <path d="M10.8 13.2c.7.6 1.7.6 2.4 0" />
      <path d="M7.6 6.6 6.2 5.2M16.4 6.6l1.4-1.4" />
    </svg>
  );
}

/** 单词贪吃蛇 —— 盘曲蛇身 + 独立的蛇头。
    S 形折线加圆点会读成字母 Q/e，所以必须是 U 形盘曲。
    难点在蛇头：它和身体上端距离一近，16px 下就并成一团。
    这一版把身体整体下移（下端到 y=19.6、上端收在 y=9.2），
    蛇头单独摆在 y=5.4，两者相距 1.4px —— 缝虽窄，但方向清楚：
    头在上、身在盘，中间那点空档就是「还在追」。 */
export function IconGameSnake(p: IconProps) {
  return (
    <svg {...base(p)}>
      <path d="M16.6 19.6H9.4a3.6 3.6 0 0 1 0-7.2h5.2a3.2 3.2 0 0 0 0-6.4H9" />
      <circle cx="18.2" cy="5.4" r="2.3" />
      <circle cx="19" cy="4.7" r="0.78" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** 单词保卫战 —— 盾 + 上方的坠物 */
export function IconGameGuard(p: IconProps) {
  return (
    <svg {...base(p)}>
      <path d="M12 3.6 17 5.4v5.1c0 3.1-1.7 5.5-5 7-3.3-1.5-5-3.9-5-7V5.4l5-1.8Z" />
      <path d="M9.6 10.6 11.3 12.3l3.2-3.4" />
      <path d="M7.4 20.4h9.2" />
    </svg>
  );
}

/** 翻牌配对 —— 两张交叠的牌 */
export function IconGameMemory(p: IconProps) {
  return (
    <svg {...base(p)}>
      <rect x="3.4" y="6.2" width="9" height="12" rx="2" />
      <rect x="11.6" y="4.2" width="9" height="12" rx="2" />
      <path d="M14.4 8.6h3.4M14.4 11.4h2" />
    </svg>
  );
}

/** 拼写达人 —— 键盘一角 */
export function IconGameSpell(p: IconProps) {
  return (
    <svg {...base(p)}>
      <rect x="2.8" y="7.6" width="18.4" height="11" rx="2.4" />
      <path d="M6.6 11.4h.1M9.6 11.4h.1M12.6 11.4h.1M15.6 11.4h.1M18.4 11.4h.1" />
      <path d="M6.6 15.2h10.8" />
    </svg>
  );
}

/** 笨鸟先飞 —— 鸟穿过管道。
    第一版管道竖线压在小鸟身上，24px 下糊成一根棍；
    第二版鸟身又压得太扁。现在管道只留右侧上下两段，鸟身抬到视口中央、
    高度撑到 3.4，嘴与尾各两笔，中间留白保证 16px 下也能分出「鸟 / 管」。 */
export function IconGameFlappy(p: IconProps) {
  return (
    <svg {...base(p)}>
      {/* 管道：上下两段，中间缺口 */}
      <path d="M18.6 2.8v6M18.6 15.2v6" />
      <path d="M16 2.8h5.2M16 21.2h5.2" />
      {/* 鸟身：一个偏圆的轮廓 */}
      <path d="M4 11.8c.6-2 2.5-3.4 4.8-3.4 2.6 0 4.4 1.7 4.4 4.2s-1.7 3.8-3.9 3.8H7.6" />
      {/* 嘴 */}
      <path d="M4 11.8 1.8 10.4l1.4 3-1.4 1.4 3.1-.6" />
      <circle cx="10.6" cy="11.4" r="0.85" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** 听写填空 —— 笔尖落在格线上 */
export function IconGameDictation(p: IconProps) {
  return (
    <svg {...base(p)}>
      <path d="M4.4 4.6h10.8" />
      <path d="M4.4 8.8h10.8" />
      <path d="M4.4 13h6.2" />
      <path d="M16.2 9.6l3.2 3.2-6.4 6.4-3.2.8.8-3.2 5.6-7.2Z" />
    </svg>
  );
}

/** 听音辨词 —— 耳机 */
export function IconGameListen(p: IconProps) {
  return (
    <svg {...base(p)}>
      <path d="M4.4 14.4v-2.6a7.6 7.6 0 0 1 15.2 0v2.6" />
      <rect x="2.6" y="13.8" width="4" height="6" rx="1.8" />
      <rect x="17.4" y="13.8" width="4" height="6" rx="1.8" />
    </svg>
  );
}

/** 60 秒快问快答 —— 闪电 */
export function IconGameSprint(p: IconProps) {
  return (
    <svg {...base(p)}>
      <path d="M13.4 2.8 5.6 13.4h5l-1 7.8 8-10.8h-5l.8-7.6Z" />
    </svg>
  );
}

/** 趣味阅读闯关 —— 报纸 */
export function IconGameReading(p: IconProps) {
  return (
    <svg {...base(p)}>
      <path d="M4 6.2h12.4v12.4H5.6A1.6 1.6 0 0 1 4 17V6.2Z" />
      <path d="M16.4 9h2.4a1.2 1.2 0 0 1 1.2 1.2v7a1.6 1.6 0 0 1-1.6 1.6" />
      <path d="M7.2 9.6h5.6v3.4H7.2z" />
      <path d="M7.2 15.2h8.8" />
    </svg>
  );
}

/** 句子重组 —— 三块词卡被打乱后重排。
    试过画拼图凸榫，但凸榫的圆弧方向（sweep-flag）极易画反成凹口，
    而且 16px 下凸榫本身也看不清 —— 图标不该靠这么细的结构传递语义。
    改成更直白的画法：三块长短不一的词卡上下错落，右侧一个换位箭头，
    「打乱 → 重排」这个动作一眼可读，也不依赖任何细部。 */
export function IconGameSentence(p: IconProps) {
  return (
    <svg {...base(p)}>
      <rect x="2.6" y="4.2" width="12.4" height="4" rx="1.6" />
      <rect x="5.4" y="10" width="12.4" height="4" rx="1.6" />
      <rect x="2.6" y="15.8" width="12.4" height="4" rx="1.6" />
      <path d="M18.4 6.2v11.6" />
      <path d="m16.2 8.4 2.2-2.2 2.2 2.2" />
      <path d="m16.2 15.6 2.2 2.2 2.2-2.2" />
    </svg>
  );
}

/** 趣味写作 / 翻译 —— 稿纸 + 笔 */
export function IconGameWriting(p: IconProps) {
  return (
    <svg {...base(p)}>
      <path d="M5 3.8h9.6l4 4v12.4H5V3.8Z" />
      <path d="M14.4 3.8v4.2h4.2" />
      <path d="M8.2 12.4h7M8.2 16h4.6" />
    </svg>
  );
}

/* ---------------- 状态类 ----------------
   这几个原先用 emoji（🔒 / 🔊），问题和大图标一样：跨系统字形不一致，
   Windows 上是彩色方块、Linux 容器里可能直接缺字变成了豆腐块。
   锁还带语义（未解锁），缺字就等于把功能说明也一起丢了。 */

/** 未解锁 —— 挂锁 */
export function IconLock(p: IconProps) {
  return (
    <svg {...base(p)}>
      <rect x="4.6" y="10.4" width="14.8" height="10" rx="2.4" />
      <path d="M8 10.4V7.6a4 4 0 0 1 8 0v2.8" />
      <circle cx="12" cy="15.2" r="1.1" fill="currentColor" stroke="none" />
      <path d="M12 16v1.8" />
    </svg>
  );
}

/** 播放发音 —— 喇叭 + 声波 */
export function IconSpeaker(p: IconProps) {
  return (
    <svg {...base(p)}>
      <path d="M4 9.4h3.2L12 5.8v12.4L7.2 14.6H4V9.4Z" />
      <path d="M15.4 9.2a3.8 3.8 0 0 1 0 5.6" />
      <path d="M17.8 6.8a7.2 7.2 0 0 1 0 10.4" />
    </svg>
  );
}

/* ---------------- 排行榜奖牌 ----------------
   金银铜三档，靠 fill 与 stroke 的深浅区分，不靠色相硬凑。
   原先用 🥇🥈🥉：在 Windows 上是三块彩色塑料，在 Linux 容器里可能整块缺字 ——
   前三名恰恰是最需要一眼看清的位置。 */
const MEDAL_TONE = {
  1: { fill: "#f6e0a8", ring: "#c9971f" },
  2: { fill: "#eceef1", ring: "#98a0aa" },
  3: { fill: "#f2ddc9", ring: "#b3773f" },
} as const;

export function IconMedal({
  rank,
  size = 18,
  className,
}: {
  rank: 1 | 2 | 3;
  size?: number;
  className?: string;
}) {
  const tone = MEDAL_TONE[rank];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {/* 绶带：两片斜带 */}
      <path d="m8.6 2.6 3.4 6.2-3 1.7L5.4 4.3a1 1 0 0 1 .86-1.7h2.34Z" fill={tone.ring} fillOpacity="0.5" />
      <path d="m15.4 2.6-3.4 6.2 3 1.7 3.6-6.2a1 1 0 0 0-.86-1.7h-2.34Z" fill={tone.ring} fillOpacity="0.32" />
      {/* 牌面 */}
      <circle cx="12" cy="15" r="6.2" fill={tone.fill} stroke={tone.ring} strokeWidth="1.4" />
      <circle cx="12" cy="15" r="4.1" stroke={tone.ring} strokeWidth="0.9" strokeOpacity="0.55" />
      {/* 牌面上的名次刻度：一道 / 两道 / 三道 */}
      {Array.from({ length: rank }).map((_, i) => (
        <path
          key={i}
          d={`M${11.1 - i * 1.0 + rank * 0.5} 15h0.1`}
          stroke={tone.ring}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      ))}
    </svg>
  );
}