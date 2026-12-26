import type { PracticeQuestion } from "./types";

/**
 * AI 答疑：OpenAI 兼容协议。
 * 换厂商只改 .env 四行：AI_PROVIDER / AI_API_KEY（必要时 AI_BASE_URL / AI_MODEL）。
 * 没有配置 Key 时走 mock 流式（保证交互和演示可用，绝不白屏）。
 *
 * 预置的免费通道（均支持 /chat/completions）：
 *   zhipu       GLM-4.7-Flash      官方免费、国内直连、200K 上下文
 *   siliconflow Qwen3.5-4B         官方免费、国内直连、支持视觉/工具（默认开启思考，需关）
 *   gemini      Gemini 4 Hydrogen  Google AI Studio 免费层（需能访问 Google，免费层数据会用于改进产品）
 *   groq        gpt-oss-120b       Groq Free Plan：10 RPM / 100 RPD / 20 万 tokens 每天
 *   openrouter  :free 模型         20 RPM；未充值 50 次/天，充值 ≥10 美元后 1000 次/天
 */

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

const PROVIDER_DEFAULTS: Record<string, { baseUrl: string; model: string }> = {
  deepseek: { baseUrl: "https://api.deepseek.com/v1", model: "deepseek-chat" },
  dashscope: {
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    model: "qwen-plus",
  },
  zhipu: { baseUrl: "https://open.bigmodel.cn/api/paas/v4", model: "glm-4.7-flash" },
  siliconflow: { baseUrl: "https://api.siliconflow.cn/v1", model: "Qwen/Qwen3.5-4B" },
  gemini: {
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "gemini-4-hydrogen",
  },
  groq: { baseUrl: "https://api.groq.com/openai/v1", model: "openai/gpt-oss-120b" },
  openrouter: { baseUrl: "https://openrouter.ai/api/v1", model: "" },
  moonshot: { baseUrl: "https://api.moonshot.cn/v1", model: "moonshot-v1-8k" },
};

export type AiConfig = {
  enabled: boolean;
  provider: string;
  baseUrl: string;
  model: string;
  apiKey: string;
};

export function aiConfig(): AiConfig {
  const provider = (process.env.AI_PROVIDER ?? "deepseek").toLowerCase();
  const preset = PROVIDER_DEFAULTS[provider] ?? PROVIDER_DEFAULTS.deepseek;
  const apiKey = process.env.AI_API_KEY?.trim() ?? "";
  return {
    enabled: apiKey.length > 0,
    provider,
    baseUrl: process.env.AI_BASE_URL?.trim() || preset.baseUrl,
    model: process.env.AI_MODEL?.trim() || preset.model,
    apiKey,
  };
}

/* ---------------- 上下文注入 ---------------- */

export type AiContextInput = {
  paperTitle: string;
  passageTitle: string | null;
  paragraphs: { label: string; text: string }[];
  question: PracticeQuestion;
  myChoice: string | null;
  correctAnswer: string | null;
  analysis: string | null;
  optionAnalysis: Record<string, string> | null;
};

export function buildSystemPrompt(ctx: AiContextInput): string {
  const article = ctx.paragraphs.map((p) => `[${p.label}] ${p.text}`).join("\n\n");
  const options = ctx.question.options.map((o) => `${o.key}. ${o.text}`).join("\n");
  const optionAnalysis = ctx.optionAnalysis
    ? Object.entries(ctx.optionAnalysis)
        .map(([k, v]) => `${k}. ${v}`)
        .join("\n")
    : "（暂无逐项分析）";

  return `你是一位耐心的四六级英语阅读老师，正在一对一辅导学生。请始终基于下面这篇【文章】和【当前题目】作答，不要编造文章里没有的信息。

【文章标题】${ctx.passageTitle ?? ctx.paperTitle}
【文章原文】
${article}

【当前题目】第 ${ctx.question.number} 题 ${ctx.question.stem}
${options}

【学生的选择】${ctx.myChoice ? `${ctx.myChoice}` : "还未作答"}
【正确答案】${ctx.correctAnswer ?? "（学生尚未提交，先不要直接公布答案，引导他定位原文）"}
【官方解析】${ctx.analysis ?? "（无）"}
【逐项分析】
${optionAnalysis}

回答要求：
1. 用中文解释，必要时引用英文原句，并标注它来自哪一段（如 [C]）。
2. 讲"为什么"，不要只给结论；如果学生问某个选项错在哪，要指出它偷换了原文的哪个词或逻辑。
3. 篇幅控制在 200 字以内，除非学生要求详细展开。
4. 不要使用一级标题，不使用表格。`;
}

