import fs from "node:fs";
import { z } from "zod";
import { Errors, ok, parseBody, withApi } from "@/lib/api-helpers";
import { currentUserId } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { generateImage } from "@/lib/ai";
import { consumeQuota, quotaExceededMessage } from "@/lib/plan";
import {
  buildWordImagePrompt,
  cachedWordImage,
  findWordImage,
  imageMimeFor,
  saveWordImage,
  wordImageId,
} from "@/lib/word-image";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** CogView 生成约 5–15s，给足余量 */
export const maxDuration = 60;

/**
 * POST /api/ai/word-image —— 词卡 AI 配图（CogView）。
 * body: { word: string, sense?: string, force?: boolean }
 * 返回: { imageId, imageUrl, cached }
 *
 * GET  /api/ai/word-image?id=<imageId> —— 取已生成的 PNG（<img> 直接挂这个地址）。
 * GET  /api/ai/word-image?word=&sense= —— 只探测缓存是否已有图，不生成、不扣额度。
 *
 * 成本护栏：
 *   1. 登录；缓存命中不走限流、不扣额度、不调模型；
 *   2. 真正生成时才限流（10 分钟 12 次）+ 套餐日配额 word_image（free 3 / member 50 / campus 200）；
 *   3. force=true 跳过缓存重画（仍计限流与额度），用于「重新生成」。
 */

const bodySchema = z.object({
  word: z.string().trim().min(1).max(64),
  sense: z.string().trim().max(120).optional(),
  force: z.boolean().optional(),
});

export const POST = withApi(async (request: Request) => {
  const userId = await currentUserId();
  if (!userId) return Errors.unauthorized();

  const body = await parseBody(request, bodySchema);
  const id = wordImageId(body.word, body.sense);

  // 缓存命中：不花额度、不调模型、不吃限流（「重新生成」须显式 force）
  if (!body.force) {
    const cached = cachedWordImage(id);
    if (cached) {
      return ok({
        imageId: id,
        imageUrl: `/api/ai/word-image?id=${id}`,
        cached: true,
      });
    }
  }

  const limited = rateLimit(`word-image:${userId}`, { windowMs: 10 * 60_000, max: 12 });
  if (!limited.allowed) {
    return Errors.tooMany(`配图太频繁了，${limited.retryAfterSec} 秒后再试`);
  }

  const quota = await consumeQuota(userId, "word_image");
  if (!quota.ok) {
    return Errors.tooMany(quotaExceededMessage(quota.state));
  }

  const prompt = buildWordImagePrompt(body.word, body.sense);
  const result = await generateImage(prompt);
  if (!result.ok) {
    return Errors.server(result.message);
  }

  const saved = saveWordImage(id, result.b64);
  if (!saved) {
    return Errors.server("配图生成成功但保存失败，请重试（返回字节不是可识别的图片）");
  }

  return ok({
    imageId: id,
    imageUrl: `/api/ai/word-image?id=${id}`,
    cached: false,
    model: result.model,
  });
});

/**
 * GET —— 双模式：
 *   ?id=<hex>          流式回 PNG
 *   ?word=&sense=      只查缓存（前端挂载时秒显已有图）
 */
export const GET = withApi(async (request: Request) => {
  const url = new URL(request.url);
  const idParam = url.searchParams.get("id")?.trim() ?? "";
  const word = url.searchParams.get("word")?.trim() ?? "";
  const sense = url.searchParams.get("sense")?.trim() ?? "";

  // 探测模式：只回答「有没有」，不生成（须登录，避免旁人扫缓存）
  if (!idParam && word) {
    const userId = await currentUserId();
    if (!userId) return Errors.unauthorized();
    const id = wordImageId(word, sense);
    const cached = cachedWordImage(id);
    return ok({
      imageId: id,
      cached: Boolean(cached),
      imageUrl: cached ? `/api/ai/word-image?id=${id}` : null,
    });
  }

  const file = findWordImage(idParam);
  if (!file) return Errors.notFound();

  const buf = fs.readFileSync(file);
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": imageMimeFor(file),
      "Cache-Control": "private, max-age=86400",
    },
  });
});
