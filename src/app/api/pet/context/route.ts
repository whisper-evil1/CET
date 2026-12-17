import { Errors, ok, withApi } from "@/lib/api-helpers";
import { currentUserId } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { buildPetSystemPrompt } from "@/lib/pet/pet-prompt";
import { buildExplainSystemPrompt, loadKnownWords, loadPetContext } from "@/lib/pet/pet-context";
import { z } from "zod";

export const dynamic = "force-dynamic";

/**
 * POST /api/pet/context —— 只下发糯米的 system prompt（含真实学习数据）
 *
 * 为什么需要这个接口（而不是继续用 /api/pet/chat）：
 *   云服务 LLM 的调用身份来自云服务 Auth 会话，而那个会话只存在于浏览器
 *   （登录时由 login-form 的 ensureCloudSession 建立，token 落在浏览器 storage）。
 *   服务端进程里没有这份身份，直接调云模型稳定返回 login_required —— 已实测。
 *   所以真模型只能由前端直连，服务端退到「拼上下文 + 兜底」的位置，
 *   与本项目 ai-drawer（/api/questions/[id]/ai-context）完全一致。
 *
 * 为什么提示词必须服务端拼：
 *   它包含这个人的真实学习数据（生词数、正确率、错题数、签到）。若把这段组装
 *   交给前端自由构造，等于把查库能力交给浏览器，谁都能查别人。这里只回拼好的文本，
 *   前端拿不到任何别的用户数据，也拿不到查询能力。
 *
 * kind=dialog：通用对话（站内地图 + 学习数据）
 * kind=explain：讲一句英文（固定四段结构 + 生词本提示）
 */
const schema = z.object({
  /** 用户当前所在页面，用于「这页是干什么的」类提问 */
  path: z.string().max(200).optional(),
  kind: z.enum(["dialog", "explain"]).default("dialog"),
  /** 用户在星宠小店选的伙伴名字，用来对齐人设 */
  petName: z.string().max(20).optional(),
});

export const POST = withApi(async (request: Request) => {
  const userId = await currentUserId();

  /*
   * 未登录也要能拿到对话提示词：登录页、分享落地页上宠物就在那儿，
   * 点开却提示「请先登录」是最劝退的一种交互。只是没有个人数据可注入，
   * 提示词会走「看不到记录」分支。此时按 IP 限流，防止拿它当免费 API 刷。
   */
  const limitKey = userId ? `pet-ctx:${userId}` : `pet-ctx-ip:${request.headers.get("x-forwarded-for") ?? "local"}`;
  if (!rateLimit(limitKey, { windowMs: 10 * 60_000, max: 60 }).allowed) {
    return Errors.tooMany("歇一会儿吧，我有点跟不上了，稍后再聊");
  }

  // body 可能为空（只想拿对话提示词），不能被 zod 判成参数错误
  const raw = await request.json().catch(() => ({}));
  const body = schema.parse(raw ?? {});

  if (body.kind === "explain") {
    const known = userId ? await loadKnownWords(userId) : [];
    return ok({ systemPrompt: buildExplainSystemPrompt(known) });
  }

  const ctx = userId ? await loadPetContext(userId, body.path ?? "/") : null;
  return ok({ systemPrompt: buildPetSystemPrompt(ctx, body.petName) });
});