/* ---------------- 流式：真实模型 ---------------- */

/** 连接超时（建立连接阶段），默认 20s */
const CONNECTION_TIMEOUT_MS = Number(process.env.AI_CONNECT_TIMEOUT_MS ?? "20000");
/** 每个数据块之间的最大间隔，默认 12s（上游连上但迟迟不吐字时触发） */
const CHUNK_TIMEOUT_MS = Number(process.env.AI_CHUNK_TIMEOUT_MS ?? "12000");

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** 429/5xx 重试次数：免费模型并发只有 1，偶发限流很常见 */
const RETRY_TIMES = 2;

/** 智谱免费 Flash 的备用模型：GLM-4.7-Flash 高峰期常报 1305「访问量过大」，自动换它兜底 */
const ZHIPU_FALLBACK_MODELS = ["glm-4-flash-250414"];

/** 主模型刚报 1305 后冷却 1 分钟：冷却期内下次请求先走备用模型，不再白等一轮 429 */
let zhipuPrimaryCooldownUntil = 0;
const ZHIPU_COOLDOWN_MS = 60_000;

/* ---------------- 跨供应商降级（同厂备援不够用时的第二条腿） ---------------- */

/**
 * 备援供应商配置（AI_FALLBACK_*）。配齐 key 才启用。
 * 典型用法：主用智谱 glm-4-flash（免费），备援 deepseek / qwen（按量付费兜底）。
 */
export function fallbackConfig(): AiConfig | null {
  const apiKey = process.env.AI_FALLBACK_API_KEY?.trim() ?? "";
  if (!apiKey) return null;
  const provider = (process.env.AI_FALLBACK_PROVIDER ?? "deepseek").toLowerCase();
  const preset = PROVIDER_DEFAULTS[provider] ?? PROVIDER_DEFAULTS.deepseek;
  return {
    enabled: true,
    provider,
    baseUrl: process.env.AI_FALLBACK_BASE_URL?.trim() || preset.baseUrl,
    model: process.env.AI_FALLBACK_MODEL?.trim() || preset.model,
    apiKey,
  };
}

/** 降级事件：审计用，让管理端能看「主模型多久挂一次、切到谁」 */
export type FallbackEvent = {
  at: number;
  kind: "chat" | "image";
  from: string;
  to: string;
  reason: string;
};

const fallbackEvents: FallbackEvent[] = [];

function recordFallback(e: FallbackEvent) {
  fallbackEvents.push(e);
  if (fallbackEvents.length > 200) fallbackEvents.shift();
  // 控制台也留一条：部署侧日志能直接看到降级频次
  console.warn(`[ai-fallback] ${e.kind} ${e.from} → ${e.to}：${e.reason}`);
}

