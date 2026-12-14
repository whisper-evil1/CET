/**
 * 视觉与布局的定点复核（补充 _verify_pet.mjs 的功能验收）。
 * 这里只关心「看不见但会硌到人」的东西：面板高度、列表可滚、球与底栏间距、拖动后面板跟随。
 */
import puppeteer from "puppeteer-core";

const BASE = "http://127.0.0.1:3000";
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const results = [];
const check = (n, p, d) => {
  results.push({ n, p, d });
  console.log(`${p ? "✓" : "✗"} ${n}${d ? ` —— ${d}` : ""}`);
};

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

async function login(page) {
  await page.goto(BASE + "/login", { waitUntil: "networkidle2", timeout: 40000 });
  await sleep(500);
  await page.type('input[name="email"]', "demo@cet.local", { delay: 5 });
  await page.type('input[name="password"]', "demo1234", { delay: 5 });
  await Promise.all([
    page.waitForNavigation({ waitUntil: "networkidle2", timeout: 25000 }).catch(() => null),
    page.evaluate(() => document.querySelector("form")?.requestSubmit()),
  ]);
  await sleep(1500);
}

// ================= 桌面端 =================
const ctx = await browser.createBrowserContext();
const page = await ctx.newPage();
await page.setViewport({ width: 1440, height: 950 });
await login(page);
await page.goto(BASE + "/vocab", { waitUntil: "networkidle2", timeout: 40000 });
await sleep(1600);

// 球与底部操作条的间距
const gap = await page.evaluate(() => {
  const ball = document.querySelector(".pet-launcher").getBoundingClientRect();
  const bars = [...document.querySelectorAll("div,nav,footer")]
    .filter((el) => getComputedStyle(el).position === "fixed")
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.width > 300 && r.bottom > window.innerHeight - 120);
  const bar = bars[0];
  return { gap: bar ? Math.round(bar.top - ball.bottom) : null, ballBottom: Math.round(ball.bottom) };
});
check("球与底栏留有呼吸间距（≥8px）", gap.gap !== null && gap.gap >= 8, `间距 ${gap.gap}px`);

await page.click(".pet-launcher");
await sleep(700);

// 面板高度与列表可滚性
const box = await page.evaluate(() => {
  const panel = document.querySelector(".pet-panel");
  const list = document.querySelector(".pet-list");
  const pr = panel.getBoundingClientRect();
  return {
    h: Math.round(pr.height),
    withinViewport: pr.top >= 0 && pr.bottom <= window.innerHeight,
    listH: Math.round(list.clientHeight),
    listScrollable: list.scrollHeight > list.clientHeight,
    // 输入框必须完整在面板内（不能被挤出或被裁）
    inputInside: (() => {
      const row = document.querySelector(".pet-input-row").getBoundingClientRect();
      return row.bottom <= pr.bottom + 1 && row.top >= pr.top;
    })(),
    sendVisible: (() => {
      const s = document.querySelector(".pet-send").getBoundingClientRect();
      const row = document.querySelector(".pet-input-row").getBoundingClientRect();
      return s.right <= row.right + 1 && s.left >= row.left;
    })(),
  };
});
check("面板高度确定（≈480）", box.h >= 400 && box.h <= 500, `${box.h}px`);
check("面板完整落在视口内", box.withinViewport, JSON.stringify(box));
check("消息列表有可用高度（≥200）", box.listH >= 200, `${box.listH}px / 可滚 ${box.listScrollable}`);
check("输入框在面板内且发送键可见", box.inputInside && box.sendVisible, JSON.stringify({ i: box.inputInside, s: box.sendVisible }));

