/**
 * Agent「一键执行」动作条 —— 确定性构造，不解析 LLM 正文。
 *
 * 为什么不让模型吐 JSON：动作必须 100% 落在真实路由与真实数据上，
 * 模型偶尔编造不存在的链接 / 按钮文案，点下去就是死链。这里由服务端
 * 用已算好的计划与统计直接生成芯片，AI 只写诊断正文。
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