/** 读走并清空降级事件（调用方写 AiCallLog 用） */
export function consumeFallbackEvents(): FallbackEvent[] {
  return fallbackEvents.splice(0, fallbackEvents.length);
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** 上游流式返回的 token 用量（智谱/OpenAI 兼容：最后一个 SSE chunk 带 usage） */
export type ProviderUsage = {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
};

export async function streamFromProvider(
  messages: ChatMessage[],
  config: AiConfig,
  opts: { onUsage?: (u: ProviderUsage) => void } = {},
): Promise<ReadableStream<Uint8Array>> {
  const basePayload: Record<string, unknown> = {
    messages,
    stream: true,
    temperature: 0.3,
    max_tokens: 900,
    // OpenAI 兼容网关（含智谱）在 stream 末尾补 usage；不支持的会忽略该字段
    stream_options: { include_usage: true },
  };
  // 智谱 GLM-4.7 系列默认开启 Thinking，思维链会把 max_tokens 吃光导致正文为空；
  // 官方支持 thinking.type=disabled，答疑场景直接关掉。GLM-5.3 之后才禁止关闭。
  if (config.provider === "zhipu") basePayload.thinking = { type: "disabled" };
  // 硅基流动 Qwen3 / Qwen3.5 默认开启思考（enable_thinking），同样先关掉，保住首字速度。
  if (config.provider === "siliconflow" && /Qwen3/i.test(config.model)) {
    basePayload.enable_thinking = false;
  }
  // Gemini 4 系列不能完全关闭思考，但 OpenAI 兼容层支持 reasoning_effort=low 降低思维开销。
  if (config.provider === "gemini") basePayload.reasoning_effort = "low";

  // 智谱：主模型限流/超时就自动换备用免费 Flash，学生端不至于一直看到「限流」
  let models = [config.model];
  if (config.provider === "zhipu") {
    const fallbacks = ZHIPU_FALLBACK_MODELS.filter((m) => m !== config.model);
    if (fallbacks.length > 0) {
      models =
        Date.now() < zhipuPrimaryCooldownUntil
          ? [...fallbacks, config.model]
          : [config.model, ...fallbacks];
    }
  }

  let response: Response | undefined;
  let lastError = "";

  outer: for (let m = 0; m < models.length; m++) {
    const payload = { ...basePayload, model: models[m] };
    // 有备用模型时主模型只多试一次（早点换到能用的那个），没有才用满重试次数
    const maxRetry = models.length > 1 ? 1 : RETRY_TIMES;
    for (let attempt = 0; attempt <= maxRetry; attempt++) {
      let res: Response;
      try {
        res = await fetchWithTimeout(
          `${config.baseUrl}/chat/completions`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${config.apiKey}`,
            },
            body: JSON.stringify(payload),
          },
          CONNECTION_TIMEOUT_MS,
        );
      } catch (error) {
        lastError =
          error instanceof Error && error.name === "AbortError"
            ? "模型接口连接超时"
            : `模型接口连接失败：${error instanceof Error ? error.message : "未知错误"}`;
        // 连接超时不在原模型上干等两轮：有备用模型直接换，否则再退避重试一次
        if (m < models.length - 1) continue outer;
        if (attempt < maxRetry) {
          await sleep(800 * (attempt + 1));
          continue;
        }
        throw new Error(lastError);
      }

      if (res.ok && res.body) {
        response = res;
        break outer;
      }

      const detail = await res.text().catch(() => "");
      lastError = `模型接口返回 ${res.status}: ${detail.slice(0, 200)}`;
      // 智谱主模型报 1305「访问量过大」：记 1 分钟冷却，期间请求直接先走备用模型
      if (
        config.provider === "zhipu" &&
        res.status === 429 &&
        /1305|访问量过大/.test(detail) &&
        models[m] === config.model
      ) {
        zhipuPrimaryCooldownUntil = Date.now() + ZHIPU_COOLDOWN_MS;
      }
      // 429（限流 / 该模型访问量过大）或 5xx：本模型退避重试，仍不行且有备用模型就换
      if ((res.status === 429 || res.status >= 500) && attempt < maxRetry) {
        await sleep(900 * (attempt + 1));
        continue;
      }
      if (m < models.length - 1 && (res.status === 429 || res.status >= 500)) continue outer;
      break outer;
    }
  }

  // 同厂备援全挂：换备援供应商再试一次（跨供应商降级）
  if (!response && config.provider !== "fallback") {
    const fb = fallbackConfig();
    if (fb) {
      try {
        const res = await fetchWithTimeout(
          `${fb.baseUrl}/chat/completions`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${fb.apiKey}`,
            },
            body: JSON.stringify({ ...basePayload, model: fb.model }),
          },
          CONNECTION_TIMEOUT_MS,
        );
        if (res.ok && res.body) {
          recordFallback({
            at: Date.now(),
            kind: "chat",
            from: `${config.provider}/${config.model}`,
            to: `${fb.provider}/${fb.model}`,
            reason: lastError.slice(0, 120),
          });
          response = res;
        } else {
          const detail = await res.text().catch(() => "");
          lastError = `备援 ${fb.provider} 也失败（${res.status}）：${detail.slice(0, 120)}`;
        }
      } catch (e) {
        lastError = `备援供应商连接失败：${e instanceof Error ? e.message : String(e)}`;
      }
    }
  }

  if (!response || !response.body) {
    throw new Error(lastError || "模型调用失败");
  }

  const upstream = response.body;
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();

  // 把上游 SSE 转换成纯文本流，前端只管 append，不用解析协议
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const reader = upstream.getReader();
      let buffer = "";
      try {
        while (true) {
          // 每个 chunk 之间加超时，避免上游连上后一直不吐字把连接挂死
          const timer = setTimeout(() => reader.cancel("chunk-timeout"), CHUNK_TIMEOUT_MS);
          const { done, value } = await reader.read();
          clearTimeout(timer);
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data:")) continue;
            const payload = trimmed.slice(5).trim();
            if (!payload || payload === "[DONE]") continue;
            try {
              const json = JSON.parse(payload) as {
                choices?: { delta?: { content?: string } }[];
                usage?: {
                  prompt_tokens?: number;
                  completion_tokens?: number;
                  total_tokens?: number;
                };
              };
              const delta = json.choices?.[0]?.delta?.content;
              if (delta) controller.enqueue(encoder.encode(delta));
              const u = json.usage;
              if (u && (u.prompt_tokens || u.completion_tokens || u.total_tokens)) {
                opts.onUsage?.({
                  promptTokens: u.prompt_tokens ?? 0,
                  completionTokens: u.completion_tokens ?? 0,
                  totalTokens:
                    u.total_tokens ?? (u.prompt_tokens ?? 0) + (u.completion_tokens ?? 0),
                });
              }
            } catch {
              // 上游偶发心跳/注释行，忽略即可
            }
          }
        }
      } catch (error) {
        controller.enqueue(
          encoder.encode(
            `\n\n> 连接中断：${error instanceof Error ? error.message : "未知错误"}，已切换为内置讲解。`,
          ),
        );
      } finally {
        controller.close();
      }
    },
  });
}

