import { Errors, parseBody, withApi } from "@/lib/api-helpers";
import { currentUserId } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { aiConfig, describeAiError, streamFromProvider, type ChatMessage } from "@/lib/ai";
import { buildPetSystemPrompt } from "@/lib/pet/pet-prompt";
import { loadPetContext } from "@/lib/pet/pet-context";
import { z } from "zod";

export const dynamic = "force-dynamic";

/**
 * POST /api/pet/chat —— 糯米对话（流式兜底通道）
 *
 * 与 /api/ai/chat 的区别（不是重复造一个）：
 *   1. 那个接口**绑定一道具体的题**，system prompt 由题目上下文拼成，只答这道题。
 *      糯米要答的是开放问题：查词、讲句、找功能、问学习情况。
 *   2. 那个接口对未提交答案的题会隐藏正确答案。糯米这里没有题目上下文，也就没有泄题面。
 *   3. 这里要注入**用户真实学习数据**与**站内地图**，两者都由服务端查、由服务端拼。
 *
 * 通道分工（与 ai-drawer 一致）：
 *   前端优先直连云服务 LLM（提示词取自 /api/pet/context），云端不可用才落到这里；
 *   这里再没有 AI_API_KEY 时就给一句诚实的说明，不假装自己会。
 *
 * 动作约定：跳转不靠响应头（流已经开始发了，改不了头），
 * 而是让模型在正文末尾吐一行 `[[go:/path]]`，前端解析后从气泡里摘掉。
 * 好处是流式不受影响，坏处是模型可能吐歪 —— 所以前端只用 isKnownPath 白名单放行。
 */

const schema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(4000),
      }),
    )
    .min(1, "说点什么吧")
    .max(30, "聊得有点长了，刷新一下再继续"),
  /** 用户当前所在页面，用来回答「这页是干什么的」 */
  path: z.string().max(200).optional(),
  /** 用户在星宠小店选的伙伴名字，用来对齐人设 */
  petName: z.string().max(20).optional(),
});

export const POST = withApi(async (request: Request) => {
  const userId = await currentUserId();

  /*
   * 未登录也能聊：登录页、分享落地页上宠物就在那儿，点开却提示「请先登录」
   * 是最劝退的一种交互。只是没有个人数据可注入，提示词会走「看不到记录」分支。
   * 这种情况下按 IP 限流，防止拿它当免费 API 刷。
   */
  const limitKey = userId ? `pet:${userId}` : `pet-ip:${request.headers.get("x-forwarded-for") ?? "local"}`;
  if (!rateLimit(limitKey, { windowMs: 10 * 60_000, max: 30 }).allowed) {
    return Errors.tooMany("歇一会儿吧，我有点跟不上了，稍后再聊");
  }

  const body = await parseBody(request, schema);

  const ctx = userId ? await loadPetContext(userId, body.path ?? "/") : null;

  const messages: ChatMessage[] = [
    { role: "system", content: buildPetSystemPrompt(ctx, body.petName) },
    ...body.messages.map<ChatMessage>((m) => ({ role: m.role, content: m.content })),
  ];

  const config = aiConfig();

  if (!config.enabled) {
    // 没配 Key 时不能白屏：给一句诚实的说明，让用户知道是配置问题而不是功能坏了
    return Errors.badRequest(
      "我这边还没接上模型：服务端缺少 AI_API_KEY。在 .env 里填上 AI_PROVIDER / AI_API_KEY 后重启即可",
    );
  }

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
    console.error("[pet] 模型调用失败:", error);
    // 直接说明是哪类配置/额度问题（Key 无效、额度用完、模型名不对…），
    // 比只回「连不上」更容易排查，也不会泄露 Key。
    return Errors.badRequest(describeAiError(error));
  }
});