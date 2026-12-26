import { Errors, ok, parseBody, withApi } from "@/lib/api-helpers";
import { currentUserId } from "@/lib/auth";
import { lookupSchema } from "@/lib/validators";
import { lookupWord } from "@/lib/dict";
import { rateLimit } from "@/lib/rate-limit";
import { aiConfig } from "@/lib/ai";

/**
 * POST /api/lookup —— 查词（缓存 → 内置词库 → AI），失败给友好提示
 *
 * 未登录也放行：登录页、分享落地页上宠物 AI（星宠伙伴）就在那儿，点开问一个单词
 * 走的就是这个接口；这里如果回「请先登录」，宠物就只会重复这句话。查词本身不读
 * 任何个人数据，按 IP 单独限流（比登录用户更严）即可，避免被当成免费词典刷。
 */
export const POST = withApi(async (request: Request) => {
  const meId = await currentUserId();
  const limitKey = meId
    ? `lookup:${meId}`
    : `lookup-ip:${request.headers.get("x-forwarded-for") ?? "local"}`;
  if (!rateLimit(limitKey, { windowMs: 60_000, max: meId ? 60 : 20 }).allowed) {
    return Errors.tooMany("查词太频繁了，稍等一下");
  }

  const body = await parseBody(request, lookupSchema);
  const entry = await lookupWord(body.word, body.context);

  // lookupWord 对"确实查不到"的词返回 needsDefinition 的空释义占位（而非 null）。
  // 这里以"是否有释义"判定 found；仍回传占位条目，前端可保留"加入生词本（释义待补）"入口。
  const found = Boolean(entry && entry.definitions.length > 0);
  if (!found) {
    return ok({
      found: false,
      entry,
      hint: aiConfig().enabled
        ? "这个单词没有查到释义，换个拼写试试？"
        : "内置词库暂未收录这个词。在 .env 里配置 AI_API_KEY 后，可以自动生成中文释义。",
    });
  }

  return ok({ found: true, entry, hint: null });
});
