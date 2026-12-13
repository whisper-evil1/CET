/**
 * 答对后的鼓励语阶梯。
 *
 * 为什么单独抽出来：
 *   1. 背单词（ReviewGame）、刷词（FlashSession）、趣味背单词都各写了一套连击判断，
 *      文案和语音容易对不上（画面上写 "Great job!"、语音念 "Nice!"）；
 *   2. 鼓励语必须随连对次数**逐级上升**，而不是 3 连才突然出现一句；
 *      阶梯放在纯函数里，才能写断言测「1 连有话说、5 连比 1 连强、断了归零」。
 *
 * 设计约束：
 *   - `text` 是画面上显示的短句（英文，跟读时语音念同一句，避免图文不一致）；
 *   - `say` 是语音念的内容，允许比 `text` 长（例如显示 "On fire!"、念 "You're on fire!"）；
 *   - 返回值只由 streak 决定，不引入随机数 —— 同一输入永远同一输出，可测、可复现。
 */

export type Praise = {
  /** 命中这一档所需的连对次数（含） */
  at: number;
  /** 画面文案（英文短句） */
  text: string;
  /** 语音朗读内容 */
  say: string;
  emoji: string;
  /** 档位序号，越大越强；UI 用它决定强调程度 */
  tier: number;
};

/**
 * 阶梯表，`at` 必须严格递增。
 *
 * 1~4 连每答对一次都换一句话，让「连续答对」立刻有上升感；
 * 5 连以后拉长间隔，避免高频重复同一批词，也让高阶鼓励显得稀有。
 */
const LADDER: readonly Omit<Praise, "tier">[] = [
  { at: 1, text: "Nice!", say: "Nice!", emoji: "👏" },
  { at: 2, text: "Great!", say: "Great!", emoji: "✨" },
  { at: 3, text: "Great job!", say: "Great job!", emoji: "🔥" },
  { at: 4, text: "Well done!", say: "Well done!", emoji: "💪" },
  { at: 5, text: "On fire!", say: "You're on fire!", emoji: "⚡" },
  { at: 6, text: "Excellent!", say: "Excellent!", emoji: "🌟" },
  { at: 8, text: "Unstoppable!", say: "Unstoppable!", emoji: "👑" },
  { at: 10, text: "Perfect!", say: "Perfect!", emoji: "🎯" },
  { at: 12, text: "Legendary!", say: "Legendary!", emoji: "🏆" },
];

/** 最高档的连对次数；超过它继续用最高档，不再无限加码 */
export const PRAISE_MAX_AT = LADDER[LADDER.length - 1]!.at;

/**
 * 所有会念出口的鼓励语，供页面挂载时预取音频。
 *
 * 不预取的话，第一次答对要等「取音频 → 解码 → 播放」，在慢网下就是
 * 「卡片已经变绿了，声音一秒后才来」，听感像没响。预取后开口延迟只剩几十毫秒。
 */
export const PRAISE_LINES: readonly string[] = LADDER.map((step) => step.say);

/**
 * 取当前连对次数对应的鼓励语；`streak < 1`（答错、尚未作答）返回 null。
 *
 * @example
 *   praiseFor(0)  // null
 *   praiseFor(1)  // { text: "Nice!", ... }
 *   praiseFor(5)  // { text: "On fire!", ... }
 *   praiseFor(99) // 同 12 连的 "Legendary!"
 */
export function praiseFor(streak: number): Praise | null {
  if (!Number.isFinite(streak) || streak < 1) return null;
  let hit = LADDER[0]!;
  let tier = 1;
  for (let i = 0; i < LADDER.length; i += 1) {
    const step = LADDER[i]!;
    if (streak >= step.at) {
      hit = step;
      tier = i + 1;
    } else {
      break;
    }
  }
  return { ...hit, tier };
}

/**
 * 连对下一次升级还差几次 —— 用来在 HUD 上写「再对 2 次有惊喜」这类文案。
 * 已经在最高档返回 0。
 */
export function praiseGap(streak: number): number {
  if (!Number.isFinite(streak) || streak < 0) return LADDER[0]!.at;
  const next = LADDER.find((step) => step.at > streak);
  return next ? next.at - streak : 0;
}
