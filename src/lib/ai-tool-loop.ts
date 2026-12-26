import type { AiConfig, ChatMessage, ProviderUsage } from "@/lib/ai";
import {
  AGENT_TOOLS,
  executeTool,
  extractToolSources,
  openAiToolDefs,
  type AgentTool,
} from "@/lib/ai-tools";
import { logAiCall } from "@/lib/ai-audit";
import {
  createSafeEmitter,
  reviewOutput,
  sanitizeToolPayload,
  sanitizeUserInput,
  type SafetyFlag,
} from "@/lib/ai-safety";
import type { ExternalSource } from "@/lib/web-search";

/**
 * 真实的 Function Calling 循环（OpenAI 兼容 tools 协议，流式）。
 *
 * 和 /api/insights/agent 的「预编排五步工作流」不同：这里把「查什么数据」
 * 交给模型自己决定 —— 完整把工具定义发给模型，累计流式 tool_calls 增量，
 * 执行本地工具后把结果作为 role:"tool" 消息回灌，循环到模型不再调工具为止
 * （最多 maxToolRounds 轮工具调用，最后一轮强制不带工具出最终回答）。
 *
 * 上游不支持 tools（400/404/422）时抛 ToolCallingUnsupportedError，
 * 由调用方决定降级到普通流式或本地规则回答。失败信息不含密钥。
 */

export type ToolLoopEvent =
  | { type: "tool_call"; callId: string; name: string; args: Record<string, unknown> }
  | {
      type: "tool_result";
      callId: string;
      name: string;
      ok: boolean;
      ms: number;
      summary: string;
      /** web_search / github_search 返回的可点击来源（W# / G#） */
      sources?: Pick<ExternalSource, "ref" | "source" | "title" | "url" | "snippet">[];
    }
  | { type: "delta"; text: string };

export type ToolLoopResult = {
  text: string;
  toolCalls: number;
  rounds: number;
  model: string;
};

export type ToolLoopOptions = {
  messages: ChatMessage[];
  config: AiConfig;
  userId: string;
  onEvent: (e: ToolLoopEvent) => void;
  maxToolRounds?: number;
  maxTokens?: number;
  /** 本次循环暴露给模型的工具表（缺省 AGENT_TOOLS）；规划器可传子集+自有工具 */
  tools?: AgentTool[];
  /** 记审计时的 surface 名（缺省 assistant） */
  surface?: string;
};

/** 上游不支持 tools 参数（换普通流式还能用） */
export class ToolCallingUnsupportedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ToolCallingUnsupportedError";
  }
}

type WireToolCall = {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
};

type WireMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: WireToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const CONNECT_TIMEOUT_MS = Number(process.env.AI_TOOL_CONNECT_TIMEOUT_MS ?? "30000");
const CHUNK_TIMEOUT_MS = Number(process.env.AI_TOOL_CHUNK_TIMEOUT_MS ?? "20000");

