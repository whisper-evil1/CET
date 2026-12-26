/**
 * 牌面短释义的纯函数实现（Web 客户端 + 服务端共用）。
 *
 * 原先住在 `src/components/arcade/word-pool.ts`（带 "use client"，引了 React hooks），
 * 但服务端 `/api/vocab/game-levels` 也要用它 —— 关卡里 towards / toward 两个词的
 * 短释义都是「对于，为了」，同一关出现两张一模一样的中文牌，玩家会觉得
 * 「明明一样却不让我配」。服务端按牌面文案去重后再切关，保证同一关 10 张中文牌互不撞车。
 */

/** 释义里混进来的词性前缀（"a. 早先的" / "vt. 减少"），牌面上不需要 */
export const POS_PREFIX = /^(a|ad|adj|adv|n|v|vt|vi|prep|pron|conj|art|num|int|aux)\.\s*/i;

/**
 * 收尾清理：去掉未闭合的括号和尾部标点。
 *
 * 离线词库常有「前面的（previous）」这种带英文原词的补充说明，
 * 截断后就成了「前面的（prev」——半个括号挂在牌面上很难看，也很难读。
 * 这里把没配上的括号整段砍掉，再收掉尾巴上的逗号句号。
 */
export function tidy(text: string): string {
  let out = text;
  for (let i = 0; i < 4; i++) {
    const open = Math.max(out.lastIndexOf("（"), out.lastIndexOf("("));
    const close = Math.max(out.lastIndexOf("）"), out.lastIndexOf(")"));
    if (open > close) out = out.slice(0, open);
    else break;
  }
  return out.replace(/[\s,，、;；.。:~]+$/, "").trim();
}

/**
 * 释义收窄到「一眼能扫完」的长度。
 *
 * 离线词库的释义常常一整行，country 甚至会带出「[计] DOS外部命令:用于设定国家代码…」
 * 这种跟四六级无关的义项。配对游戏里 16 个格子各三四行，牌面立刻变成长文，
 * 玩家没法在 90 秒里扫完。所以：
 *   1. 去掉 [经][计][医] 这类领域标记和 a./vt. 这类词性前缀；
 *   2. 按逗号/分号切开，最多留 2 个义项；
 *   3. 超长按整字截断，并砍掉截断处半个括号。
 * 所有牌面走同一套规则（正确项也一样），不影响公平，只是更好读。
 */
export function shortDef(word: { definition?: string }, maxLen = 22): string {
  const raw = (word.definition || "").replace(POS_PREFIX, "");
  const senses: string[] = [];
  for (const part of raw.split(/[,，;；、]/)) {
    const clean = tidy(part.replace(/\[[^\]]{1,6}\]/g, "").replace(POS_PREFIX, ""));
    // 单字义项多半是「放置, 产」这种把长义项切碎的结果（原词条其实是「产卵」被
    // 逗号拆开），留在牌面上读着别扭，还容易和别的词撞；有得选时优先跳过。
    if (!clean || clean.length < 2 || senses.includes(clean)) continue;
    senses.push(clean);
    if (senses.length >= 2) break;
  }

  const text = senses.join("，") || tidy(raw) || "（释义待补）";
  if (text.length <= maxLen) return text;
  const cut = tidy(text.slice(0, maxLen));
  return `${cut || text.slice(0, maxLen)}…`;
}
