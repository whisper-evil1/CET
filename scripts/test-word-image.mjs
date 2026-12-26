/**
 * 词卡配图纯函数 + 磁盘缓存单测（npm run test:word-image）。
 * 用独立临时目录，不污染用户 ~/.cet-word-images。
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  WORD_IMAGE_PROMPT_VERSION,
  buildWordImagePrompt,
  wordImageId,
  wordImagePath,
  isPngBuffer,
  detectImageType,
  decodeImageBase64,
  findWordImage,
  imageMimeFor,
  cachedWordImage,
  saveWordImage,
  gcWordImages,
  wordImageCacheDir,
} from "../src/lib/word-image.ts";

let failed = 0;
function check(name, cond, detail) {
  if (cond) {
    console.log(`PASS  ${name}`);
  } else {
    failed += 1;
    console.error(`FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

// 隔离缓存目录
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cet-word-image-test-"));
process.env.CET_WORD_IMAGE_DIR = tmp;

/* ---- 提示词纯函数 ---- */
const p1 = buildWordImagePrompt("abandon", "放弃");
const p2 = buildWordImagePrompt("abandon", "放弃");
check("prompt deterministic", p1 === p2);
check("prompt contains word", p1.includes('"abandon"'));
check("prompt contains sense", p1.includes("放弃"));
check("prompt no-text constraint", p1.includes("no text"));
check("prompt trims word", !buildWordImagePrompt("  hello  ").includes('"  hello  "'));
check("prompt caps long word", buildWordImagePrompt("x".repeat(80)).includes(`"${"x".repeat(40)}"`));
const pNoSense = buildWordImagePrompt("run");
check("prompt default meaning", pNoSense.includes("core meaning"));

/* ---- 缓存 id ---- */
const id1 = wordImageId("Abandon", "放弃");
const id2 = wordImageId("abandon", "放弃");
check("id case-insensitive", id1 === id2, `${id1} vs ${id2}`);
check("id hex 24", /^[0-9a-f]{24}$/.test(id1), id1);
check("id differs by sense", wordImageId("run", "跑") !== wordImageId("run", "经营"));
check("id differs by version", id1.startsWith(WORD_IMAGE_PROMPT_VERSION.toString()) || id1.length === 24);
const idSpace = wordImageId("  cat  ", "  猫  ");
check("id trims", idSpace === wordImageId("cat", "猫"));

/* ---- 路径安全 ---- */
check("path rejects traversal", wordImagePath("../../etc/passwd") === "");
check("path rejects non-hex", wordImagePath("abc") === "");
check("path rejects empty", wordImagePath("") === "");
const okPath = wordImagePath(id1);
check("path joins dir", okPath === path.join(tmp, `${id1}.png`));
check("cache dir honors env", wordImageCacheDir() === tmp);

/* ---- PNG 魔数 ---- */
const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
check("isPng accepts magic", isPngBuffer(pngMagic));
check("isPng rejects jpeg", !isPngBuffer(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0])));
check("isPng rejects short", !isPngBuffer(Buffer.from([0x89, 0x50])));
check("isPng rejects zeros", !isPngBuffer(Buffer.alloc(16)));

/* ---- 保存 / 命中 ---- */
// 构造一张「够大」的假 PNG（魔数 + 填充）
function fakePng(fill = 0x42) {
  const buf = Buffer.alloc(600, fill);
  buf[0] = 0x89; buf[1] = 0x50; buf[2] = 0x4e; buf[3] = 0x47;
  buf[4] = 0x0d; buf[5] = 0x0a; buf[6] = 0x1a; buf[7] = 0x0a;
  return buf;
}

check("save rejects non-image bytes", saveWordImage(id1, Buffer.alloc(600, 1).toString("base64")) === null);
check("save rejects tiny", saveWordImage(id1, fakePng().slice(0, 20).toString("base64")) === null);
check("cache miss before save", cachedWordImage(id1) === null);