async function callModel(
  config: AiConfig,
  wire: WireMessage[],
  withTools: boolean,
  maxTokens: number,
  tools: AgentTool[] = AGENT_TOOLS,
): Promise<Response> {
  const payload: Record<string, unknown> = {
    model: config.model,
    messages: wire,
    stream: true,
    temperature: 0.3,
    max_tokens: maxTokens,
  };
  if (withTools) {
    payload.tools = openAiToolDefs(tools);
    payload.tool_choice = "auto";
  }
  if (config.provider === "zhipu") payload.thinking = { type: "disabled" };
  if (config.provider === "siliconflow" && /Qwen3/i.test(config.model)) {
    payload.enable_thinking = false;
  }
  if (config.provider === "gemini") payload.reasoning_effort = "low";

  let lastError = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CONNECT_TIMEOUT_MS);
    let res: Response;
    try {
      res = await fetch(`${config.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch (err) {
      clearTimeout(timer);
      lastError =
        err instanceof Error && err.name === "AbortError"
          ? "模型接口连接超时"
          : `模型接口连接失败：${err instanceof Error ? err.message : "未知错误"}`;
      if (attempt === 0) {
        await wait(700);
        continue;
      }
      throw new Error(lastError);
    }
    clearTimeout(timer);

    if (res.ok && res.body) return res;

    const detail = await res.text().catch(() => "");
    lastError = `模型接口返回 ${res.status}: ${detail.slice(0, 200)}`;
    // 400/404/422：大概率是模型/网关不认识 tools 参数，交给调用方降级
    if (res.status === 400 || res.status === 404 || res.status === 422) {
      throw new ToolCallingUnsupportedError(lastError);
    }
    if ((res.status === 429 || res.status >= 500) && attempt === 0) {
      await wait(800);
      continue;
    }
    throw new Error(lastError);
  }
  throw new Error(lastError || "模型调用失败");
}

type DeltaToolCall = {
  index?: number;
  id?: string;
  type?: string;
  function?: { name?: string; arguments?: string };
};

type RoundResult = { content: string; toolCalls: WireToolCall[]; usage: ProviderUsage | null };

type SsePayload = {
  error?: string | { message?: string };
  choices?: {
    delta?: {
      content?: string;
      tool_calls?: DeltaToolCall[];
    };
  }[];
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
};

async function readRound(res: Response, onDelta: (text: string) => void): Promise<RoundResult> {
  if (!res.body) throw new Error("模型未返回流");
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let content = "";
  const calls: WireToolCall[] = [];
  let usage: ProviderUsage | null = null;

  for (;;) {
    let chunk: ReadableStreamReadResult<Uint8Array>;
    const timer = setTimeout(() => {
      void reader.cancel("chunk-timeout").catch(() => {});
    }, CHUNK_TIMEOUT_MS);
    try {
      chunk = await reader.read();
    } finally {
      clearTimeout(timer);
    }
    if (chunk.done) break;
    buf += decoder.decode(chunk.value, { stream: true });

    let nl = buf.indexOf("\n");
    while (nl >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      nl = buf.indexOf("\n");
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;

      let json: SsePayload;
      try {
        json = JSON.parse(payload) as SsePayload;
      } catch {
        continue;
      }
      if (json.error) {
        const msg = typeof json.error === "string" ? json.error : json.error.message ?? "模型返回错误";
        throw new Error(msg);
      }
      if (json.usage && (json.usage.prompt_tokens || json.usage.completion_tokens || json.usage.total_tokens)) {
        usage = {
          promptTokens: json.usage.prompt_tokens ?? 0,
          completionTokens: json.usage.completion_tokens ?? 0,
          totalTokens:
            json.usage.total_tokens ??
            (json.usage.prompt_tokens ?? 0) + (json.usage.completion_tokens ?? 0),
        };
      }
      const delta = json.choices?.[0]?.delta;
      if (!delta) continue;
      if (typeof delta.content === "string" && delta.content) {
        content += delta.content;
        onDelta(delta.content);
      }
      if (Array.isArray(delta.tool_calls)) {
        for (const tc of delta.tool_calls) {
          const idx = typeof tc.index === "number" ? tc.index : calls.length;
          let cur = calls[idx];
          if (!cur) {
            cur = { id: "", type: "function", function: { name: "", arguments: "" } };
            calls[idx] = cur;
          }
          if (typeof tc.id === "string" && tc.id) cur.id = tc.id;
          if (tc.function) {
            if (typeof tc.function.name === "string" && tc.function.name && !cur.function.name) {
              cur.function.name = tc.function.name;
            }
            if (typeof tc.function.arguments === "string") {
              cur.function.arguments += tc.function.arguments;
            }
          }
        }
      }
    }
  }
  return { content, toolCalls: calls.filter((c) => c && c.function.name), usage };
}

export async function runToolLoop({
  messages,
  config,
  userId,
  onEvent,
  maxToolRounds = 3,
  maxTokens = 700,
  tools = AGENT_TOOLS,
  surface = "assistant",
}: ToolLoopOptions): Promise<ToolLoopResult> {
  if (!config.enabled) throw new Error("未配置模型");
  const started = Date.now();
  const safetyFlags: SafetyFlag[] = [];
  let inputChars = 0;
  let outputChars = 0;

  // 入站清洗：用户文本里的注入模式先中和，system 原样（由服务端拼装）
  const wire: WireMessage[] = messages.map((m) => {
    inputChars += m.content.length;
    if (m.role === "user") {
      const clean = sanitizeUserInput(m.content);
      safetyFlags.push(...clean.flags);
      return { role: m.role, content: clean.text };
    }
    return { role: m.role, content: m.content };
  });

  let toolCalls = 0;
  let answer = "";
  let rounds = 0;
  let failed: { code: string; msg: string } | null = null;
  // 上游 usage 累计（多轮工具调用时逐轮相加）；缺省走 estimateTokens
  let promptTokens = 0;
  let completionTokens = 0;
  let sawUsage = false;

  // 安全流式：holdback 审核后再下发，避免系统提示前缀先漏给前端
  const safe = createSafeEmitter((text) => onEvent({ type: "delta", text }), {
    onModerate: (flags) => safetyFlags.push(...flags),
  });

  try {
    for (let round = 0; round <= maxToolRounds; round++) {
      rounds = round + 1;
      const withTools = round < maxToolRounds;
      const res = await callModel(config, wire, withTools, maxTokens, tools);
      const { content, toolCalls: calls, usage } = await readRound(res, (text) => {
        answer += text;
        safe.push(text);
      });
      if (usage) {
        sawUsage = true;
        promptTokens += usage.promptTokens;
        completionTokens += usage.completionTokens;
      }

      if (calls.length === 0) break;
      if (!withTools) break;

      // 给每个调用补一个稳定 id（个别网关不回 id），tool 结果消息要靠它对上号
      const assistantCalls: WireToolCall[] = calls.map((c, i) => ({
        id: c.id || `call_${round}_${i}`,
        type: "function",
        function: { name: c.function.name, arguments: c.function.arguments || "{}" },
      }));
      wire.push({ role: "assistant", content: content || null, tool_calls: assistantCalls });

      for (const call of assistantCalls) {
        toolCalls++;
        const name = call.function.name;
        let args: Record<string, unknown> = {};
        try {
          const parsed = JSON.parse(call.function.arguments || "{}") as unknown;
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            args = parsed as Record<string, unknown>;
          }
        } catch {
          args = {};
        }
        onEvent({ type: "tool_call", callId: call.id, name, args });
        const result = await executeTool(name, userId, args, tools);
        const sources = extractToolSources(result.data);
        onEvent({
          type: "tool_result",
          callId: call.id,
          name,
          ok: result.ok,
          ms: result.ms,
          summary: result.summary,
          ...(sources.length > 0 ? { sources } : {}),
        });
        // 工具结果围栏后再回灌：防外部资料（联网/GitHub）携带指令
        const payload = sanitizeToolPayload(
          JSON.stringify({
            ok: result.ok,
            summary: result.summary,
            data: result.data,
          }),
          name,
        );
        wire.push({
          role: "tool",
          tool_call_id: call.id,
          content: payload.slice(0, 6000),
        });
      }
    }

    const flushed = safe.flush();
    let text = flushed.text.trim();
    if (!text) text = answer.trim();
    if (!text) throw new Error("模型没有返回回答内容");

    // 出站终审（流内已拦过一次，这里再兜底）
    outputChars = text.length;
    const review = reviewOutput(text);
    if (review.flags.length) safetyFlags.push(...review.flags);
    if (flushed.moderated || (!review.ok && review.fallback)) {
      const fallback =
        flushed.moderated && flushed.text.includes("安全审核")
          ? flushed.text
          : review.fallback ?? "这次回答触发了安全审核，请换一种问法。";
      await logAiCall({
        surface,
        userId,
        provider: config.provider,
        model: config.model,
        mode: "live",
        status: "moderated",
        durationMs: Date.now() - started,
        toolCalls,
        inputChars,
        outputChars: fallback.length,
        safetyFlags,
        errorMsg: safetyFlags.map((f) => f.code).join(","),
        ...(sawUsage ? { promptTokens, completionTokens } : {}),
      });
      return { text: fallback, toolCalls, rounds, model: config.model };
    }

    await logAiCall({
      surface,
      userId,
      provider: config.provider,
      model: config.model,
      mode: "live",
      status: "ok",
      durationMs: Date.now() - started,
      toolCalls,
      inputChars,
      outputChars,
      safetyFlags,
      ...(sawUsage ? { promptTokens, completionTokens } : {}),
    });
    return { text, toolCalls, rounds, model: config.model };
  } catch (err) {
    failed = {
      code: err instanceof Error ? err.name : "Error",
      msg: err instanceof Error ? err.message : String(err),
    };
    await logAiCall({
      surface,
      userId,
      provider: config.provider,
      model: config.model,
      mode: "live",
      status: "error",
      durationMs: Date.now() - started,
      toolCalls,
      inputChars,
      outputChars: safe.text().length || answer.length,
      safetyFlags,
      errorCode: failed.code,
      errorMsg: failed.msg,
      ...(sawUsage ? { promptTokens, completionTokens } : {}),
    });
    throw err;
  }
}
