import { createWorkBuddyCloud } from "@tencent-ai/workbuddy-cloud-sdk";
import { aiConfig } from "./ai";
import { CLOUD_ENABLED, CLOUD_PUBLIC_CONFIG } from "./cloud-config";
import { rankModels, withChunkTimeout } from "./cloud-stream";

/**
 * 一次性文本生成通道（要 JSON，不要流式）。
 *
 * 从 class-agent.ts 抽出来的唯一原因：班级 Agent 与平台数据分析 Agent
 * 需要同一条「主通道（AI_API_KEY）→ 备通道（云模型 SDK）→ 抛错给调用方降级」
 * 的链路。复制两份的话，超时、temperature、zhipu thinking 开关这些细节
 * 会在两处慢慢漂移 —— 所以只留这一份。
 *
 * 注意：这里只负责「拿到文本」。JSON 结构校验、数字一致性校验、
 * 降级到规则引擎，都由各调用方自己决定（两者的快照结构完全不同）。
 */

const CALL_TIMEOUT_MS = 50_000;

/** 直接调 OpenAI 兼容接口（非流式，要 JSON） */
async function chatViaKey(system: string, user: string, maxTokens = 1600): Promise<string> {
  const config = aiConfig();
  if (!config.enabled) throw new Error("未配置 AI_API_KEY");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CALL_TIMEOUT_MS);
  try {
    const payload: Record<string, unknown> = {
      model: config.model,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      stream: false,
      temperature: 0.25,
      max_tokens: maxTokens,
    };
    // 智谱推理模型默认先吐思维链，会把 max_tokens 吃光；诊断要直接给 JSON
    if (config.provider === "zhipu") payload.thinking = { type: "disabled" };

    const response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`模型返回 HTTP ${response.status}：${detail.slice(0, 120)}`);
    }
    const json = (await response.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const text = json.choices?.[0]?.message?.content ?? "";
    if (!text.trim()) throw new Error("模型未返回正文");
    return text;
  } finally {
    clearTimeout(timer);
  }
}

/** 备用：云端模型 SDK（与 agent-builtin 同一条路，按 publishableKey 鉴权） */
async function chatViaCloud(system: string, user: string): Promise<string> {
  const cloud = createWorkBuddyCloud({
    endpoint: CLOUD_PUBLIC_CONFIG.endpoint,
    publishableKey: CLOUD_PUBLIC_CONFIG.publishableKey,
  });
  const list = await cloud.llm.models.list();
  const models = rankModels(list);
  const candidates = models.length ? models.slice(0, 3) : ["auto"];
  let lastError: unknown = null;

  for (const model of candidates) {
    let acc = "";
    try {
      const stream = cloud.llm.chat.completions.create({
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        stream: true,
        temperature: 0.25,
      }) as AsyncIterable<{ choices: ReadonlyArray<{ delta?: { content?: string | null } }> }>;
      for await (const chunk of withChunkTimeout(stream, 15_000, 15_000)) {
        acc += chunk?.choices?.[0]?.delta?.content ?? "";
      }
      if (acc.trim()) return acc;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("云模型未返回正文");
}

/**
 * 生成一段文本。
 * 返回 { text, model }：model 用于在报告上如实标注「这份结论是谁出的」。
 * 两端都失败时抛错，调用方负责降级并标注 mode。
 */
export async function generateText(
  system: string,
  user: string,
  /** 报告越长需要的输出预算越大；默认 1600 够班级诊断用，平台报告传 2400 */
  maxTokens = 1600,
): Promise<{ text: string; model: string }> {
  // 先试已配置的 AI_API_KEY（本机 .env 配了智谱，首字实测 2.5s）
  try {
    const text = await chatViaKey(system, user, maxTokens);
    return { text, model: aiConfig().model };
  } catch (keyError) {
    if (CLOUD_ENABLED && CLOUD_PUBLIC_CONFIG.endpoint && CLOUD_PUBLIC_CONFIG.publishableKey) {
      try {
        const text = await chatViaCloud(system, user);
        return { text, model: "cloud-llm" };
      } catch (cloudError) {
        const detail = cloudError instanceof Error ? cloudError.message : String(cloudError);
        throw new Error(`模型不可用：${detail.slice(0, 100)}`);
      }
    }
    throw keyError instanceof Error ? keyError : new Error("模型不可用");
  }
}
