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

/**
 * 预写「已选星宠」标记（pet:id，见 pet-assistant.tsx KEY_PET_ID）。
 * 必须在任何页面脚本之前落盘：星宠小店只在 localStorage 无记录时自动弹，
 * 事后点关闭容易撞上 React 未水合，点了没反应，每页都会重新弹一次。
 */
await page.evaluateOnNewDocument(() => {
  try {
    localStorage.setItem("pet:id", "tuantuan");
  } catch {}
});

/**
 * 等两种启动画面都退场：
 *   1. server.cjs 冷启动 holding page —— 带 #secs「已等 N 秒」，轮询 /__boot 后 location.replace；
 *   2. 客户端 BootSplash —— [data-boot-splash]，约 1 秒后卸载。
 * 上一版只等第 2 个，撞上 holding page 时它根本不在 DOM 里，被误判为已退场。
 */
const waitSplash = async (ms = 60_000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try {
      const gone = await page.evaluate(
        () => !document.getElementById("secs") && !document.querySelector("[data-boot-splash]"),
      );
      if (gone) return true;
    } catch {
      /* 登录成功会触发整页导航，evaluate 撞上旧上下文销毁属正常，下一轮再查 */
    }
    await sleep(800);
  }
  return false;
};

/* 登录：点「学生视角」一键登录，不碰密码框 */
await page.goto(url("/login"), { waitUntil: "domcontentloaded", timeout: 90_000 });
await waitSplash(60_000);
/**
 * DemoLogin 的按钮在页面挂载完成前是 disabled（点了没反应），
 * 必须等到按钮可点再点——上一版盲 click 命中禁用态，登录静默失败。
 */
await page.waitForFunction(
  () => {
    const btn = [...document.querySelectorAll("button")].find((b) =>
      (b.textContent ?? "").includes("学生视角"),
    );
    return !!btn && !btn.disabled;
  },
  { timeout: 120_000 },
);
await page.evaluate(() => {
  const btn = [...document.querySelectorAll("button")].find(
    (b) => (b.textContent ?? "").includes("学生视角") && !b.disabled,
  );
  if (btn) btn.click();
});
await page
  .waitForFunction(() => !location.pathname.startsWith("/login"), { timeout: 30_000 })
  .catch(() => {});
/* 兜底：一键登录没进去就走表单（demo@cet.local / demo1234） */
if (await page.evaluate(() => location.pathname.startsWith("/login"))) {
  console.log("一键登录未生效，改走表单登录");
  await page.type('input[type="email"], input[name="email"], input[placeholder*="example"]', "demo@cet.local", { delay: 20 });
  await page.type('input[type="password"]', "demo1234", { delay: 20 });
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll("button")].find(
      (b) => (b.textContent ?? "").trim() === "登录" && !b.disabled,
    );
    if (btn) btn.click();
  });
  await page.waitForFunction(() => !location.pathname.startsWith("/login"), { timeout: 60_000 });
}
await sleep(2500);
await waitSplash(30_000);

/* 关掉「星宠小店」选宠弹窗（首次进站会自动弹） */
const closedPet = await page.evaluate(() => {
  const btn = document.querySelector(".pet-shop-close")
    || [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") || "").includes("关闭"));
  if (btn) {
    btn.click();
    return true;
  }
  return false;
});
if (closedPet) await sleep(1200);
console.log("登录后:", page.url(), "关星宠弹窗:", closedPet);

const shot = async (name, p, wait = 3500) => {
  await page.goto(url(p), { waitUntil: "domcontentloaded", timeout: 90_000 });
  await waitSplash(45_000);
  await sleep(wait);
  /* 每页都可能弹星宠小店，随手关掉 */
  await page.evaluate(() => {
    const btn = document.querySelector(".pet-shop-close");
    if (btn) btn.click();
  });
  await sleep(400);
  const file = path.join(OUT, `${name}.png`);
  await page.screenshot({ path: file });
  console.log(`✓ ${name}.png`);
};

/* SKIP_TO=practice 时跳过独立页面，只重抓练习页三张（09/10/11），省 2 分钟 */
const SKIP_TO = process.env.SKIP_TO || "";
if (SKIP_TO !== "practice") {
  await shot("01-home", "/", 4500);
  await shot("07-study", "/study", 3000);
  await shot("02-vocab", "/vocab", 3500);
  await shot("03-arcade", "/arcade", 3000);
  await shot("06-create", "/create", 4000);
  await shot("08-solve", "/solve/photo", 3000);
  await shot("05-mistakes", "/mistakes", 4000);
  await shot("04-leaderboard", "/leaderboard", 3000);
}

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

/* 选词填空那栏没有「问 AI / 笔记」工具条，切到仔细阅读一才是典型双栏场景 */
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
  /* 未交卷时按钮叫「直接看解析」，交卷后叫「看解析」；排除「收起解析」 */
  const btn = [...document.querySelectorAll("button")].find(
    (b) => (b.textContent ?? "").includes("看解析") && !(b.textContent ?? "").includes("收起"),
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
