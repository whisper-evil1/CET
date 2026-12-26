/**
 * 跟读评分 —— 纯函数，不碰麦克风、不发网络请求。
 *
 * ASR（语音识别）只负责把听到的话转成文本；「读得像不像」由这里判定：
 *   1. 归一化：小写、去标点、统一空白（不纠词形，不猜同义词）；
 *   2. 词级对齐：先 LCS 精确命中，再对剩余词做「近词」回收
 *      （编辑距离 ≤1 且双方词长 ≥4，吃掉 ASR 常见的漏字母/错字母）；
 *      多读的词记 inserted，漏读的词记 missed；
 *   3. 得分 = 命中率，插入词按半词扣分（读错一个杂词不应抵消整句命中）；
 *   4. 档位：A/B/C/D，阈值固定，同一输入永远同一输出。
 *
 * 为什么不直接用编辑距离：编辑距离把「认错一个字母」和「漏掉一个词」
 * 都记 1 次替换，教学反馈里说不清「哪个词没读到」；LCS 词级对齐能给出
 * 逐词命中表，前端才能把读错的词标红。
 *
 * 为什么要有近词回收：Chrome 云端识别把 abandon 听成 abandun、quick 听成
 * quiok 是常态。若只做精确匹配，用户明明读对了却被打 D，跟读就没人用了。
 * 近词只放宽「一个字母」且短词（<4）保持严格，避免 the/teh 这类误放行。
 */

export type WordVerdict = "ok" | "missed" | "extra";

export type ScoredWord = {
  /** 目标文本中的词（extra 行为识别出的多读词） */
  word: string;
  verdict: WordVerdict;
  /** true = 靠近词规则回收（ASR 听差一个字母），并非精确命中 */
  soft?: boolean;
};

export type ReadingScore = {
  /** 0–100，整数 */
  score: number;
  grade: "A" | "B" | "C" | "D";
  /** 目标词数 */
  targetCount: number;
  /** 命中词数 */
  hitCount: number;
  /** 漏读词数 */
  missedCount: number;
  /** 多读词数 */
  extraCount: number;
  /** 按目标顺序的逐词判定，尾部附多读词 */
  words: ScoredWord[];
  /** 一句话反馈（中文，可直接展示） */
  feedback: string;
};

/** 归一化：小写 → 去标点 → 折叠空白。不做词干、不做同义替换。 */
export function normalizeReadingText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’']/g, "") // don't → dont，与 ASR 常见输出对齐
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenize(text: string): string[] {
  const n = normalizeReadingText(text);
  return n.length ? n.split(" ") : [];
}

/**
 * 编辑距离是否 ≤1（只判断这一个阈值，比通用 Levenshtein 更省且可测）。
 * 允许 1 次替换 / 1 次插入 / 1 次删除。
 */
function withinOneEdit(a: string, b: string): boolean {
  if (a === b) return true;
  const n = a.length;
  const m = b.length;
  if (Math.abs(n - m) > 1) return false;
  if (n === m) {
    let diff = 0;
    for (let i = 0; i < n; i += 1) {
      if (a[i] !== b[i]) {
        diff += 1;
        if (diff > 1) return false;
      }
    }
    return diff === 1;
  }
  // 长短差 1：允许跳过长串里的一个字符
  const short = n < m ? a : b;
  const long = n < m ? b : a;
  let i = 0;
  let j = 0;
  let skipped = false;
  while (i < short.length && j < long.length) {
    if (short[i] === long[j]) {
      i += 1;
      j += 1;
    } else {
      if (skipped) return false;
      skipped = true;
      j += 1;
    }
  }
  return true;
}

/**
 * 近词判定（确定性）：精确，或双方都 ≥4 字母且编辑距离 ≤1。
 * 短词（the/he/a 等）必须精确 —— 否则 too/tea 之类会误放行。
 */
export function isNearWord(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length < 4 || b.length < 4) return false;
  return withinOneEdit(a, b);
}

