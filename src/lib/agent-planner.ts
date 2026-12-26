/**
 * Agent 动态动作规划器 —— 模型自己查数据、自己挑动作，而不是服务端静态映射。
 *
 * 和「预编排五步工作流」的关系：
 *   诊断正文仍由 /api/insights/agent 的五步流程生成（稳定、可控、可流式）；
 *   收尾的「一键执行」芯片改由本规划器产出 —— 在一个短工具循环里，模型先
 *   自选数据工具（错题/词库/薄弱题型/学习计划…）看数据，再调 emit_actions
 *   声明它建议的动作。这就是「模型动态选工具 + 多步规划」。
 *
 * 三层兜底保证 100% 可点：
 *   1. emit_actions 只接受白名单路由/执行器（normalizeAgentActions）；
 *   2. 工具循环失败 / 上游不支持 tools / 模型没调 emit_actions → 回落静态映射；
 *   3. 静态映射本身也过同一道白名单。
 *
 * 规划循环不流式给前端（动作条是收尾一次性渲染），但工具调用会记 AiCallLog，
 * surface 固定 "agent-planner"，方便管理端把规划开销和答疑开销分开看。
 */

import { aiConfig, type ChatMessage } from "@/lib/ai";
import {
  AGENT_TOOLS,
  type AgentTool,
} from "@/lib/ai-tools";
import {
  normalizeAgentActions,
  type AgentAction,
} from "@/lib/agent-actions";
import {
  runToolLoop,
  ToolCallingUnsupportedError,
  type ToolLoopEvent,
} from "@/lib/ai-tool-loop";

/** emit_actions 工具名（规划器自有，不进全局注册表 / MCP） */
export const EMIT_ACTIONS_TOOL = "emit_actions";

/**
 * 规划器可调的数据工具：全部只读，覆盖「今天该做什么」的决策输入。
 * 刻意不放 web_search / github_search —— 规划动作要落在站内真实页面上。
 */
export const PLANNER_DATA_TOOL_NAMES = [
  "get_study_overview",
  "get_weak_types",
  "get_mistake_stats",
  "get_due_vocab",
  "build_study_plan",
] as const;

export function plannerTools(): AgentTool[] {
  const dataTools = AGENT_TOOLS.filter((t) =>
    (PLANNER_DATA_TOOL_NAMES as readonly string[]).includes(t.name),
  );
  return [...dataTools, emitActionsTool];
}

/**
 * emit_actions：模型的最终动作产出。run 里立刻过白名单，模型给死链也进不了结果。
 */
export const emitActionsTool: AgentTool = {
  name: EMIT_ACTIONS_TOOL,
  description:
    "给出「一键执行」动作条（最多 4 条）。这是本轮最终产出：根据你查到的数据，挑最该做的事，每条指向一个站内真实页面。href 只能是白名单路由（/mistakes /papers /vocab /practice/<卷号> /arcade /create /solve /study /favorites /leaderboard /insights /profile /plans 等）；本地导出/复制用 exec（export-report | copy-report）。不要给外部链接。",
  parameters: {
    type: "object",
    properties: {
      actions: {
        type: "array",
        description: "1–4 条动作，按优先级排序，第一条是「现在最该做的」",
        items: {
          type: "object",
          properties: {
            label: { type: "string", description: "按钮文案，2–12 字，动词开头" },
            href: { type: "string", description: "站内直达路由，如 /mistakes 或 /practice/cet4-2026-06-s1" },
            exec: {
              type: "string",
              enum: ["export-report", "copy-report"],
              description: "本地执行器；与 href 二选一",
            },
            hint: { type: "string", description: "灰色小字数据依据，30 字内" },
          },
          required: ["label"],
          additionalProperties: false,
        },
      },
    },
    required: ["actions"],
    additionalProperties: false,
  },
  run: async (_userId, args) => {
    const normalized = normalizeAgentActions(args.actions);
    return {
      summary: normalized.length
        ? `已选定 ${normalized.length} 个动作：${normalized.map((a) => a.label).join("、")}`
        : "动作全部被白名单拦下（路由不在允许列表）",
      data: { actions: normalized },
    };
  },
};

/**
 * 从工具循环事件里抽出 emit_actions 声明的动作（已过白名单）。
 * 纯函数，可单测。
 */
