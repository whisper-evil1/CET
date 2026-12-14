/**
 * 糯米云端通道验收。
 *
 * 为什么单独写这个：本地因为 .env 里配了 AI_API_KEY，服务端兜底也能答，
 * 于是「宠物能用」这个结论在本地永远成立，看不出线上会怎样。
 * 线上没有 .env，唯一能答的通道是浏览器直连云模型。
 * 所以这里只认一件事：**答案是不是从云端来的**（用 X-Pet-Cloud 标记 + 网络层验证）。
 *
 * 检查项：
 *   1. 云 Auth 会话能否在登录后建立（这是云模型的前置条件）
 *   2. /api/pet/context 是否返回提示词
 *   3. 对话是否真的调到了云模型（拦截请求，看有没有打云 endpoint）
 *   4. 服务端兜底接口是否还能独立工作（双保险）
 */
import puppeteer from "puppeteer-core";

const BASE = process.env.PET_BASE || "http://127.0.0.1:3200";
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
page.on("pageerror", (e) => errs.push("pageerror: " + e.message));

/** 记录所有打到云服务的请求，用来证明「答案确实来自云端」 */
const cloudHits = [];
page.on("response", async (res) => {
  const u = res.url();
  if (u.includes("app.workbuddy.host")) {
    cloudHits.push({ url: u, status: res.status() });
  }
});

// ---- 登录 ----
await page.goto(BASE + "/login", { waitUntil: "networkidle2", timeout: 60000 });
await sleep(600);
await page.type('input[name="email"]', "demo@cet.local", { delay: 5 });
await page.type('input[name="password"]', "demo1234", { delay: 5 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "networkidle2", timeout: 30000 }).catch(() => null),
  page.evaluate(() => document.querySelector("form")?.requestSubmit()),
]);
await sleep(2500);
const path1 = await page.evaluate(() => location.pathname);
check("登录成功", path1 === "/", path1);

// ---- 云会话是否建立 ----

// 云身份的存储键是 `workbuddy-cloud.session.*`（见 SDK 的 SessionStore）。
// 有它才谈得上云端会话；没有的话模型调用会稳定返回 login_required。
const tokenInfo = await page.evaluate(() => {
  const found = [];
  for (const store of [localStorage, sessionStorage]) {
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i) || "";
      if (k.startsWith("workbuddy-cloud.session")) {
        found.push({ key: k, len: (store.getItem(k) || "").length });
      }
    }
  }
  return found;
});
check("浏览器侧存在云会话", tokenInfo.length > 0, JSON.stringify(tokenInfo).slice(0, 160));

// ---- /api/pet/context ----
const ctxRes = await page.evaluate(async () => {
  const res = await fetch("/api/pet/context", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind: "dialog", path: "/" }),
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, len: json?.data?.systemPrompt?.length ?? 0, head: (json?.data?.systemPrompt ?? "").slice(0, 40) };
});
check("/api/pet/context 返回提示词", ctxRes.status === 200 && ctxRes.len > 500, `status=${ctxRes.status} len=${ctxRes.len}`);
check("提示词含站内地图", ctxRes.head.includes("糯米"), ctxRes.head);

// ---- 真实提问：从面板发一句 ----
cloudHits.length = 0;

await page.evaluate(() => document.querySelector(".pet-launcher")?.click());
await sleep(600);

async function ask(text, waitMs = 45000) {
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
  if (!ok) throw new Error("输入框不可用");

  const read = () =>
    page.evaluate(() => {
      const bubbles = [...document.querySelectorAll(".pet-bubble-assistant")];
      const b = bubbles[bubbles.length - 1];
      if (!b) return null;
      return {
        busy: Boolean(b.querySelector(".pet-typing")),
        text: b.querySelector(".pet-text")?.textContent ?? "",
        failed: b.classList.contains("pet-bubble-failed"),
        go: b.querySelector(".pet-go")?.textContent ?? null,
      };
    });

  let last = "";
  let stable = 0;
  const t0 = Date.now();
  while (Date.now() - t0 < waitMs) {
    await sleep(700);
    const s = await read();
    if (!s) continue;
    if (s.text === last && s.text.length > 0 && !s.busy) {
      stable++;
      if (stable >= 2) return s;
    } else {
      stable = 0;
      last = s.text;
    }
  }
  return await read();
}

const a1 = await ask("生词本在哪");
check("问「生词本在哪」有回答", Boolean(a1?.text && a1.text.length > 4), (a1?.text ?? "").slice(0, 80));
check("没有落到「没接上模型」", !(a1?.text ?? "").includes("没接上模型"), (a1?.text ?? "").slice(0, 60));
check("给出了跳转按钮", Boolean(a1?.go), a1?.go ?? "无");

// 关键：这一轮到底打了哪些云接口、状态码是什么
await sleep(500);
const chatHits = cloudHits.filter((h) => /chat\/completions|\/llm\//.test(h.url));
const okHits = chatHits.filter((h) => h.status === 200);
check("确实调用了云模型接口", okHits.length > 0, chatHits.map((h) => `${h.status}`).join(",") || "无");

const a2 = await ask("I wonder whether the plan will work out in the end.");
check("讲句有回答", Boolean(a2?.text && a2.text.length > 20), (a2?.text ?? "").slice(0, 80));
check("讲句含固定结构", /整句意思|主干|难点/.test(a2?.text ?? ""), (a2?.text ?? "").slice(0, 60));

// ---- 服务端兜底仍然可用 ----
const fallback = await page.evaluate(async () => {
  const res = await fetch("/api/pet/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages: [{ role: "user", content: "在吗" }], path: "/" }),
  });
  const ct = res.headers.get("content-type") ?? "";
  if (ct.includes("json")) {
    const j = await res.json().catch(() => null);
    return { ok: false, msg: j?.message ?? "json 响应" };
  }
  const txt = await res.text();
  return { ok: res.ok, len: txt.length, head: txt.slice(0, 60) };
});
check("服务端兜底接口可用", fallback.ok && fallback.len > 0, `len=${fallback.len ?? 0} ${fallback.head ?? fallback.msg ?? ""}`);

check("无 JS 运行时报错", errs.length === 0, errs.slice(0, 2).join(" | "));

await browser.close();

const pass = results.filter((r) => r.p).length;
console.log(`\n===== ${pass}/${results.length} =====`);
process.exit(pass === results.length ? 0 : 1);