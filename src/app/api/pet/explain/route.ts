import { Errors, parseBody, withApi } from "@/lib/api-helpers";
import { currentUserId } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { aiConfig, describeAiError, streamFromProvider, type ChatMessage } from "@/lib/ai";
import { buildExplainSystemPrompt, loadKnownWords } from "@/lib/pet/pet-context";
import { z } from "zod";

export const dynamic = "force-dynamic";

/**
 * POST /api/pet/explain —— 讲一句英文（流式）
 *
 * 这是**兜底通道**。真模型优先由前端直连云服务 LLM（见 /api/pet/context 的注释：
 * 云身份只在浏览器里），只有云端不可用时才落到这里，而这里又依赖 .env 的 AI_API_KEY。
 * 两条都没有时，前端会给一句诚实的说明，不假装自己会。
 *
 * 提示词与结构在 pet-context.ts，与 /api/pet/context 共用同一份 ——
 * 云端与兜底给出的格式必须一致，否则用户会看到两套排版。
 */

const schema = z.object({
  text: z.string().min(2, "给一句英文吧").max(1200, "这句有点长，挑一句来拆好吗"),
});

export const POST = withApi(async (request: Request) => {
  const userId = await currentUserId();

  // 与对话共享同一个配额池的意图：讲句本质也是一次模型调用，不该有第二条免费通道
  const key = userId ? `pet-x:${userId}` : `pet-x-ip:${request.headers.get("x-forwarded-for") ?? "local"}`;
  if (!rateLimit(key, { windowMs: 10 * 60_000, max: 30 }).allowed) {
    return Errors.tooMany("我讲得有点累了，过几分钟再找我拆句子");
  }

  const body = await parseBody(request, schema);
  const config = aiConfig();
  if (!config.enabled) {
    return Errors.badRequest(
      "我这边还没接上模型：服务端缺少 AI_API_KEY。在 .env 里填上 AI_PROVIDER / AI_API_KEY 后重启即可",
    );
  }

  const known = userId ? await loadKnownWords(userId) : [];
  const messages: ChatMessage[] = [
    { role: "system", content: buildExplainSystemPrompt(known) },
    { role: "user", content: body.text },
  ];

  try {
    const stream = await streamFromProvider(messages, config);
    return new Response(stream, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "X-Pet-Model": config.model,
      },
    });
  } catch (error) {
    console.error("[pet] 讲句失败:", error);
    return Errors.badRequest(describeAiError(error));
  }
});