/* ---------------- 错误翻译 ---------------- */

/** 把上游报错翻成学生/管理员能照着排查的一句人话；不包含 Key 等敏感信息 */
export function describeAiError(error: unknown): string {
  const msg = error instanceof Error ? error.message : String(error ?? "");
  if (/返回 401|返回 403/.test(msg)) {
    return "模型 Key 无效或没有调用权限，请检查 AI_API_KEY 与 AI_PROVIDER 是否属于同一家平台";
  }
  if (/返回 402/.test(msg)) return "模型账户余额不足或免费额度已用完，请到平台控制台查看额度";
  if (/返回 429/.test(msg)) {
    if (/1305|访问量过大/.test(msg)) return "免费模型此刻访问量过大，备用模型也在排队，稍等半分钟再问我一次";
    return "模型免费额度到上限或正在限流，稍等一会儿再试";
  }
  if (/返回 404/.test(msg)) return "模型名不存在，请检查 AI_MODEL 是否填写正确";
  if (/返回 400/.test(msg)) return "模型请求参数不合法，请检查 AI_MODEL 与平台是否匹配";
  if (/超时|AbortError|timeout/i.test(msg)) return "连接模型接口超时了，稍后再试";
  if (/返回 5\d\d/.test(msg)) return "模型平台暂时不可用（5xx），稍后再试";
  return "模型调用失败，请稍后再试";
}

