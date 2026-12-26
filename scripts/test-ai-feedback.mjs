/**
 * AI 反馈入参净化纯函数单测（npm run test:ai-feedback）。
 */
import { normalizeAiFeedback, FEEDBACK_RATINGS, FEEDBACK_REASONS } from "../src/lib/ai-audit.ts";

let failed = 0;
function check(name, cond, detail) {
  if (cond) {
    console.log(`PASS  ${name}`);
  } else {
    failed += 1;
    console.error(`FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

/* ---- 枚举自洽 ---- */
check("ratings enum", FEEDBACK_RATINGS.includes("helpful") && FEEDBACK_RATINGS.includes("problem"));
check("reasons enum", FEEDBACK_REASONS.includes("wrong") && FEEDBACK_REASONS.includes("unsafe"));

/* ---- 正常输入 ---- */
const ok1 = normalizeAiFeedback({ surface: "agent", rating: "helpful" });
check("helpful ok", ok1?.rating === "helpful" && ok1?.reason === null);
check("helpful no reason forced", ok1?.reason === null);

const ok2 = normalizeAiFeedback({ surface: "agent", rating: "problem", reason: "wrong" });
check("problem keeps reason", ok2?.rating === "problem" && ok2?.reason === "wrong");

/* ---- 举报不给类型 → 归 other ---- */
const ok3 = normalizeAiFeedback({ surface: "chat", rating: "problem" });
check("problem default reason other", ok3?.reason === "other", `got ${ok3?.reason}`);

/* ---- 未知 surface → other ---- */
const ok4 = normalizeAiFeedback({ surface: "hacker", rating: "helpful" });
check("unknown surface → other", ok4?.surface === "other");

/* ---- 非法 rating → null（拒收） ---- */
check("bad rating rejected", normalizeAiFeedback({ rating: "spam" }) === null);
check("missing rating rejected", normalizeAiFeedback({ surface: "agent" }) === null);
check("null rejected", normalizeAiFeedback(null) === null);
check("array rejected", normalizeAiFeedback([{ rating: "helpful" }]) === null);
check("string rejected", normalizeAiFeedback("helpful") === null);

/* ---- 非法 reason 被丢弃（不拒收整条） ---- */
const ok5 = normalizeAiFeedback({ rating: "problem", reason: "drop-tables" });
check("bad reason dropped", ok5?.reason === "other", `got ${ok5?.reason}`);

/* ---- 长度截断 ---- */
const long = normalizeAiFeedback({
  rating: "problem",
  reason: "other",
  comment: "一".repeat(500),
  callId: "x".repeat(200),
});
check("comment ≤200", (long?.comment ?? "").length <= 200, `got ${long?.comment?.length}`);
check("callId ≤64", (long?.callId ?? "").length <= 64, `got ${long?.callId?.length}`);

/* ---- 空白 comment / callId 归 null ---- */
const ok6 = normalizeAiFeedback({ rating: "helpful", comment: "   ", callId: "  " });
check("blank comment → null", ok6?.comment === null);
check("blank callId → null", ok6?.callId === null);

/* ---- 确定性 ---- */
check(
  "deterministic",
  JSON.stringify(normalizeAiFeedback({ rating: "problem", reason: "unsafe" })) ===
    JSON.stringify(normalizeAiFeedback({ rating: "problem", reason: "unsafe" })),
);

console.log(failed === 0 ? "ai-feedback: all pass" : `ai-feedback: ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
