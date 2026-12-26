/**
 * Agent 一键执行动作条纯函数单测（npm run test:agent-actions）。
 * 确定性断言：芯片只落在真实路由上，数量与次序稳定。
 */
import {
  planActions,
  mistakeActions,
  vocabActions,
  execActions,
  normalizeAgentActions,
  isAllowedActionRoute,
} from "../src/lib/agent-actions.ts";
import { extractPlannedActions, EMIT_ACTIONS_TOOL, plannerTools } from "../src/lib/agent-planner.ts";

let failed = 0;
function check(name, cond, detail) {
  if (cond) {
    console.log(`PASS  ${name}`);
  } else {
    failed += 1;
    console.error(`FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

/** 只接受应用里真实存在的路由（防模型/代码造死链） */
const REAL_ROUTES = new Set([
  "/mistakes",
  "/papers",
  "/vocab",
  "/practice",
  "/insights",
  "/profile",
  "/vocab/stats",
]);

function hrefIsSafe(href) {
  if (typeof href !== "string" || !href.startsWith("/")) return false;
  const base = href.split("?")[0];
  if (REAL_ROUTES.has(base)) return true;
  // /practice/<paperId>
  return /^\/practice\/[A-Za-z0-9_-]+$/.test(base);
}

/* ---- planActions ---- */
const plan = {
  tasks: [
    { id: "t1", title: "精读一篇仔细阅读", amount: 1, unit: "篇", href: "/papers", reason: "正确率最低" },
    { id: "t2", title: "复习到期词", amount: 20, unit: "个", href: "/vocab", reason: "到期 20" },
    { id: "t3", title: "重做错题", amount: 5, unit: "道", href: "/mistakes", reason: "新错优先" },
    { id: "t4", title: "多余任务", amount: 1, unit: "个", href: "/papers", reason: "不该出现" },
  ],
};
const pActs = planActions(plan);
check("plan caps at 3", pActs.length === 3, `got ${pActs.length}`);
check("plan keeps order", pActs[0].id === "t1" && pActs[1].id === "t2" && pActs[2].id === "t3");
check("plan kind link", pActs.every((a) => a.kind === "link" && a.href));
check("plan hrefs real", pActs.every((a) => hrefIsSafe(a.href)), JSON.stringify(pActs.map((a) => a.href)));
check("plan label has amount", pActs[0].label.includes("×1"), pActs[0].label);
check("plan hint from reason", pActs[0].hint === "正确率最低");

const emptyPlan = planActions({ tasks: [] });
check("plan empty stays empty", emptyPlan.length === 0);

/* ---- mistakeActions ---- */
const mEmpty = mistakeActions({ hasMistakes: false });
check("mistake empty no chips", mEmpty.length === 0);

const mFull = mistakeActions({
  hasMistakes: true,
  focusType: "推断题",
  topPaper: { paperId: "p-42", title: "2024年6月卷一", wrongCount: 7 },
});
check("mistake has 3 chips", mFull.length === 3, `got ${mFull.length}`);
check("mistake drill first", mFull[0].id === "drill" && mFull[0].href === "/mistakes");
check("mistake redo paper", mFull[1].href === "/practice/p-42" && hrefIsSafe(mFull[1].href));
check("mistake redo label", mFull[1].label.includes("2024年6月卷一") && mFull[1].hint.includes("7"));
check("mistake focus type", mFull[2].label.includes("推断题") && mFull[2].href === "/papers");

const mOnlyDrill = mistakeActions({ hasMistakes: true });
check("mistake only drill", mOnlyDrill.length === 1 && mOnlyDrill[0].id === "drill");

const mNoMistakeButPaper = mistakeActions({
  hasMistakes: false,
  topPaper: { paperId: "p-1", title: "卷", wrongCount: 1 },
});
check("mistake paper without drill", mNoMistakeButPaper.length === 1 && mNoMistakeButPaper[0].id === "redo-paper");

/* ---- vocabActions ---- */
const vBase = vocabActions({});
check("vocab always has review", vBase.length === 1 && vBase[0].href === "/vocab");
check("vocab review kind link", vBase[0].kind === "link");

const vHardest = vocabActions({ hardest: [{ word: "abandon", lapses: 4 }] });
check("vocab hardest chip", vHardest.length === 2 && vHardest[1].label.includes("abandon"));
check("vocab hardest hint", vHardest[1].hint.includes("4"));
check("vocab hardest href", hrefIsSafe(vHardest[1].href));

const vNoHardest = vocabActions({ hardest: [] });
check("vocab empty hardest", vNoHardest.length === 1);

/* ---- execActions ---- */
const e = execActions("导出诊断报告");
check("exec two chips", e.length === 2);
check("exec export kind", e[0].kind === "exec" && e[0].exec === "export-report");
check("exec export label", e[0].label === "导出诊断报告");
check("exec copy kind", e[1].kind === "exec" && e[1].exec === "copy-report");
check("exec no href (local only)", e.every((a) => !a.href));

/* ---- 全局：id 不重复、label 非空 ---- */
const all = [...pActs, ...mFull, ...vHardest, ...e];
const ids = new Set(all.map((a) => a.id));
// mFull/vHardest/e 内部 id 唯一；跨 scope 允许同名（不同面板）
check("ids unique within batch", ids.size >= 3);
check("labels non-empty", all.every((a) => typeof a.label === "string" && a.label.trim().length > 0));
check("link always has href", all.filter((a) => a.kind === "link").every((a) => a.href));
check("exec always has exec", all.filter((a) => a.kind === "exec").every((a) => a.exec));

/* ---- 白名单路由：isAllowedActionRoute ---- */
check("allow /mistakes", isAllowedActionRoute("/mistakes"));
check("allow /practice/cet4-2026-06-s1", isAllowedActionRoute("/practice/cet4-2026-06-s1"));
check("allow /arcade/vocab", isAllowedActionRoute("/arcade/vocab"));
check("allow root", isAllowedActionRoute("/"));
check("deny javascript: url", !isAllowedActionRoute("javascript:alert(1)"));
check("deny external", !isAllowedActionRoute("https://evil.example.com"));
check("deny admin", !isAllowedActionRoute("/admin/ai-logs"));
check("deny traversal", !isAllowedActionRoute("/practice/../../admin"));
check("deny api", !isAllowedActionRoute("/api/me/quota"));

/* ---- normalizeAgentActions：净化模型输出 ---- */
const norm = normalizeAgentActions([
  { label: "去做今日必做", href: "/mistakes", hint: "少练优先" },
  { label: "恶意链接", href: "https://evil.example.com" },
  { label: "注入", href: "javascript:alert(1)" },
  { label: "复制全文", exec: "copy-report" },
  { label: "假执行器", exec: "rm -rf" },
  { label: "重做卷", href: "/practice/cet4-2026-06-s1" },
  { label: "重复错题", href: "/mistakes" },
  { label: "第五条", href: "/vocab" },
  { label: "第六条", href: "/papers" },
]);
check("norm keeps 4 max", norm.length === 4, `got ${norm.length}`);
check("norm drops external", !norm.some((a) => a.href?.includes("evil")));
check("norm drops js url", !norm.some((a) => a.href?.startsWith("javascript:")));
check("norm keeps exec copy", norm.some((a) => a.exec === "copy-report"));
check("norm drops fake exec", !norm.some((a) => a.exec === "rm -rf"));
check("norm dedupes /mistakes", norm.filter((a) => a.href === "/mistakes").length === 1);
check(
  "norm order preserved",
  norm[0].href === "/mistakes" && norm.some((a) => a.href === "/practice/cet4-2026-06-s1"),
);
check("norm empty on junk", normalizeAgentActions("nope").length === 0);
check("norm empty on null", normalizeAgentActions(null).length === 0);
check(
  "norm truncates label",
  normalizeAgentActions([{ label: "一".repeat(40), href: "/vocab" }])[0].label.length <= 24,
);

/* ---- extractPlannedActions：从工具循环事件抽动作 ---- */
const events = [
  { type: "tool_call", callId: "1", name: "get_mistake_stats", args: { days: 7 } },
  {
    type: "tool_call",
    callId: "2",
    name: EMIT_ACTIONS_TOOL,
    args: {
      actions: [
        { label: "重做错卷", href: "/practice/cet4-2026-06-s1", hint: "出错 3 道" },
        { label: "坏链", href: "/nonexistent" },
      ],
    },
  },
  { type: "delta", text: "诊断正文" },
];
const planned = extractPlannedActions(events);
check("extract planned 1", planned.length === 1, `got ${planned.length}`);
check("extract keeps real route", planned[0].href === "/practice/cet4-2026-06-s1");
check("extract drops bad route", !planned.some((a) => a.href === "/nonexistent"));
check("extract ignores delta", extractPlannedActions([{ type: "delta", text: "x" }]).length === 0);

/* ---- plannerTools：数据工具子集 + emit_actions ---- */
const pt = plannerTools();
check("planner has emit_actions", pt.some((t) => t.name === EMIT_ACTIONS_TOOL));
check("planner has mistake stats", pt.some((t) => t.name === "get_mistake_stats"));
check("planner excludes web_search", !pt.some((t) => t.name === "web_search"));
check("planner excludes search_knowledge", !pt.some((t) => t.name === "search_knowledge"));

console.log(
  failed === 0 ? "agent-actions: all pass" : `agent-actions: ${failed} failed`,
);
process.exit(failed === 0 ? 0 : 1);
