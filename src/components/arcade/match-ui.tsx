"use client";

import { Link } from "next-view-transitions";
import { StarRow } from "./game-hud";
// ldrs 的 React 版是普通 div + CSS 变量，不是 web component，SSR 安全。
// 每个 loader 单独一个 CSS 文件，只引这一个（不是整个库），
// 所以打包后只多这一份约 1KB 的样式。
import { DotWave } from "ldrs/react";
import "ldrs/react/DotWave.css";

/**
 * 配对四连共用的「开局卡 / 结算卡」。
 *
 * 四个游戏的规则不同，但开局要交代的东西完全一样（几条说明 + 一个开始按钮），
 * 结算要展示的东西也完全一样（星级 + 三个数字 + 错词 + 再来一局）。
 * 这层统一之后，四个游戏页面的视觉节奏和文案口径不会各写一套。
 *
 * 开始按钮是**必需**的，不只是仪式感：听音辨词和拼写达人要用 Web Audio /
 * 语音合成发声，浏览器要求先有一次用户手势，否则首次播放会被静默拦掉。
 */

export function GameIntro({
  bullets,
  cta,
  onStart,
  note,
  onBack,
  backLabel = "回游戏厅",
  large = false,
}: {
  bullets: string[];
  cta: string;
  onStart: () => void;
  note?: string;
  /** 嵌在别的页面里时用它返回（比如生词本里的背词模式）；不传就回游戏厅 */
  onBack?: () => void;
  backLabel?: string;
  /** 大号版：背单词板块用，字号与间距整体放大一档 */
  large?: boolean;
}) {
  return (
    <div className={`card-soft mx-auto mt-5 w-full max-w-[860px] ${large ? "p-8 sm:p-10" : "p-6 sm:p-8"}`}>
      <p className={`tracking-[0.24em] g-blue uppercase ${large ? "text-[12.5px]" : "text-[10.5px]"}`}>Ready</p>
      <h2 className={`mt-2.5 font-serif g-ink ${large ? "text-[28px]" : "text-[22px]"}`}>准备好了就开始</h2>
      <ul className={`mt-5 ${large ? "space-y-3" : "space-y-2"}`}>
        {bullets.map((line) => (
          <li key={line} className={`flex gap-2.5 leading-[1.8] g-mute ${large ? "text-[15.5px]" : "text-[12.5px]"}`}>
            <span aria-hidden="true" className={`mt-[7px] shrink-0 rounded-full bg-[#c9d2e0] ${large ? "h-[7px] w-[7px]" : "h-[5px] w-[5px]"}`} />
            <span className="min-w-0">{line}</span>
          </li>
        ))}
      </ul>
      {note && <p className={`mt-4 leading-[1.7] g-mute ${large ? "text-[13.5px]" : "text-[11.5px]"}`}>{note}</p>}
      <div className="mt-7 flex flex-wrap items-center gap-3.5">
        <button type="button" onClick={onStart} className={large ? "btn-game-lg" : "btn-game"}>
          {cta}
        </button>
        {onBack ? (
          <button type="button" onClick={onBack} className={large ? "btn-game-ghost-lg" : "btn-game-ghost"}>
            {backLabel}
          </button>
        ) : (
          <Link href="/arcade" className={large ? "btn-game-ghost-lg" : "btn-game-ghost"}>
            {backLabel}
          </Link>
        )}
      </div>
    </div>
  );
}

export type ResultStat = { label: string; value: string };

