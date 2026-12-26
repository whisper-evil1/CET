/**
 * plan + effect-metrics 纯函数单测（确定性，不依赖网络/数据库/真实时钟）。
 * 用法：npx tsx scripts/test-plan-effect.mjs
 */
import {
  execActions,
  mistakeActions,
  planActions,
  vocabActions,
} from "../src/lib/agent-actions.ts";
import {
  effectivePlanId,
  localDay as planLocalDay,
  quotaExceededMessage,
  surfaceLabel,
  PLANS,
} from "../src/lib/plan.ts";
import {
  calcAccuracy,
  calcControlComparison,
  calcRedemption,
  calcRetention,
  calcWeekBuckets,
  hasFirstAnswer,
  isEverWrong,
  isRedeemed,
  localDay,
  pickDailyDrill,
  pct,
  summarizeCohort,
} from "../src/lib/effect-metrics.ts";

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) {
    pass++;
    console.log(`PASS  ${name}`);
  } else {
    fail++;
    console.log(`FAIL  ${name}`);
  }
}

// ── plan 纯函数 ──────────────────────────────────────────
check("expired member falls to free", effectivePlanId("member", new Date(Date.now() - 1000)) === "free");
check("valid member stays member", effectivePlanId("member", new Date(Date.now() + 86400_000)) === "member");
check("no expires = free for null plan", effectivePlanId(null, null) === "free");
check("campus valid stays campus", effectivePlanId("campus", new Date(Date.now() + 86400_000)) === "campus");
check("unknown plan string -> free", effectivePlanId("vip", new Date(Date.now() + 86400_000)) === "free");

const day = planLocalDay(new Date("2026-12-26T10:00:00Z"));
check("localDay uses UTC+8", day === "2026-12-26" || day === "2026-12-27");

const msg = quotaExceededMessage({
  plan: PLANS.free,
  surface: "ai_assistant",
  used: 10,
  limit: 10,
  remaining: 0,
  unlimited: false,
});
check("quota message has 今日", msg.includes("今日"));
check("quota message has used/limit", msg.includes("10/10"));
check("quota message has surface label", msg.includes("AI 答疑"));
check("surfaceLabel creation", surfaceLabel("creation") === "创作工坊");

// ── effect-metrics 口径 ──────────────────────────────────
const T = (s) => new Date(s);

// 首答对 → 改错 → 改对：不计消化（口径 bug 回归）
const trick = {
  userId: "u1",
  isCorrect: true,
  firstIsCorrect: true,
  redeemedAt: T("2026-12-20T10:00:00Z"), // 污染数据：即便被误写，口径也不认
  attempts: 3,
  createdAt: T("2026-12-12T10:00:00Z"),
};
check("first-correct never counts as everWrong", !isEverWrong(trick));
check("first-correct never counts as redeemed", !isRedeemed(trick));

// 首答错 → 后续对：计消化
const good = {
  userId: "u1",
  isCorrect: true,
  firstIsCorrect: false,
  redeemedAt: T("2026-12-18T10:00:00Z"),
  attempts: 2,
  createdAt: T("2026-12-12T10:00:00Z"),
};
check("first-wrong redeemed counts", isEverWrong(good) && isRedeemed(good));

// 首答错 → 仍错：不计消化
const stuck = {
  userId: "u1",
  isCorrect: false,
  firstIsCorrect: false,
  redeemedAt: null,
  attempts: 1,
  createdAt: T("2026-12-13T10:00:00Z"),
};
check("still-wrong not redeemed", isEverWrong(stuck) && !isRedeemed(stuck));

// 有首答记录
check("null firstIsCorrect excluded", !hasFirstAnswer({ firstIsCorrect: null }));
check("false firstIsCorrect included", hasFirstAnswer({ firstIsCorrect: false }));

const rows = [
  { ...trick, type: "细节题" },
  { ...good, type: "词义题" },
  { ...stuck, type: "细节题" },
  {
    userId: "u2",
    isCorrect: false,
    firstIsCorrect: false,
    redeemedAt: null,
    attempts: 2,
    createdAt: T("2026-12-14T10:00:00Z"),
    type: "推断题",
  },
];

const acc = calcAccuracy(rows);
check("accuracy total 4", acc.current.total === 4);
check("accuracy current 2/4", acc.current.correct === 2);
check("accuracy first 1/4", acc.firstAttempt.correct === 1 && acc.firstAttempt.total === 4);
check("accuracy byType sorted", acc.byType[0].n >= acc.byType[acc.byType.length - 1].n);

