/**
 * Agent「一键执行」动作条。
 *
 * 两层出动作：
 *   1. 动态规划（agent-planner）：模型在工具循环里自己查数据、自己选动作；
 *   2. 确定性兜底（本文件 planActions/mistakeActions/…）：模型不可用时用已算好的
 *      计划与统计直接生成，AI 只写诊断正文。
 *
 * 不管哪层出的动作，进前端前都要过 normalizeAgentActions 白名单：
 * 模型偶尔编造不存在的链接 / 按钮文案，点下去就是死链，所以 href 必须命中
 * 真实路由、exec 必须命中真实执行器，命中不了的整条丢弃。
 *
 * kind=link  → 前端 <a> 直达
 * kind=exec  → 前端本地执行（导出报告文本 / 复制到剪贴板），不发第二次请求
 */

import type { StudyPlan } from "./study-plan";

export type AgentExecKind = "export-report" | "copy-report";

export type AgentAction = {
  id: string;
  label: string;
  kind: "link" | "exec";
  /** kind=link 的直达路由 */
  href?: string;
  /** kind=exec 的本地执行器 */
  exec?: AgentExecKind;
  /** 灰色小字说明（数据依据） */
  hint?: string;
};

/**
 * 允许动作芯片直达的路由白名单（正则全匹配路径，不含查询串）。
 * 列表来自 src/app 真实目录；新增页面记得同步这里，否则模型给的链接会被丢弃。
 */
export const AGENT_ACTION_ROUTE_PATTERNS: RegExp[] = [
  /^\/$/,
  /^\/papers$/,
  /^\/practice$/,
  /^\/practice\/[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/,
  /^\/mistakes$/,
  /^\/vocab$/,
  /^\/arcade$/,
  /^\/arcade\/[a-z][a-z0-9-]{0,31}$/,
  /^\/create$/,
  /^\/solve$/,
  /^\/study$/,
  /^\/favorites$/,
  /^\/leaderboard$/,
  /^\/insights$/,
  /^\/profile$/,
  /^\/plans$/,
  /^\/cet4$/,
  /^\/cet6$/,
];

const EXEC_KINDS = new Set<string>(["export-report", "copy-report"]);

export function isAllowedActionRoute(href: string): boolean {
  const path = href.split("?")[0].split("#")[0];
  return AGENT_ACTION_ROUTE_PATTERNS.some((re) => re.test(path));
}

/**
 * 模型/外部给的动作条净化：白名单路由、白名单执行器、去重、限长。
 * 纯函数，同输入同输出 —— 单测直接打它。
 */
export function normalizeAgentActions(raw: unknown, limit = 4): AgentAction[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: AgentAction[] = [];
  for (const item of raw) {
    if (out.length >= limit) break;
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const label = typeof o.label === "string" ? o.label.trim().slice(0, 24) : "";
    if (!label) continue;
    const hint = typeof o.hint === "string" ? o.hint.trim().slice(0, 60) : undefined;
    const rawHref = typeof o.href === "string" ? o.href.trim() : "";
    const rawExec = typeof o.exec === "string" ? o.exec.trim() : "";

    if (rawExec && EXEC_KINDS.has(rawExec)) {
      const id = `exec:${rawExec}`;
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({ id, label, kind: "exec", exec: rawExec as AgentExecKind, ...(hint ? { hint } : {}) });
      continue;
    }
    if (rawHref && isAllowedActionRoute(rawHref)) {
      const path = rawHref.split("?")[0];
      const id = `link:${path}`;
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({ id, label, kind: "link", href: rawHref, ...(hint ? { hint } : {}) });
    }
  }
  return out;
}

/** 计划任务 → 动作芯片（最多 3 条，保持「今天先做什么」的次序） */
export function planActions(plan: Pick<StudyPlan, "tasks">): AgentAction[] {
  return plan.tasks.slice(0, 3).map((t) => ({
    id: t.id,
    label: `${t.title}${t.amount ? ` ×${t.amount}${t.unit}` : ""}`,
    kind: "link" as const,
    href: t.href,
    hint: t.reason,
  }));
}

/** 错题诊断动作：今日必做 → 重做出错最集中的那篇 → 导出/复制 */
export function mistakeActions(input: {
  hasMistakes: boolean;
  focusType?: string | null;
  topPaper?: { paperId: string; title: string; wrongCount: number } | null;
}): AgentAction[] {
  const list: AgentAction[] = [];
  if (input.hasMistakes) {
    list.push({
      id: "drill",
      label: "去做今日必做错题",
      kind: "link",
      href: "/mistakes",
      hint: "错题本顶部按「少练优先、新错优先」抽题",
    });
  }
  if (input.topPaper) {
    list.push({
      id: "redo-paper",
      label: `重做《${input.topPaper.title}》`,
      kind: "link",
      href: `/practice/${input.topPaper.paperId}`,
      hint: `这篇出错 ${input.topPaper.wrongCount} 道，最集中`,
    });
  }
  if (input.focusType) {
    list.push({
      id: "focus-type",
      label: `专练「${input.focusType}」`,
      kind: "link",
      href: "/papers",
      hint: "先挑含该题型的套卷，限时刷 5 道",
    });
  }
  return list;
}

/** 词库复习动作：到期队列 → 易忘词 */
export function vocabActions(input: {
  hardest?: { word: string; lapses: number }[] | null;
}): AgentAction[] {
  const list: AgentAction[] = [
    {
      id: "vocab-review",
      label: "开始今日到期词复习",
      kind: "link",
      href: "/vocab",
      hint: "按到期与考纲优先级排队",
    },
  ];
  const h = input.hardest?.[0];
  if (h) {
    list.push({
      id: "vocab-hardest",
      label: `先攻易忘词 ${h.word}`,
      kind: "link",
      href: "/vocab",
      hint: `已遗忘 ${h.lapses} 次`,
    });
  }
  return list;
}

/** 收尾两条本地执行器（导出 / 复制），每个 scope 都有 */
export function execActions(exportLabel: string): AgentAction[] {
  return [
    { id: "export-report", label: exportLabel, kind: "exec", exec: "export-report", hint: "下载本次全文（.txt）" },
    { id: "copy-report", label: "复制诊断全文", kind: "exec", exec: "copy-report" },
  ];
}