export function extractPlannedActions(events: ToolLoopEvent[]): AgentAction[] {
  const out: AgentAction[] = [];
  const seen = new Set<string>();
  for (const e of events) {
    if (e.type !== "tool_call" || e.name !== EMIT_ACTIONS_TOOL) continue;
    const raw = (e.args as { actions?: unknown } | undefined)?.actions;
    for (const a of normalizeAgentActions(raw)) {
      if (seen.has(a.id)) continue;
      seen.add(a.id);
      out.push(a);
    }
  }
  return out.slice(0, 4);
}

export type PlanAgentActionsInput = {
  userId: string;
  /** 视角（insights/mistakes/vocab），只影响提示词措辞 */
  scope: "insights" | "mistakes" | "vocab";
  /** 诊断正文摘要，给模型当「已经知道什么」的上下文（截断） */
  diagnosisSummary?: string;
  /** 静态兜底动作（模型不可用时原样返回） */
  fallbackActions: AgentAction[];
  /** 调试/测试可注入配置；缺省走 aiConfig() */
  configOverride?: ReturnType<typeof aiConfig>;
  /** 调试/测试可注入事件收集 */
  onEvent?: (e: ToolLoopEvent) => void;
};

export type PlanAgentActionsResult = {
  actions: AgentAction[];
  /** dynamic = 模型选定；fallback = 静态映射兜底 */
  mode: "dynamic" | "fallback";
  reason?: string;
  toolCalls: number;
};

const SCOPE_HINT: Record<PlanAgentActionsInput["scope"], string> = {
  insights: "综合诊断视角：优先把用户带到能立刻动手补弱项的页面。",
  mistakes: "错题攻坚视角：优先重做错得最集中的卷子与今日必做。",
  vocab: "词库复习视角：优先到期词与易忘词入口。",
};

function buildPlannerMessages(input: PlanAgentActionsInput): ChatMessage[] {
  const summary = (input.diagnosisSummary ?? "").replace(/\s+/g, " ").trim().slice(0, 600);
  return [
    {
      role: "system",
      content: [
        "你是学习规划助手。目标：根据用户当前数据，给出 1–4 条「一键执行」动作。",
        "流程：先调用 1–3 个数据工具看真实数据（你自己决定查什么），然后必须调用 emit_actions 给出最终动作条。",
        "动作要求：指向站内真实页面；按「现在最该做的」排序；label 用中文动词短语；hint 写数据依据。",
        SCOPE_HINT[input.scope],
      ].join("\n"),
    },
    {
      role: "user",
      content: summary
        ? `用户近况诊断摘要：\n${summary}\n\n请查数据并给出一键执行动作。`
        : "请查数据并给出一键执行动作。",
    },
  ];
}

/**
 * 跑一轮动态规划；任何一步失败都回落 fallbackActions（同一道白名单过一遍）。
 * 永不抛错 —— 规划失败不能拖垮诊断主流程。
 */
export async function planAgentActions(
  input: PlanAgentActionsInput,
): Promise<PlanAgentActionsResult> {
  const fallback = normalizeAgentActions(input.fallbackActions);
  const config = input.configOverride ?? aiConfig();
  if (!config.enabled) {
    return { actions: fallback, mode: "fallback", reason: "model-disabled", toolCalls: 0 };
  }

  const events: ToolLoopEvent[] = [];
  const collect = (e: ToolLoopEvent) => {
    events.push(e);
    input.onEvent?.(e);
  };

  try {
    await runToolLoop({
      messages: buildPlannerMessages(input),
      config,
      userId: input.userId,
      onEvent: collect,
      maxToolRounds: 4,
      maxTokens: 400,
      tools: plannerTools(),
      surface: "agent-planner",
    });
  } catch (err) {
    const reason =
      err instanceof ToolCallingUnsupportedError
        ? "tool-calling-unsupported"
        : err instanceof Error
          ? `planner-error:${err.name}`
          : "planner-error";
    return { actions: fallback, mode: "fallback", reason, toolCalls: countToolCalls(events) };
  }

  const planned = extractPlannedActions(events);
  if (planned.length === 0) {
    return {
      actions: fallback,
      mode: "fallback",
      reason: "no-actions-emitted",
      toolCalls: countToolCalls(events),
    };
  }
  return { actions: planned, mode: "dynamic", toolCalls: countToolCalls(events) };
}

function countToolCalls(events: ToolLoopEvent[]): number {
  return events.filter((e) => e.type === "tool_call").length;
}