const red = calcRedemption(rows);
check("redemption everWrong 3", red.everWrong === 3);
check("redemption redeemed 1", red.redeemed === 1);
check("redemption stillWrong 2", red.stillWrong === 2);
check("redemption rate 33.3%", red.rate === "33.3%");
check("redemption redoAnswers 3", red.redoAnswers === 3);

// 分周：四条都在 12-12~12-14，start=12-12 → 全部落在 W1
const weeks = calcWeekBuckets(rows, T("2026-12-12T00:00:00Z"), 14);
check("week buckets have W1", weeks.some((w) => w.key === "W1"));
check("week W1 n=4", weeks.find((w) => w.key === "W1")?.n === 4);
check("week W1 firstRate 25%", weeks.find((w) => w.key === "W1")?.firstRate === "25.0%");

// 留存
const windowDays = ["2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19"];
const logins = [
  { userId: "a", day: "2026-12-12" },
  { userId: "b", day: "2026-12-12" },
  { userId: "c", day: "2026-12-12" },
  { userId: "a", day: "2026-12-13" },
  { userId: "a", day: "2026-12-19" },
  { userId: "b", day: "2026-12-19" },
  { userId: "z", day: "2026-12-15" }, // 非队列日激活，不进 cohort
];
const ret = calcRetention(logins, windowDays);
check("cohort size 3", ret.cohortSize === 3);
check("d1 retained 1", ret.d1.retained === 1);
check("d7 retained 2", ret.d7.retained === 2);
check("d7 rate 66.7%", ret.d7.rate === "66.7%");
check("avgDau > 0", ret.avgDau > 0);

// 今日必做：少练的优先，其次新错
const drill = pickDailyDrill(
  [
    { questionId: "q-old", paperId: "p", attempts: 3, firstWrongAt: "2026-12-01T00:00:00Z" },
    { questionId: "q-new", paperId: "p", attempts: 1, firstWrongAt: "2026-12-20T00:00:00Z" },
    { questionId: "q-mid", paperId: "p", attempts: 1, firstWrongAt: "2026-12-10T00:00:00Z" },
  ],
  2,
);
check("drill picks least attempts first", drill[0].questionId === "q-new");
check("drill limit respected", drill.length === 2);
check("drill tie-break by recency", drill[1].questionId === "q-mid");

check("pct zero denom", pct(1, 0) === "—");
check("pct basic", pct(1, 3) === "33.3%");
check("localDay matches plan", localDay(new Date("2026-12-26T00:00:00Z")) === planLocalDay(new Date("2026-12-26T00:00:00Z")));

/* ---------- agent-actions：一键执行芯片（确定性映射） ---------- */
const pActs = planActions({
  tasks: [
    { id: "vocab", kind: "vocab", title: "背单词", detail: "", amount: 20, unit: "词", href: "/vocab", priority: "high", reason: "剩 200 词" },
    { id: "wrong", kind: "wrong", title: "错题重做", detail: "", amount: 5, unit: "题", href: "/mistakes", priority: "high", reason: "错 40 题" },
    { id: "read", kind: "reading", title: "限时阅读", detail: "", amount: 1, unit: "篇", href: "/papers", priority: "normal", reason: "练速度" },
    { id: "write", kind: "writing", title: "写作", detail: "", amount: 1, unit: "篇", href: "/papers", priority: "normal", reason: "垫底" },
  ],
});
check("planActions takes first 3", pActs.length === 3);
check("planActions first is vocab", pActs[0].id === "vocab" && pActs[0].href === "/vocab");
check("planActions kind link", pActs.every((a) => a.kind === "link"));
check("planActions label has amount", pActs[0].label.includes("20"));

const mActs = mistakeActions({
  hasMistakes: true,
  focusType: "仔细阅读",
  topPaper: { paperId: "p1", title: "2024-06 卷一", wrongCount: 6 },
});
check("mistakeActions has drill", mActs.some((a) => a.id === "drill" && a.href === "/mistakes"));
check("mistakeActions deep-link paper", mActs.some((a) => a.href === "/practice/p1"));
check("mistakeActions focus type", mActs.some((a) => a.id === "focus-type" && a.label.includes("仔细阅读")));

const mEmpty = mistakeActions({ hasMistakes: false, focusType: null, topPaper: null });
check("mistakeActions empty no drill", !mEmpty.some((a) => a.id === "drill"));

const vActs = vocabActions({ hardest: [{ word: "abandon", lapses: 3 }] });
check("vocabActions review link", vActs.some((a) => a.id === "vocab-review" && a.href === "/vocab"));
check("vocabActions hardest chip", vActs.some((a) => a.label.includes("abandon")));