export function GameResult({
  headline,
  subline,
  stars,
  stats,
  wrong,
  wrongTitle,
  onAgain,
  againLabel = "再来一局",
  onBack,
  backLabel = "回游戏厅",
  large = false,
}: {
  headline: string;
  subline?: string;
  stars: number;
  stats: ResultStat[];
  wrong?: { word: string; answer: string }[];
  wrongTitle?: string;
  onAgain: () => void;
  againLabel?: string;
  /** 嵌在别的页面里时用它返回；不传就回游戏厅 */
  onBack?: () => void;
  backLabel?: string;
  /** 大号版：背单词板块用 */
  large?: boolean;
}) {
  return (
    <div className={`card-soft mx-auto mt-5 w-full max-w-[860px] ${large ? "p-8 sm:p-10" : "p-6 sm:p-8"}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={`tracking-[0.24em] g-blue uppercase ${large ? "text-[12.5px]" : "text-[10.5px]"}`}>Round clear</p>
          <h2 className={`mt-2.5 font-serif g-ink ${large ? "text-[29px]" : "text-[23px]"}`}>{headline}</h2>
          {subline && <p className={`mt-2 leading-[1.8] g-mute ${large ? "text-[15px]" : "text-[12.5px]"}`}>{subline}</p>}
        </div>
        <StarRow stars={stars} size={large ? 28 : 22} />
      </div>

      <div className={`mt-6 grid grid-cols-3 ${large ? "gap-3" : "gap-2.5"}`}>
        {stats.map((cell) => (
          <div key={cell.label} className={`min-w-0 rounded-[12px] border g-line ${large ? "px-4 py-3.5" : "px-3 py-2.5"}`}>
            <p className={`g-mute ${large ? "text-[12.5px]" : "text-[10.5px]"}`}>{cell.label}</p>
            <p className={`mt-1.5 truncate font-mono leading-none font-semibold g-ink ${large ? "text-[21px]" : "text-[17px]"}`}>
              {cell.value}
            </p>
          </div>
        ))}
      </div>

      {wrong && wrong.length > 0 && (
        <div className="mt-6">
          <p className={`g-mute ${large ? "text-[14px]" : "text-[12px]"}`}>{wrongTitle ?? "这几个没记住，已经排到下一轮复习："}</p>
          <ul className="mt-2.5 divide-y divide-[#eef1f6] border-t g-line">
            {wrong.map((item) => (
              <li key={item.word} className={`flex flex-wrap items-baseline gap-x-2.5 gap-y-1 ${large ? "py-2.5" : "py-2"}`}>
                <span className={`font-mono font-medium g-ink ${large ? "text-[16px]" : "text-[13.5px]"}`}>{item.word}</span>
                <span className={`min-w-0 g-mute ${large ? "text-[14px]" : "text-[12px]"}`}>{item.answer}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className={`mt-7 flex flex-wrap ${large ? "gap-3" : "gap-2.5"}`}>
        <button type="button" onClick={onAgain} className={large ? "btn-game-lg" : "btn-game"}>
          {againLabel}
        </button>
        {onBack ? (
          <>
            <button type="button" onClick={onBack} className={large ? "btn-game-ghost-lg" : "btn-game-ghost"}>
              {backLabel}
            </button>
          </>
        ) : (
          <>
            <Link href="/arcade" className={large ? "btn-game-ghost-lg" : "btn-game-ghost"}>
              {backLabel}
            </Link>
            <Link href="/vocab" className={large ? "btn-game-ghost-lg" : "btn-game-ghost"}>
              看生词本
            </Link>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * 取词 / 出题期间的等待卡。
 *
 * 原来只有一行灰字，没有任何视觉指示 —— 12 个游戏、24 处引用都长这样。
 * 取词要走一次接口（慢的时候 1–2 秒），纯文字会让人以为页面卡死了。
 *
 * 现在接 ldrs 的 DotWave（4 个点依次跳），配色只取站内朱砂：
 * 同步点在于「这批数据是给一局游戏用的」—— 四点跳动比转圈更贴街机手感，
 * 转圈太像表单提交中的通用等待。
 *
 * 尺寸定 64 是量出来的，不是拍的：一开始按「和 13px 文字同一量级」取了 28，
 * 截图一看四个点只是卡片里的小斑点 —— 容器是 1132×134，28px 在里头没有重量。
 * 用 DOM 注入硬改 --uib-size 试了 40/56/72/88 四档，
 * 56 起跳轨迹才读得清，72 的间距最舒展，88 开始压过文字。
 * 取 64（两档之间）是为了留出下面这行 13px 文字的分量：
 * 加载指示要显眼，但不能喧宾夺主成页面的主角。
 * gap-4 / p-12 一起放大，容器高度才撑得住这个尺寸。
 *
 * 用 React 版而不是 web component 版：
 *   - React 版是 <div> + CSS 变量，SSR 能直出，不依赖 customElements；
 *   - web component 版要等客户端注册，首帧是空元素，闪一下才出来。
 * 尺寸 28、stroke 无关（DotWave 不用），速度 1.4 比默认 1.15 慢一点 ——
 * 默认速度在 28px 下有点急，像在催人。
 */
export function GameLoading({ text }: { text: string }) {
  return (
    <div className="card-soft mt-5 flex flex-col items-center gap-4 p-12 text-center text-[13px] g-mute">
      <DotWave size={64} speed={1.4} color="var(--color-accent)" />
      <span>{text}</span>
    </div>
  );
}

export function GameError({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <div className="card-soft mt-5 p-8 text-center">
      <p className="text-[13.5px] text-wrong">{text}</p>
      <button type="button" onClick={onRetry} className="btn-game mt-4">
        重试
      </button>
    </div>
  );
}