/* ---------------- 流式：无 Key 时的模拟回答 ---------------- */

function mockAnswer(messages: ChatMessage[]): string {
  const lastUser = [...messages].reverse().find((m) => m.role === "user")?.content ?? "";
  const wantsProductive = /批改|评分|打分|作文|写作|翻译|译文|范文/.test(lastUser);

  // 不再回显「你问的是「…」」：用户刚打完这句话，重复一遍只是噪音，
  // 还会把首屏最有价值的一行挤掉。直接讲内容。
  const head = "> 云端模型这次没连上，下面是内置讲解。";


  if (wantsProductive) {
    return `${head}
**写作 / 翻译这类题的采分点**

1. **主干先立稳**：每个句子先确定主语和谓语，再把定语、状语挂上去。中文习惯把修饰堆在前面，直译过去最容易缺谓语。
2. **时态统一**：一段话里不要今天用过去时、明天用现在时。中文没有时态标记，这一步最容易丢分。
3. **数字、年代、专有名词必须落地**：题目里出现的数据、人名、地名一个都不能漏，这是硬采分点。
4. **标点换半角**：中文的，。；：出现在英文里会被直接判错。
5. **别用大词**：写不准的长难句不如写对的两三个短句，准确性优先于花哨。

想要逐句批改，回到写作/翻译页面点「AI 批改」，那里会按 15 分制给分并指出具体句子。`;
  }

  return `${head}
**阅读题按这个顺序走**

1. **先看题干定位关键词**：把题干里的人名、时间、专有名词当路标，回原文扫一遍，找到同一段。
2. **再看原文那句的主干**：四六级阅读的错误选项，多数是把原文某句话的主语、范围或程度偷偷换掉。
3. **逐项排除**：把四个选项和原文原句摆在一起对照，只要有一处跟原文不符，就可以直接划掉。

> 提示：提交答案后，题目下方会出现「答案与解析」，每条错项都写了具体错在哪个词。`;
}

/**
 * 内置讲解流。
 *
 * 内容全部由本地数据算出来（段落、解析、词库），不是模型逐字生成的，
 * 所以默认 instant 直接吐完 —— 再按打字机节奏滴几百字，等于让用户白等四五秒。
 */
export function streamMock(
  messages: ChatMessage[],
  options: { instant?: boolean } = { instant: true },
): ReadableStream<Uint8Array> {
  return streamStaticText(mockAnswer(messages), options);
}

/**
 * 把一段固定文本按打字机节奏流式吐出。
 *
 * instant: 本地已经算好的内容（规则批改、数据归纳）用这个模式——整段一次吐出。
 * 这些内容是同步算出来的，再按 15-35ms/片滴出去，几百字就要白等七八秒，
 * 属于人为制造的延迟。只有真的要模拟"模型在生成"时才用默认节奏。
 */
export function streamStaticText(
  text: string,
  options: { instant?: boolean } = {},
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();

  if (options.instant) {
    return new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(text));
        controller.close();
      },
    });
  }

  let index = 0;

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (index >= text.length) {
        controller.close();
        return;
      }
      const step = 2 + Math.floor(Math.random() * 3);
      const chunk = text.slice(index, index + step);
      index += step;
      controller.enqueue(encoder.encode(chunk));
      // 打字机节奏：15-35ms/片，模拟真实首字延迟之外的稳定输出
      await new Promise((resolve) => setTimeout(resolve, 15 + Math.random() * 20));
    },
  });
}

/* ---------------- 文生图：词卡配图 ---------------- */

export type ImageGenResult =
  | { ok: true; b64: string; model: string }
  | { ok: false; message: string };