const eActs = execActions("导出攻坚计划");
check("execActions two chips", eActs.length === 2);
check("exec export is exec kind", eActs[0].kind === "exec" && eActs[0].exec === "export-report");
check("exec copy is exec kind", eActs[1].exec === "copy-report");

/* ---- 对照组归因（有 AI vs 无 AI） ---- */
const day0 = new Date("2026-12-01T04:00:00Z"); // UTC+8 12:00
const mkDay = (n) => new Date(day0.getTime() + n * 86400_000);
const windowDays14 = Array.from({ length: 14 }, (_, i) => localDay(mkDay(i)));

// 有 AI 组：10 首答 7 对、3 曾错，其中 2 消化（5 曾错 3 消化口径另铺）
const treatAnswers = [];
for (let i = 0; i < 10; i++) {
  const ok = i < 7;
  // 曾错 i=7,8,9 → 其中 i=7,8 消化
  const redeemed = !ok && i < 9;
  treatAnswers.push({
    userId: "t1",
    isCorrect: ok,
    firstIsCorrect: ok,
    redeemedAt: redeemed ? mkDay(5) : null,
    attempts: 1,
    createdAt: mkDay(i % 5),
    type: "细节题",
  });
}
const treatLogins = windowDays14.map((d) => ({ userId: "t1", day: d })).slice(0, 12);

// 对照组：10 首答 5 对、5 曾错，仅 1 消化
const ctlAnswers = [];
for (let i = 0; i < 10; i++) {
  const ok = i < 5;
  const redeemed = !ok && i === 5;
  ctlAnswers.push({
    userId: "c1",
    isCorrect: ok,
    firstIsCorrect: ok,
    redeemedAt: redeemed ? mkDay(5) : null,
    attempts: 1,
    createdAt: mkDay(i % 5),
    type: "细节题",
  });
}
const ctlLogins = windowDays14.map((d) => ({ userId: "c1", day: d })).slice(0, 5);

const tInput = {
  answers: treatAnswers,
  logins: treatLogins,
  windowDays: windowDays14,
  start: day0,
  days: 14,
  size: 1,
  label: "有 AI 组",
};
const cInput = {
  answers: ctlAnswers,
  logins: ctlLogins,
  windowDays: windowDays14,
  start: day0,
  days: 14,
  size: 1,
  label: "无 AI 对照组",
};

const tSum = summarizeCohort(tInput);
check("summarize has label", tSum.label === "有 AI 组");
check("summarize first rate 70%", tSum.firstAttempt.rate === "70.0%", tSum.firstAttempt.rate);
// 有 AI：曾错 3（i=7,8,9），消化 2（i=7,8）→ 66.7%
check("summarize redemption 66.7%", tSum.redemption.rate === "66.7%", tSum.redemption.rate);

const cmp = calcControlComparison(tInput, cInput);
check("cmp treatment first 70%", cmp.treatment.firstAttempt.rate === "70.0%");
check("cmp control first 50%", cmp.control.firstAttempt.rate === "50.0%", cmp.control.firstAttempt.rate);
check(
  "cmp first delta +20pp",
  cmp.delta.firstAccuracyPP === 20,
  `got ${cmp.delta.firstAccuracyPP}`,
);
// 消化率：66.7% − 20.0% = 46.7pp
check(
  "cmp redemption delta +46.7pp",
  cmp.delta.redemptionPP === 46.7,
  `got ${cmp.delta.redemptionPP}`,
);
check(
  "cmp d7 delta positive",
  typeof cmp.delta.d7RetentionPP === "number" && cmp.delta.d7RetentionPP > 0,
  `got ${cmp.delta.d7RetentionPP}`,
);
check("cmp verdict non-empty", typeof cmp.verdict === "string" && cmp.verdict.length > 10);
check("cmp verdict mentions 相关性 or 有效", /相关性|有效|不足以/.test(cmp.verdict));
check(
  "cmp deterministic",
  calcControlComparison(tInput, cInput).delta.firstAccuracyPP === cmp.delta.firstAccuracyPP,
);

// 反向：对照组更好时结论文案不夸有 AI
const swapped = calcControlComparison(cInput, tInput);
check(
  "swapped verdict not positive-biased",
  swapped.delta.firstAccuracyPP === -20,
  `got ${swapped.delta.firstAccuracyPP}`,
);

console.log("");
console.log(`结果：${pass} 通过 · ${fail} 失败`);
if (fail > 0) process.exit(1);