/** 目标词序列与识别词序列的 LCS 对齐（词级，确定性）。 */
function lcsAlign(target: string[], heard: string[]): boolean[][] {
  const n = target.length;
  const m = heard.length;
  // dp[i][j] = target[i:] 与 heard[j:] 的 LCS 长度，末行末列可直接命中边界
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      if (target[i] === heard[j]) dp[i][j] = dp[i + 1][j + 1] + 1;
      else dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  // 回溯命中表
  const hit: boolean[][] = Array.from({ length: n }, () => new Array<boolean>(m).fill(false));
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (target[i] === heard[j] && dp[i][j] === dp[i + 1][j + 1] + 1) {
      hit[i][j] = true;
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      i += 1;
    } else {
      j += 1;
    }
  }
  return hit;
}

/**
 * 跟读评分主入口。
 *
 * @param target 朗读目标（原文句子 / 单词）
 * @param heard  ASR 识别出的用户语音文本
 */
export function scoreReading(target: string, heard: string): ReadingScore {
  const tWords = tokenize(target);
  const hWords = tokenize(heard);

  if (tWords.length === 0) {
    return {
      score: 0,
      grade: "D",
      targetCount: 0,
      hitCount: 0,
      missedCount: 0,
      extraCount: hWords.length,
      words: hWords.map((w) => ({ word: w, verdict: "extra" as const })),
      feedback: "目标文本为空，无法评分。",
    };
  }

  const hit = lcsAlign(tWords, hWords);
  const hitTarget = new Array<boolean>(tWords.length).fill(false);
  const hitHeard = new Array<boolean>(hWords.length).fill(false);
  for (let i = 0; i < tWords.length; i += 1) {
    for (let j = 0; j < hWords.length; j += 1) {
      if (hit[i][j]) {
        hitTarget[i] = true;
        hitHeard[j] = true;
      }
    }
  }

  // 精确对齐后的「近词」回收：只吃掉 ASR 听差一个字母的漏读，
  // 且每个识别词只能被回收一次（左到右、先到先得，确定性）。
  // 注意：精确相等但 LCS 未对齐的词（读乱序）保持漏/多，不在此放行 ——
  // 否则 "three one two" 会被当成全对，词序敏感性就没了。
  const softTarget = new Array<boolean>(tWords.length).fill(false);
  for (let i = 0; i < tWords.length; i += 1) {
    if (hitTarget[i]) continue;
    for (let j = 0; j < hWords.length; j += 1) {
      if (hitHeard[j]) continue;
      if (tWords[i] !== hWords[j] && isNearWord(tWords[i], hWords[j])) {
        hitTarget[i] = true;
        hitHeard[j] = true;
        softTarget[i] = true;
        break;
      }
    }
  }

  const words: ScoredWord[] = tWords.map((w, i) => ({
    word: w,
    verdict: hitTarget[i] ? ("ok" as const) : ("missed" as const),
    ...(hitTarget[i] && softTarget[i] ? { soft: true as const } : {}),
  }));
  const extras = hWords.filter((_, j) => !hitHeard[j]);
  words.push(...extras.map((w) => ({ word: w, verdict: "extra" as const })));

  const hitCount = hitTarget.filter(Boolean).length;
  const missedCount = tWords.length - hitCount;
  const extraCount = extras.length;

  // 命中率为主，多读词按半个扣；clamp 到 0–100
  const raw = (hitCount / tWords.length) * 100 - extraCount * 5;
  const score = Math.max(0, Math.min(100, Math.round(raw)));

  const grade: ReadingScore["grade"] =
    score >= 90 ? "A" : score >= 75 ? "B" : score >= 60 ? "C" : "D";

  const softCount = softTarget.filter(Boolean).length;
  const softNote = softCount ? `（${softCount} 个词接近但不完全准）` : "";
  const feedback =
    grade === "A"
      ? `很标准！${hitCount}/${tWords.length} 个词都读到了${softNote}。`
      : grade === "B"
        ? `不错，命中 ${hitCount}/${tWords.length} 词${missedCount ? `，还有 ${missedCount} 个词没读清` : ""}${softNote}。`
        : grade === "C"
          ? `及格线以上，命中 ${hitCount}/${tWords.length} 词${missedCount ? `，${missedCount} 个词需要再听一遍跟读` : ""}${softNote}。`
          : `命中 ${hitCount}/${tWords.length} 词，先听一遍示范再慢慢跟读${softNote}。`;

  return {
    score,
    grade,
    targetCount: tWords.length,
    hitCount,
    missedCount,
    extraCount,
    words,
    feedback,
  };
}
