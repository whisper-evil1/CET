/**
 * 糯米验收：宠物是不是真的能用，而不是只有一个可爱图标。
 *
 * 每条都不接受「大概渲染出来了」——要能读出具体内容才算过。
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

const ctx = await browser.createBrowserContext();
const page = await ctx.newPage();
await page.setViewport({ width: 1440, height: 950 });

const errs = [];
page.on("console", (m) => {
  if (m.type() === "error") errs.push(m.text());
});
page.on("pageerror", (e) => errs.push("pageerror: " + e.message));

// ---- 登录（宠物需要登录态才能拿到学习数据）----
await page.goto(BASE + "/login", { waitUntil: "networkidle2", timeout: 40000 });
await sleep(400);
await page.type('input[name="email"]', "demo@cet.local", { delay: 5 });
await page.type('input[name="password"]', "demo1234", { delay: 5 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "networkidle2", timeout: 25000 }).catch(() => null),
  page.evaluate(() => document.querySelector("form")?.requestSubmit()),
]);
await sleep(1600);
check("登录成功", (await page.evaluate(() => location.pathname)) === "/", await page.evaluate(() => location.pathname));

// ---- 1. 悬浮球在，且不自动弹面板 ----
const launcher = await page.$(".pet-launcher");
check("首页出现宠物悬浮球", Boolean(launcher));
const panelBefore = await page.$(".pet-panel");
check("不自动弹面板", !panelBefore);

// 位置检查：右下角，且不与签到入口重叠
const box = await launcher.evaluate((el) => {
  const r = el.getBoundingClientRect();
  const chip = document.querySelector(".signin-chip");
  const c = chip ? chip.getBoundingClientRect() : null;
  return {
    right: window.innerWidth - r.right,
    bottom: window.innerHeight - r.bottom,
    overlap: c ? !(r.right < c.left || r.left > c.right || r.bottom < c.top || r.top > c.bottom) : false,
  };
});
check("悬浮球在右下角", box.right < 60 && box.bottom < 160, `右 ${Math.round(box.right)} / 下 ${Math.round(box.bottom)}`);
check("不与签到入口重叠", !box.overlap);

// ---- 2. 点开面板 ----
await launcher.click();
await sleep(500);
const panelOpen = await page.$(".pet-panel");
check("点击可展开面板", Boolean(panelOpen));
const welcome = await page.evaluate(() => document.querySelector(".pet-text")?.textContent ?? "");
check("开场面有自我介绍", welcome.includes("糯米"), welcome.slice(0, 30));

// ---- 3. 快捷入口 ----
const chips = await page.evaluate(() =>
  [...document.querySelectorAll(".pet-chip")].map((c) => c.textContent?.trim()),
);
check("首轮有快捷入口", chips.length >= 4, chips.join(" / "));

// ---- 4. 查词（走词典接口，不是模型编）----
/**
 * 发一句话并等它答完。
 *
 * 判据不是「打字点消失」—— 打字点在首字到达时就被 React 摘掉了，
 * 那之后正文还在继续追加，按打字点判会抓到半截（实测讲句只抓到 38 字，实际 220 字）。
 * 改成「正文长度连续两轮不变」才算完。
 */
async function ask(text, waitMs = 30000) {
  const ok = await page.evaluate((t) => {
    const input = document.querySelector(".pet-input");
    if (!input) return false;
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    setter.call(input, t);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    const form = input.closest("form");
    if (!form) return false;
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    return true;
  }, text);
  if (!ok) throw new Error("输入框不可用（面板可能已关闭）");

  const read = () =>
    page.evaluate(() => {
      const bubbles = [...document.querySelectorAll(".pet-bubble-assistant")];
      const b = bubbles[bubbles.length - 1];
      if (!b) return null;
      return {
        busy: Boolean(b.querySelector(".pet-typing")),
        word: b.querySelector(".pet-word-name")?.textContent ?? null,
        defs: [...b.querySelectorAll(".pet-word-defs li")].map((li) => li.textContent?.trim() ?? ""),
        text: b.querySelector(".pet-text")?.textContent ?? "",
        go: b.querySelector(".pet-go")?.textContent?.trim() ?? null,
      };
    });

  const begun = Date.now();
  let prevLen = -1;
  let stable = 0;
  let snap = null;
  while (Date.now() - begun < waitMs) {
    await sleep(600);
    snap = await read();
    if (!snap) continue;
    if (snap.word) {
      // 词卡是结构化一次到位的，拿到就算完
      if (!snap.busy) return snap;
      continue;
    }
    const len = snap.text.length;
    if (len > 0 && len === prevLen) {
      stable += 1;
      if (stable >= 2 && !snap.busy) return snap;
    } else {
      stable = 0;
    }
    prevLen = len;
  }
  return snap;
}