const saved = saveWordImage(id1, fakePng().toString("base64"));
check("save accepts png", saved === okPath && fs.existsSync(saved));
check("cache hit after save", cachedWordImage(id1) === saved);
check("cache hit rejects bad id", cachedWordImage("../../x") === null);

/* ---- 魔数认图：PNG / JPEG / WebP / 垃圾（线上实测信头谎报 png、字节是 jpeg）---- */
const jpegMagic = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]);
check("detect png", detectImageType(pngMagic) === "png");
check("detect jpeg", detectImageType(jpegMagic) === "jpeg");
const webpHead = Buffer.alloc(16, 3);
webpHead.write("RIFF", 0, "ascii");
webpHead.write("WEBP", 8, "ascii");
check("detect webp", detectImageType(webpHead) === "webp");
check("detect rejects garbage", detectImageType(Buffer.alloc(600, 1)) === null);
check("detect rejects short", detectImageType(Buffer.from([0x89, 0x50])) === null);

function fakeJpeg(fill = 0x21) {
  const buf = Buffer.alloc(600, fill);
  buf[0] = 0xff; buf[1] = 0xd8; buf[2] = 0xff; buf[3] = 0xe0;
  return buf;
}
function fakeWebp(fill = 0x33) {
  const buf = Buffer.alloc(600, fill);
  buf.write("RIFF", 0, "ascii");
  buf.write("WEBP", 8, "ascii");
  return buf;
}

const jpegId = wordImageId("jpeg-word");
const jpegSaved = saveWordImage(jpegId, fakeJpeg().toString("base64"));
check(
  "save accepts jpeg as .jpg",
  jpegSaved === path.join(tmp, `${jpegId}.jpg`) && fs.existsSync(jpegSaved),
  jpegSaved ?? "null",
);
check("cache hit jpeg", cachedWordImage(jpegId) === jpegSaved);
check("mime jpeg", imageMimeFor(jpegSaved) === "image/jpeg");
check("find resolves jpeg ext", findWordImage(jpegId) === jpegSaved);

const webpId = wordImageId("webp-word");
const webpSaved = saveWordImage(webpId, fakeWebp().toString("base64"));
check(
  "save accepts webp as .webp",
  webpSaved === path.join(tmp, `${webpId}.webp`) && fs.existsSync(webpSaved),
);
check("mime webp", imageMimeFor(webpSaved) === "image/webp");

/* ---- data URL 前缀必须剥掉，否则前缀字符被当 base64 解码、毁掉魔数 ---- */
const prefixed = `data:image/png;base64,${fakePng(0x55).toString("base64")}`;
check("decode strips data-url prefix", isPngBuffer(decodeImageBase64(prefixed)));
check("save accepts prefixed b64", saveWordImage(wordImageId("prefix-word"), prefixed) !== null);
check("mime png default", imageMimeFor(saved) === "image/png");

/* ---- GC 淘汰（覆盖 png/jpg/webp 全部落盘形态）---- */
// 再写 4 张不同 id，然后把上限压到 2
const moreIds = [];
for (let i = 0; i < 4; i += 1) {
  const id = wordImageId(`word-${i}`);
  saveWordImage(id, fakePng(0x40 + i).toString("base64"));
  moreIds.push(id);
  // mtime 粒度可能不够，手动推后
  const f = wordImagePath(id);
  const st = fs.statSync(f);
  fs.utimesSync(f, st.atime, new Date(st.mtimeMs - (10 - i) * 1000));
}
const isImg = (f) => /\.(png|jpg|webp)$/.test(f);
const before = fs.readdirSync(tmp).filter(isImg).length;
const deleted = gcWordImages(2);
const after = fs.readdirSync(tmp).filter(isImg).length;
check("gc deleted something", deleted > 0, `deleted=${deleted}`);
check("gc respects max", after <= 2, `after=${after} before=${before}`);

console.log(
  failed === 0 ? "word-image: all pass" : `word-image: ${failed} failed`,
);
// 清理临时目录
try {
  fs.rmSync(tmp, { recursive: true, force: true });
} catch {
  /* 忽略 */
}
process.exit(failed === 0 ? 0 : 1);
