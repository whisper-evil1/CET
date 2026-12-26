/**
 * 跟读评分纯函数单测（npm run test:pronounce-score）。
 * 全部确定性断言，不依赖浏览器 / 麦克风 / 网络。
 */
import { scoreReading, normalizeReadingText, isNearWord } from "../src/lib/pronounce-score.ts";

let failed = 0;
function check(name, cond, detail) {
  if (cond) {
    console.log(`PASS  ${name}`);
  } else {
    failed += 1;
    console.error(`FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

/* ---- 归一化 ---- */
check("normalize lowercases", normalizeReadingText("Hello World") === "hello world");
check("normalize strips punct", normalizeReadingText("don't stop, now!") === "dont stop now");
check("normalize collapses space", normalizeReadingText("  a   b\n c ") === "a b c");

/* ---- 全对 ---- */
const full = scoreReading("The quick brown fox", "the quick brown fox");
check("perfect score 100", full.score === 100, `got ${full.score}`);
check("perfect grade A", full.grade === "A");
check("perfect hit 4", full.hitCount === 4);
check("perfect no miss/extra", full.missedCount === 0 && full.extraCount === 0);

/* ---- 大小写与标点不影响 ---- */
const loose = scoreReading("Hello, world!", "hello world");
check("punct-insensitive 100", loose.score === 100, `got ${loose.score}`);

/* ---- 漏读 ---- */
const missed = scoreReading("one two three four", "one two three");
check("missed score 75", missed.score === 75, `got ${missed.score}`);
check("missed grade B", missed.grade === "B");
check("missed count 1", missed.missedCount === 1 && missed.hitCount === 3);
check(
  "missed word marked",
  missed.words.find((w) => w.word === "four")?.verdict === "missed",
);

/* ---- 多读（插入扣分） ---- */
const extra = scoreReading("good morning", "good morning everyone today");
check("extra hit 2", extra.hitCount === 2);
check("extra count 2", extra.extraCount === 2);
check("extra score < 100", extra.score < 100, `got ${extra.score}`);
check(
  "extra words appended",
  extra.words.filter((w) => w.verdict === "extra").length === 2,
);

/* ---- 全错 ---- */
const wrong = scoreReading("alpha beta gamma", "x y z");
check("wrong score 0", wrong.score === 0, `got ${wrong.score}`);
check("wrong grade D", wrong.grade === "D");
check("wrong all missed", wrong.missedCount === 3);

/* ---- 顺序颠倒（LCS 词序敏感：打乱视为漏+多） ---- */
const shuffled = scoreReading("one two three", "three one two");
// LCS 词序敏感：one/two/three 的公共子序列长度 < 3
check("shuffled not full marks", shuffled.score < 100, `got ${shuffled.score}`);

/* ---- 空输入 ---- */
const emptyHeard = scoreReading("hello", "");
check("empty heard score 0", emptyHeard.score === 0);
check("empty heard missed 1", emptyHeard.missedCount === 1);
const emptyTarget = scoreReading("", "hi");
check("empty target grade D", emptyTarget.grade === "D");

/* ---- 单词跟读 ---- */
const word = scoreReading("abandon", "abandon");
check("single word 100", word.score === 100 && word.grade === "A");

/* ---- 收缩词：don't == dont ---- */
const contract = scoreReading("don't give up", "dont give up");
check("apostrophe-insensitive", contract.score === 100, `got ${contract.score}`);

/* ---- 近词判定（ASR 听差一个字母） ---- */
check("near exact", isNearWord("abandon", "abandon"));
check("near drop letter", isNearWord("abandon", "abandun") && isNearWord("abandun", "abandon"));
check("near swap letter", isNearWord("quick", "quiok"));
check("near insert letter", isNearWord("hello", "helllo"));
check("near delete letter", isNearWord("hello", "hell"));
check("not near two edits", !isNearWord("quick", "quiet"));
check("not near short words", !isNearWord("the", "teh") && !isNearWord("to", "too"));
check("not near different", !isNearWord("abandon", "serendipity"));

/* ---- 近词回收进评分 ---- */
const soft = scoreReading("abandon", "abandun");
check("soft hit full credit", soft.score === 100 && soft.grade === "A", `got ${soft.score}`);
check("soft no miss", soft.missedCount === 0 && soft.hitCount === 1);
check(
  "soft flag set",
  soft.words.find((w) => w.word === "abandon")?.soft === true,
);
check(
  "soft verdict ok",
  soft.words.find((w) => w.word === "abandon")?.verdict === "ok",
);

const softSent = scoreReading("the quick brown fox", "the quiok brown fox");
check("soft sentence hit 4", softSent.hitCount === 4, `got ${softSent.hitCount}`);
check("soft sentence not missed", softSent.missedCount === 0);
check(
  "soft only the near one",
  softSent.words.filter((w) => w.soft).length === 1 &&
    softSent.words.find((w) => w.soft)?.word === "quick",
);

// 精确命中优先于近词：能精确配对时不把 soft 标在精确词上
const mixed = scoreReading("read book", "read book");
check("exact has no soft", mixed.words.every((w) => !w.soft));

// 短词严格：the/teh 不得近词放行
const shortStrict = scoreReading("the cat", "teh cat");
check("short word not soft-recovered", shortStrict.missedCount >= 1, `missed ${shortStrict.missedCount}`);
check(
  "teh marked missed or extra",
  shortStrict.words.some((w) => w.word === "the" && w.verdict === "missed") ||
    shortStrict.words.some((w) => w.word === "teh" && w.verdict === "extra"),
);

/* ---- 反馈文案 ---- */
check("feedback non-empty", typeof full.feedback === "string" && full.feedback.length > 0);
check("soft feedback mentions", soft.feedback.includes("接近"), soft.feedback);
check("exact feedback no soft note", !full.feedback.includes("接近"));

console.log(
  failed === 0
    ? "pronounce-score: all pass"
    : `pronounce-score: ${failed} failed`,
);
process.exit(failed === 0 ? 0 : 1);
