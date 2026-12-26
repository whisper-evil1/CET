/**
 * 词卡配图：提示词构造（纯函数）+ 磁盘缓存。
 *
 * 同一个词 + 同一个义项 + 同一版提示词 → 同一个缓存文件，
 * 重复点「AI 配图」不再花额度、不再等 5 秒。
 * 缓存目录与 TTS 音频同策略（用户主目录下持久化，跨发布保留）。
 *
 * 成熟度护栏：
 *   - 按**魔数**认图（PNG/JPEG/WebP）：CogView 实测会回 URL 且 Content-Type
 *     与扩展名谎报 image/png、真实字节却是 JPEG，信头信不得；
 *   - 非图/截断/半截字节一律不入库；
 *   - 缓存目录有上限（默认 400 张，旧图按 mtime 淘汰），避免磁盘无限涨；
 *   - id 只允许 hex，杜绝路径穿越。
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** 提示词版本号：改画风/构图时 +1，旧缓存自动失效（id 变了） */
export const WORD_IMAGE_PROMPT_VERSION = 1;

/** 缓存文件数上限，超出后按最旧 mtime 淘汰 */
export const WORD_IMAGE_CACHE_MAX = 400;

export type ImageType = "png" | "jpeg" | "webp";

/** 真实图片类型 → 落盘扩展名 */
const IMAGE_EXT: Record<ImageType, string> = { png: "png", jpeg: "jpg", webp: "webp" };

/** 落盘扩展名 → 出图 Content-Type */
export const IMAGE_MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
};

/**
 * 词卡配图提示词。纯函数：同输入同输出。
 * 英文提示对 CogView 更稳；约束「教学卡片插画」避免写实人像与文字乱码。
 */
export function buildWordImagePrompt(word: string, sense?: string): string {
  const w = word.trim().slice(0, 40);
  const s = (sense ?? "").trim().slice(0, 80);
  const sensePart = s ? ` representing the meaning: ${s}` : " showing its core meaning";
  return [
    `Minimal flat illustration for an English vocabulary flashcard of the word "${w}"${sensePart}.`,
    "Single clear object or scene as visual mnemonic, warm paper-cream background,",
    "muted terracotta and sage accents, soft shadows, generous margins,",
    "no text, no letters, no words, no watermark, no human face close-up.",
  ].join(" ");
}

export function wordImageCacheDir(): string {
  const custom = process.env.CET_WORD_IMAGE_DIR?.trim();
  if (custom) return custom;
  return path.join(os.homedir(), ".cet-word-images");
}

export function ensureWordImageDir() {
  fs.mkdirSync(wordImageCacheDir(), { recursive: true });
}

/** 词 + 义项 + 提示词版本 → 稳定缓存 id（sha1 前 24 位，够用且短） */
export function wordImageId(word: string, sense?: string): string {
  return crypto
    .createHash("sha1")
    .update(`${WORD_IMAGE_PROMPT_VERSION}|${word.trim().toLowerCase()}|${(sense ?? "").trim().toLowerCase()}`)
    .digest("hex")
    .slice(0, 24);
}

export function wordImagePath(id: string): string {
  // 只允许 hex id，防路径注入
  if (!/^[0-9a-f]{8,64}$/.test(id)) return "";
  return path.join(wordImageCacheDir(), `${id}.png`);
}

/** PNG 魔数 89 50 4E 47 */
export function isPngBuffer(buf: Uint8Array): boolean {
  return (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  );
}

/**
 * 按魔数认图：PNG / JPEG / WebP，其余（含截断）判 null。
 * 不看 Content-Type 也不看扩展名 —— 线上实测过信头谎报的情况。
 */
export function detectImageType(buf: Uint8Array): ImageType | null {
  if (isPngBuffer(buf)) return "png";
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpeg";
  if (
    buf.length >= 12 &&
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 && // "RIFF"
    buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50 // "WEBP"
  ) {
    return "webp";
  }
  return null;
}

/**
 * base64 → 字节。兼容两种形态：
 *   - 裸 base64（模型 b64_json 正常形态）；
 *   - data URL 前缀（data:image/png;base64,xxx）——前缀字符多数是合法
 *     base64 字符，直接整串解码会在图前垫出垃圾字节、毁掉魔数，必须先剥。
 */
export function decodeImageBase64(b64: string): Buffer {
  const clean = b64.replace(/^data:[^;,]+;base64,/i, "").replace(/\s+/g, "");
  return Buffer.from(clean, "base64");
}

/** 已落盘图片的解析：同 id 兼容历史 .png 与新 .jpg/.webp，先命中先返回 */
export function findWordImage(id: string): string | null {
  const base = wordImagePath(id);
  if (!base) return null;
  const dir = path.dirname(base);
  for (const ext of ["png", "jpg", "webp"]) {
    const file = path.join(dir, `${id}.${ext}`);
    try {
      const st = fs.statSync(file);
      if (st.isFile() && st.size > 512) return file;
    } catch {
      /* 该扩展名不存在，试下一个 */
    }
  }
  return null;
}

/** 已落盘文件 → Content-Type（按扩展名，落盘时已由魔数定型） */
export function imageMimeFor(file: string): string {
  const ext = file.slice(file.lastIndexOf(".") + 1);
  return IMAGE_MIME[ext] ?? "image/png";
}

export function cachedWordImage(id: string): string | null {
  return findWordImage(id);
}

/**
 * 超出上限时按 mtime 从旧到新删到只剩 max-1，给新图腾位置。
 * 失败静默（磁盘清理是尽力而为，不能拖垮生成主流程）。
 */
export function gcWordImages(max: number = WORD_IMAGE_CACHE_MAX): number {
  const dir = wordImageCacheDir();
  let entries: Array<{ file: string; mtime: number }>;
  try {
    entries = fs
      .readdirSync(dir)
      .filter((f) => /\.(png|jpg|webp)$/.test(f))
      .map((f) => {
        const file = path.join(dir, f);
        const st = fs.statSync(file);
        return { file, mtime: st.mtimeMs };
      });
  } catch {
    return 0;
  }
  if (entries.length < max) return 0;
  entries.sort((a, b) => a.mtime - b.mtime);
  const toDelete = entries.slice(0, entries.length - (max - 1));
  let deleted = 0;
  for (const e of toDelete) {
    try {
      fs.unlinkSync(e.file);
      deleted += 1;
    } catch {
      /* 被占用等，跳过 */
    }
  }
  return deleted;
}

export function saveWordImage(id: string, b64: string): string | null {
  const canonical = wordImagePath(id);
  if (!canonical) return null;
  const buf = decodeImageBase64(b64);
  const type = detectImageType(buf);
  if (!type || buf.length < 512) return null;
  const file = path.join(path.dirname(canonical), `${id}.${IMAGE_EXT[type]}`);
  ensureWordImageDir();
  fs.writeFileSync(file, buf);
  gcWordImages();
  return file;
}