/**
 * 词卡 AI 配图（CogView）。
 *
 * 走 OpenAI 兼容的 /images/generations；智谱 cogview-3-flash 免费且国内直连，
 * 换厂商只需改 AI_IMAGE_MODEL（仍要同一 baseUrl 体系支持 images 端点）。
 * b64_json 与 url 两种返回都收：中转站可能忽略 response_format 仍回 url。
 */
export async function generateImage(
  prompt: string,
  opts: { size?: string; model?: string } = {},
): Promise<ImageGenResult> {
  const config = aiConfig();
  if (!config.enabled) {
    return { ok: false, message: "未配置 AI_API_KEY，无法生成词卡配图" };
  }
  const size = opts.size || "1024x1024";

  // 主图模型 + 备援图模型（AI_IMAGE_FALLBACK_MODEL）；同厂/跨厂都算一条腿
  const primaryModel = opts.model || process.env.AI_IMAGE_MODEL?.trim() || "cogview-3-flash";
  const fallbackModel = process.env.AI_IMAGE_FALLBACK_MODEL?.trim() || "";
  const fbCfg = fallbackConfig();
  const attempts: Array<{ baseUrl: string; apiKey: string; model: string; label: string }> = [
    { baseUrl: config.baseUrl, apiKey: config.apiKey, model: primaryModel, label: primaryModel },
  ];
  if (fallbackModel && fallbackModel !== primaryModel) {
    attempts.push({
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
      model: fallbackModel,
      label: fallbackModel,
    });
  }
  if (fbCfg && fallbackModel) {
    attempts.push({
      baseUrl: fbCfg.baseUrl,
      apiKey: fbCfg.apiKey,
      model: fallbackModel,
      label: `${fbCfg.provider}/${fallbackModel}`,
    });
  }

  let lastMessage = "";
  for (let i = 0; i < attempts.length; i += 1) {
    const attempt = attempts[i];
    const r = await generateImageOnce(prompt, attempt, size);
    if (r.ok) {
      if (i > 0) {
        recordFallback({
          at: Date.now(),
          kind: "image",
          from: attempts[0].label,
          to: attempt.label,
          reason: lastMessage.slice(0, 120),
        });
      }
      return { ...r, model: attempt.model };
    }
    lastMessage = r.message;
    if (i < attempts.length - 1) {
      recordFallback({
        at: Date.now(),
        kind: "image",
        from: attempt.label,
        to: attempts[i + 1].label,
        reason: r.message.slice(0, 120),
      });
    }
  }
  return { ok: false, message: lastMessage || "配图生成失败" };
}

async function generateImageOnce(
  prompt: string,
  attempt: { baseUrl: string; apiKey: string; model: string },
  size: string,
): Promise<ImageGenResult> {
  const url = `${attempt.baseUrl.replace(/\/$/, "")}/images/generations`;
  try {
    const res = await fetchWithTimeout(
      url,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${attempt.apiKey}`,
        },
        body: JSON.stringify({
          model: attempt.model,
          prompt,
          n: 1,
          size,
          response_format: "b64_json",
        }),
      },
      90_000,
    );
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      return {
        ok: false,
        message: `配图生成失败（HTTP ${res.status}）${detail ? `：${detail.slice(0, 120)}` : ""}`,
      };
    }
    const json = (await res.json()) as {
      data?: Array<{ b64_json?: string; url?: string }>;
    };
    const item = json.data?.[0];
    if (!item) return { ok: false, message: "配图生成失败：返回内容为空" };
    if (item.b64_json) return { ok: true, b64: item.b64_json, model: attempt.model };
    if (item.url) {
      // url 形式：拉回字节再转 b64（避免前端跨域与链接过期）
      const img = await fetchWithTimeout(item.url, {}, 30_000);
      if (!img.ok) return { ok: false, message: "配图下载失败，请重试" };
      const buf = Buffer.from(await img.arrayBuffer());
      return { ok: true, b64: buf.toString("base64"), model: attempt.model };
    }
    return { ok: false, message: "配图生成失败：既无 b64 也无 url" };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, message: `配图生成失败：${msg.slice(0, 120)}` };
  }
}
