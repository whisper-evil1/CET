/**
 * 抓作品介绍文档用的配图（视口截图，不进整页长图）。
 *
 * 输出 shots/docx/*.png，供 make-docx 脚本按章节插入。
 * 之所以不用 fullPage：首页/错题本整页高 1.3 万~3.2 万像素，
 * 插进 Word 只会被压成一条细线，看不清任何文字。
 */
import fs from "node:fs";
import path from "node:path";
import puppeteer from "puppeteer-core";

const BASE = process.env.BASE || "https://cet-reading-82947.app.workbuddy.host";
const SC = process.env.SC || "XRRLK7HGZP";
const OUT = path.resolve("shots/docx");
const url = (p) => `${BASE}${p}${p.includes("?") ? "&" : "?"}sharecode=${SC}`;

const CHROME = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
].find((p) => fs.existsSync(p));

fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 860, deviceScaleFactor: 1.5 });

/* 登录：点「演示账号」按钮，不碰密码框 */
await page.goto(url("/login"), { waitUntil: "domcontentloaded", timeout: 90_000 });
await page.waitForFunction(
  () => {
    const b = document.querySelector('button[type="submit"]');
    return Boolean(b) && !b.disabled;
  },
  { timeout: 120_000 },
);
const clicked = await page.evaluate(() => {
  const btn = [...document.querySelectorAll("button")].find((b) =>
    (b.textContent ?? "").includes("演示账号"),
  );
  if (!btn) return false;
  btn.click();
  return true;
});
await page.waitForFunction(() => !location.pathname.startsWith("/login"), { timeout: 120_000 }).catch(() => {});
await sleep(2000);
console.log("登录:", clicked, page.url());

const shot = async (name, p, wait = 3500) => {
  await page.goto(url(p), { waitUntil: "domcontentloaded", timeout: 90_000 });
  await sleep(wait);
  const file = path.join(OUT, `${name}.png`);
  await page.screenshot({ path: file });
  console.log(`✓ ${name}.png`);
};

await shot("01-home", "/", 4500);
await shot("07-study", "/study", 3000);
await shot("02-vocab", "/vocab", 3500);
await shot("03-arcade", "/arcade", 3000);
await shot("06-create", "/create", 4000);
await shot("08-solve", "/solve/photo", 3000);
await shot("05-mistakes", "/mistakes", 4000);
await shot("04-leaderboard", "/leaderboard", 3000);

/* 练习页 + 词卡 + AI 抽屉：同一个页面里串起来截 */
const paperId = await page.evaluate(async () => {
  const res = await fetch("/api/papers");
  const json = await res.json();
  const arr = json?.data ?? json;
  const first = Array.isArray(arr) ? arr[0] : arr?.papers?.[0];
  return first?.id ?? null;
});
console.log("试卷:", paperId);
await shot("09-practice", `/practice/${paperId}`, 6000);

/* 选词填空那栏没有「问 AI / 笔记」工具条，切到仔细阅读一才是典型左文右题 */
const tabSwitched = await page.evaluate(() => {
  const btn = [...document.querySelectorAll("button")].find(
    (b) => (b.textContent ?? "").trim() === "仔细阅读一",
  );
  if (!btn) return false;
  btn.click();
  return true;
});
console.log("切到仔细阅读一:", tabSwitched);
await sleep(5000);
await page.screenshot({ path: path.join(OUT, "09-practice.png") });
console.log("✓ 09-practice.png（重截）");

/* 点词：词库没命中时词卡会显示「先收藏，稍后补释义」，
   这里换几个词试到有释义的那一张，否则配图看不出查词能力。 */
let cardOk = false;
for (let i = 0; i < 6 && !cardOk; i += 1) {
  const word = await page.evaluate((idx) => {
    const spans = [...document.querySelectorAll("article span, main span")].filter((el) =>
      /^[a-zA-Z]{5,}$/.test((el.textContent ?? "").trim()),
    );
    const el = spans[idx * 3 + 2];
    if (!el) return null;
    el.click();
    return el.textContent.trim();
  }, i);
  await sleep(5000);
  cardOk = await page.evaluate(() => {
    const t = document.body.innerText;
    return /a\.\s|n\.\s|vt\.\s|adj\.\s/.test(t) || /[一-龥]{2,}/.test(t.split("存到词书")[0] ?? "");
  });
  console.log("  试词:", word, "释义已出:", cardOk);
  if (!cardOk) {
    await page.keyboard.press("Escape");
    await sleep(600);
  }
}
await page.screenshot({ path: path.join(OUT, "10-wordcard.png") });
console.log("✓ 10-wordcard.png");

/* 关掉词卡，展开一道题的解析——「问 AI / 笔记」按钮在解析区内，
   不展开解析就找不到入口。 */
await page.keyboard.press("Escape");
await sleep(1000);
const expanded = await page.evaluate(() => {
  const btn = [...document.querySelectorAll("button")].find(
    (b) => (b.textContent ?? "").trim() === "看解析",
  );
  if (!btn) return false;
  btn.scrollIntoView({ block: "center" });
  btn.click();
  return true;
});
await sleep(2500);
const opened = await page.evaluate(() => {
  const btn = [...document.querySelectorAll("button")].find((b) =>
    (b.textContent ?? "").includes("问 AI"),
  );
  if (!btn) return false;
  btn.scrollIntoView({ block: "center" });
  btn.click();
  return true;
});
await sleep(2500);
const asked = await page.evaluate(() => {
  const btn = [...document.querySelectorAll("aside button")].find(
    (b) => (b.textContent ?? "").trim().length > 4 && !(b.textContent ?? "").includes("✕"),
  );
  if (!btn) return false;
  btn.click();
  return btn.textContent.trim();
});
console.log("展开解析:", expanded, "AI 抽屉:", opened, "提问:", asked);
await sleep(16_000);
await page.screenshot({ path: path.join(OUT, "11-ai.png") });
console.log("✓ 11-ai.png");

await browser.close();
console.log("完成，输出目录", OUT);
