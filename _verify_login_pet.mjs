/**
 * 登录 / 注册页主动向导验收。
 *
 * 断言的核心不是「代码里有这段」，而是这些**行为**真的发生了：
 *   1. 进登录页 1.2 秒后主动出现向导条，文案是登录那一屏的
 *   2. 向导条不展开面板（不能一上来就把对话摊开）
 *   3. 关键：向导条**不遮住任何输入框和提交按钮** —— 这条是重点。
 *      上一版做成浮在球旁边的气泡，几何上必然盖住密码框右半截
 *      （表单列右边界 1166、球左边界 1202，中间只有 36px），
 *      当时的断言只查了提交按钮，恰好漏掉输入框，于是「11/12 通过」误报了。
 *   4. 切到「注册」页签，文案跟着换成注册的
 *   5. 点「想细问」能进对话，开场白是登录引导
 *   6. 用过之后再回登录页，不再主动出现（不骚扰老用户）
 *   7. 非登录页不出现
 *   8. 点关闭能收起，且收起后本会话不再出现
 *   9. 移动端不遮输入框
 */
import puppeteer from "puppeteer-core";

const BASE = process.env.BASE ?? "http://127.0.0.1:3620";
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const results = [];
const check = (name, pass, detail = "") => {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

/** 向导条与页面上所有输入框 / 提交按钮是否相交 */
const overlapProbe = () => {
  const g = document.querySelector(".pet-guide");
  if (!g) return { hasGuide: false };
  const gr = g.getBoundingClientRect();
  const hits = [];
  for (const el of [
    ...document.querySelectorAll("input"),
    ...[...document.querySelectorAll("button")].filter((b) => b.type === "submit"),
  ]) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    const overlap = !(gr.right <= r.left || gr.left >= r.right || gr.bottom <= r.top || gr.top >= r.bottom);
    if (overlap) hits.push(el.getAttribute("placeholder") || el.textContent?.trim().slice(0, 12) || el.tagName);
  }
  return {
    hasGuide: true,
    hits,
    guide: {
      l: Math.round(gr.left),
      r: Math.round(gr.right),
      t: Math.round(gr.top),
      b: Math.round(gr.bottom),
    },
    inViewport: gr.left >= 0 && gr.right <= window.innerWidth,
  };
};

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 860 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));

  /* ---- 1) 登录页：等主动向导条 ---- */
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle2", timeout: 90000 });
  await sleep(2200);

  const guide1 = await page.$(".pet-guide");
  check("登录页主动出现向导条", Boolean(guide1));

  const text1 = guide1 ? await page.$eval(".pet-guide-text", (el) => el.textContent.trim()) : "";
  check("向导文案是登录引导", /邮箱或手机号都能登|密码忘了/.test(text1), text1);

  const panelOpen = await page.$(".pet-panel");
  check("向导条不展开面板", panelOpen === null);

  /* ---- 2) 关键：不遮任何输入框 / 提交按钮 ---- */
  const geo = await page.evaluate(overlapProbe);
  check("向导条不遮任何输入框或提交按钮", geo.hasGuide && geo.hits.length === 0, `相交元素：${JSON.stringify(geo.hits)}`);
  check("向导条不溢出视口", geo.inViewport, JSON.stringify(geo.guide));

  /* ---- 3) 切到注册页签，文案跟着换 ----
     页签栏已撤掉（改为底部「立即注册」链），选路语义没变，这里跟着换断言。
     找不到按钮就直接判失败，别让 ?.click() 静默跳过又报「文案没变」。 */
  const switched = await page.evaluate(() => {
    const btn = [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "立即注册");
    if (!btn) return false;
    btn.click();
    return true;
  });
  check("能切到注册视图", switched);
  await sleep(900);

  const text2 = await page.$eval(".pet-guide-text", (el) => el.textContent.trim()).catch(() => "");
  check("切到注册页签后文案换成注册的", /三十秒|昵称/.test(text2), text2);

  const geo2 = await page.evaluate(overlapProbe);
  check("注册页签下也不遮输入框", geo2.hasGuide && geo2.hits.length === 0, `相交：${JSON.stringify(geo2.hits)}`);

  /* ---- 4) 点「想细问」进对话，开场白是注册引导 ---- */
  await page.click(".pet-guide-ask");
  await sleep(900);

  const opened = await page.$(".pet-panel");
  check("点「想细问」展开面板", Boolean(opened));

  const welcome = await page
    .$eval(".pet-bubble-assistant .pet-text", (el) => el.textContent.trim())
    .catch(() => "");
  check("开场白是注册引导", /昵称可以留空|三十秒/.test(welcome), welcome.slice(0, 50));

  /* ---- 5) 非登录页不出现 ---- */
  await page.goto(`${BASE}/papers`, { waitUntil: "networkidle2", timeout: 90000 });
  await sleep(2200);
  check("非登录页不出现向导条", (await page.$(".pet-guide")) === null);

  /* ---- 6) 用过后回登录页不再主动出现 ---- */
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle2", timeout: 90000 });
  await sleep(2400);
  check("已用过的用户回登录页不再出现", (await page.$(".pet-guide")) === null);

  /* ---- 7) 移动端不遮输入框 ---- */
  const m = await browser.newPage();
  await m.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await m.goto(`${BASE}/login`, { waitUntil: "networkidle2", timeout: 90000 });
  await sleep(2200);

  const mGeo = await m.evaluate(overlapProbe);
  check("移动端向导条不遮输入框", mGeo.hasGuide && mGeo.hits.length === 0, `相交：${JSON.stringify(mGeo.hits)}`);
  check("移动端向导条在屏内", mGeo.hasGuide && mGeo.inViewport, JSON.stringify(mGeo.guide));

  /* ---- 8) 点关闭能收起 ---- */
  await m.click(".pet-guide-close");
  await sleep(400);
  check("点关闭能收起向导条", (await m.$(".pet-guide")) === null);

  /* ---- 9) 收起后本会话不再出现（同一次浏览内） ---- */
  await m.reload({ waitUntil: "networkidle2", timeout: 90000 });
  await sleep(2400);
  check("收起后刷新不再出现", (await m.$(".pet-guide")) === null);

  check("无 JS 报错", errors.length === 0, errors.slice(0, 2).join(" | "));

  const failed = results.filter((r) => !r.pass);
  console.log(`\n结果：${results.length - failed.length}/${results.length} 通过`);
  process.exit(failed.length === 0 ? 0 : 1);
} finally {
  await browser.close().catch(() => {});
}