// 连问几轮，确认列表真的滚起来
for (const q of ["生词本在哪", "错题本在哪", "学习数据在哪"]) {
  await page.evaluate((t) => {
    const i = document.querySelector(".pet-input");
    const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    set.call(i, t);
    i.dispatchEvent(new Event("input", { bubbles: true }));
    i.closest("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  }, q);
  await sleep(6000);
}
const scrolled = await page.evaluate(() => {
  const list = document.querySelector(".pet-list");
  return {
    scrollable: list.scrollHeight > list.clientHeight + 4,
    // 是否已自动贴底（新消息进来应该自动滚到底）
    atBottom: list.scrollHeight - list.scrollTop - list.clientHeight < 30,
  };
});
check("消息多时列表可滚动", scrolled.scrollable);
check("新消息自动贴底", scrolled.atBottom);

await page.screenshot({ path: "_pet_desktop2.png" });

// ---- 拖动：球移动到别处，面板应跟着走 ----
const before = await page.evaluate(() => {
  const r = document.querySelector(".pet-panel").getBoundingClientRect();
  const b = document.querySelector(".pet-launcher").getBoundingClientRect();
  return { left: Math.round(r.left), top: Math.round(r.top), ball: { left: Math.round(b.left), top: Math.round(b.top) } };
});
const beforeBall = before.ball;

const ball = await page.$(".pet-launcher");
const bb = await ball.boundingBox();
await page.mouse.move(bb.x + 30, bb.y + 30);
await page.mouse.down();
// 分步移动，触发 pointermove 的位移阈值
for (let i = 1; i <= 8; i += 1) {
  await page.mouse.move(bb.x + 30 - i * 100, bb.y + 30 - i * 35);
  await sleep(30);
}
await page.mouse.up();
await sleep(800);

const after = await page.evaluate(() => {
  const ball = document.querySelector(".pet-launcher").getBoundingClientRect();
  const panel = document.querySelector(".pet-panel");
  const pr = panel ? panel.getBoundingClientRect() : null;
  return {
    ball: { l: Math.round(ball.left), t: Math.round(ball.top) },
    panel: pr ? { l: Math.round(pr.left), t: Math.round(pr.top), b: Math.round(pr.bottom) } : null,
    open: Boolean(panel),
    overflow: pr ? pr.left < 0 || pr.right > window.innerWidth || pr.top < 0 : false,
  };
});
check("球被拖动（位置变了）", after.ball.l < beforeBall.left - 100 || after.ball.t < beforeBall.top - 100,
  `(${beforeBall.left},${beforeBall.top}) → (${after.ball.l},${after.ball.t})`);
check("拖动不会误触发开关面板", after.open, after.open ? "面板仍打开" : "面板被误关");
/* 对齐关系的判据不能用「位移相同」—— 球越过屏幕中线时面板会从右对齐翻成左对齐，
   位移必然不同。真正该验的是：球在哪半边，面板就贴哪条边。 */
check(
  "面板贴着球那一侧展开",
  after.panel && Math.abs(after.panel.l - after.ball.l) < 6,
  `球左 ${after.ball.l} / 面板左 ${after.panel?.l}`,
);
check("面板不出视口", !after.overflow, JSON.stringify(after.panel));

await page.screenshot({ path: "_pet_drag.png" });

// ================= 移动端 =================
const mctx = await browser.createBrowserContext();
const mp = await mctx.newPage();
await mp.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
await login(mp);
await mp.click(".pet-launcher");
await sleep(800);

const mob = await mp.evaluate(() => {
  const panel = document.querySelector(".pet-panel");
  const list = document.querySelector(".pet-list");
  const pr = panel.getBoundingClientRect();
  return {
    h: Math.round(pr.height),
    listH: Math.round(list.clientHeight),
    inViewport: pr.top >= 0 && pr.bottom <= window.innerHeight + 1,
    noXOverflow: document.documentElement.scrollWidth <= window.innerWidth,
    inputFont: getComputedStyle(document.querySelector(".pet-input")).fontSize,
  };
});
check("移动端面板高度合理（≥280）", mob.h >= 280, `${mob.h}px`);
check("移动端列表有可用高度（≥140）", mob.listH >= 140, `${mob.listH}px`);
check("移动端不溢出、在视口内", mob.inViewport && mob.noXOverflow, JSON.stringify(mob));
check("移动端输入框字号 ≥16px（防 iOS 放大）", parseFloat(mob.inputFont) >= 16, mob.inputFont);

await mp.screenshot({ path: "_pet_mobile2.png" });

await browser.close();
const failed = results.filter((r) => !r.p);
console.log(`\n通过 ${results.length - failed.length} / ${results.length}`);
if (failed.length) console.log("未通过：\n" + failed.map((f) => `  - ${f.n} ${f.d ?? ""}`).join("\n"));
process.exit(failed.length ? 1 : 0);