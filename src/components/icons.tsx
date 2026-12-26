/**
 * 图标库：通用图标走 lucide，垂直语义图标自绘。
 *
 * 为什么不全换成 lucide，也不全自绘：
 *   1) 通用图标（首页/搜索/星标/相机/时钟…）语义全世界共通，lucide 那套是
 *      打磨过的，笔画间距和视觉重量比手绘稳。自己再画一遍只是重复劳动，
 *      而且我画的版本在 16px 下明显不如它干净。
 *   2) 十四个闯关图标不是装饰，是「这一关的身份」。换成通用手柄或书本，
 *      十四关会长得一样 —— 玩家靠图标认关，认不出来就等于丢了导航。
 *      这类只能自绘。
 *   3) 奖牌要分金银铜三档，lucide 的 Medal 是单色线条，做不出来，保留自绘。
 *
 * 于是这份文件变成两层：wrap() 包出来的 lucide 图标 + 原来那批自绘 SVG。
 * 对外导出名一个没变，37 个名字、入参形状都没动，页面那边不用改。
 *
 * 规格统一：两边都是 24×24 viewBox、stroke 1.7、round 线帽、currentColor。
 * lucide 默认 strokeWidth 是 2，比这里的自绘粗一档，两套并排会一眼看出
 * 「这批重、那批轻」，所以下面统一压到 1.7。
 *
 * 不用图标字体、不用图片图标：图标字体多一次请求且老内核 FOUT 会闪成方块；
 * 图片图标高分屏发虚，还得每种颜色各备一份。内联 SVG 随 HTML 一起到，
 * 颜色走 currentColor，一套路径适配所有场合。
 *
 * 老内核提示：只用 path/circle/line/rect 与 stroke-* 属性，不用 CSS 变量、
 * 不用 mask。lucide 1.94 的 ESM 产物已核过，Chrome 80 起可跑。
 */
import type { LucideIcon } from "lucide-react";
import {
  House,
  Gamepad2,
  PenLine,
  BookOpen,
  Search,
  FileText,
  CircleAlert,
  Star,
  User,
  Camera,
  ChartColumn,
  ChartNoAxesColumn,
  Target,
  Flame,
  Clock,
  Check,
  ArrowRight,
  Sparkles,
  BookMarked,
  Play,
  Volume2,
  Lock,
} from "lucide-react";

type IconProps = {
  size?: number;
  className?: string;
  /** 仅装饰用途时为 true：屏幕阅读器跳过，避免重复朗读 */
  decorative?: boolean;
};

/** 与自绘那批对齐的笔画粗细。lucide 默认 2，一起用会显重。 */
const STROKE = 1.7;

/**
 * 把 lucide 图标包成和自绘图标同一种签名（size / className / decorative）。
 *
 * 为什么包一层而不是让调用处直接写 <House size={20} strokeWidth={1.7} />：
 *   调用点有 100 多处，散写 strokeWidth 必然漏几个，漏掉的那几个就粗一档，
 *   插在一排图标里非常刺眼。包一层之后「粗细」只在这一个常量上定义。
 */
function wrap(Icon: LucideIcon) {
  return function WrappedIcon({ size = 20, className, decorative = true }: IconProps) {
    return (
      <Icon
        size={size}
        strokeWidth={STROKE}
        className={className}
        aria-hidden={decorative ? true : undefined}
        focusable="false"
      />
    );
  };
}

/* 以下仍保留给自绘图标用：统一 24 网格、1.7 笔画、圆线帽、currentColor。 */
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

/* ---------------- 导航类（lucide） ---------------- */

export const IconHome = wrap(House);
export const IconArcade = wrap(Gamepad2);
export const IconCreate = wrap(PenLine);
export const IconVocab = wrap(BookOpen);
export const IconSearch = wrap(Search);
export const IconPapers = wrap(FileText);
export const IconMistake = wrap(CircleAlert);
export const IconStar = wrap(Star);
export const IconRank = wrap(ChartNoAxesColumn);
export const IconUser = wrap(User);

/* ---------------- 功能类（lucide） ---------------- */

export const IconCamera = wrap(Camera);
export const IconChart = wrap(ChartColumn);
export const IconTarget = wrap(Target);
export const IconFlame = wrap(Flame);
export const IconClock = wrap(Clock);
export const IconCheck = wrap(Check);
export const IconArrowRight = wrap(ArrowRight);
export const IconSparkle = wrap(Sparkles);
export const IconBook = wrap(BookMarked);
export const IconPlay = wrap(Play);

/* ---------------- 状态类（lucide） ---------------- */

export const IconLock = wrap(Lock);
export const IconSpeaker = wrap(Volume2);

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