const w = await ask("ubiquitous", 30000);
check("查词返回词卡", Boolean(w?.word), w?.word ?? "无");
check("词卡有音标与中文释义", Boolean(w?.defs?.length), (w?.defs ?? []).join(" / ").slice(0, 60));

// ---- 5. 讲句 ----
const s = await ask("The researchers argue that the policy, however well-intentioned, fails to address the root cause.", 50000);
const sentText = s?.text ?? "";
check("讲句有内容", sentText.length > 80, `长度 ${sentText.length}`);
check("讲句给出中文意思", /主干|意思|难点/.test(sentText), sentText.slice(0, 50).replace(/\n/g, " "));
check("讲句不残留动作标记", !sentText.includes("[[go:"));

// ---- 6. 站内向导：问位置应给跳转按钮 ----
const nav = await ask("生词本在哪", 40000);
check("问位置给出跳转按钮", Boolean(nav?.go), nav?.go ?? "无");
check("跳转按钮文案指向生词本", (nav?.go ?? "").includes("生词本"), nav?.go ?? "无");

// 点按钮真的跳
if (nav?.go) {
  await page.evaluate(() => {
    const bubbles = [...document.querySelectorAll(".pet-bubble-assistant")];
    bubbles[bubbles.length - 1]?.querySelector(".pet-go")?.click();
  });
  await sleep(2200);
  const landed = await page.evaluate(() => location.pathname);
  check("跳转按钮真的到了目标页", landed === "/vocab", landed);
  const stillOpen = await page.$(".pet-panel");
  check("跳转后面板自动收起", !stillOpen);
}

// ---- 7. 学习数据：问「学得怎么样」应引用真实数字 ----
await sleep(600);
const panelGone = !(await page.$(".pet-panel"));
if (panelGone) {
  await page.click(".pet-launcher");
  await sleep(600);
}
const stat = await ask("我最近学得怎么样", 45000);
const statText = stat?.text ?? "";
check("学习情况有回答", statText.length > 20, `长度 ${statText.length}`);
check("引用了真实数据（出现数字）", /\d/.test(statText), statText.slice(0, 70).replace(/\n/g, " "));

// ---- 8. 无关问题也该正常回 ----
const off = await ask("今天天气怎么样", 35000);
check("无关问题也有回应而非报错", (off?.text ?? "").length > 5, (off?.text ?? "").slice(0, 40));

// ---- 9. 控制台无错误 ----
const realErrs = errs.filter((e) => !/favicon|400|403|Failed to load resource/i.test(e));
check("无控制台错误", realErrs.length === 0, realErrs.slice(0, 2).join(" | "));

// ---- 10. 移动端不溢出 ----
const mctx = await browser.createBrowserContext();
const mp = await mctx.newPage();
await mp.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
await mp.goto(BASE + "/login", { waitUntil: "networkidle2", timeout: 40000 });
await sleep(400);
await mp.type('input[name="email"]', "demo@cet.local", { delay: 5 });
await mp.type('input[name="password"]', "demo1234", { delay: 5 });
await Promise.all([
  mp.waitForNavigation({ waitUntil: "networkidle2", timeout: 25000 }).catch(() => null),
  mp.evaluate(() => document.querySelector("form")?.requestSubmit()),
]);
await sleep(1600);
await mp.click(".pet-launcher");
await sleep(600);
const mob = await mp.evaluate(() => {
  const panel = document.querySelector(".pet-panel");
  if (!panel) return { ok: false, reason: "面板没出现" };
  const r = panel.getBoundingClientRect();
  return {
    ok: r.left >= 0 && r.right <= window.innerWidth + 1,
    left: Math.round(r.left),
    right: Math.round(r.right),
    vw: window.innerWidth,
    overflowX: document.documentElement.scrollWidth > window.innerWidth,
  };
});
check("移动端面板不溢出", mob.ok && !mob.overflowX, JSON.stringify(mob));
await mp.screenshot({ path: "_pet_mobile.png" });

await page.screenshot({ path: "_pet_desktop.png" });
await browser.close();

const failed = results.filter((r) => !r.p);
console.log(`\n通过 ${results.length - failed.length} / ${results.length}`);
if (failed.length) console.log("未通过：\n" + failed.map((f) => `  - ${f.n} ${f.d ?? ""}`).join("\n"));
process.exit(failed.length ? 1 : 0);