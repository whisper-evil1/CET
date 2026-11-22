/**
 * 「问 AI」抽屉在云模型不可用时的呈现验收。
 *
 * 这一轮的改动全在降级路径上，而它只在「云模型拿不到」时才会出现，
 * 光看接口返回不够——标签、提示块、回答排版、横向溢出都得在真浏览器里看。
 *
 * 断言：
 *   1. 抽屉顶部标签是「内置讲解」，不再出现「演示模式（云模型未就绪）」
 *   2. 首次打开时给出云会话缺失的原因与「用邮箱验证码登录一次」入口
 *   3. 提问后回答是定位到原文的具体内容，不是通用答题步骤
 *   4. 1280 / 390 两档都没有横向溢出
 *
 * 用法：BASE_URL=http://127.0.0.1:3097 node scripts/check-ai-drawer.mjs
 */
import puppeteer from "puppeteer-core";
import { loginViaUi } from "./lib/login.mjs";

const BASE = (process.env.BASE_URL || "http://127.0.0.1:3097").replace(/\/$/, "");
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const PAPER = process.env.PAPER_ID || "cet4-2026-06-s1";

const ACCOUNT = {
  email: process.env.DEMO_EMAIL || "demo@cet.local",
  pwd: process.env.DEMO_PASSWORD || "demo1234",
};

const pass = [];
const fail = [];
const rec = (name, ok, detail = "") => {
  (ok ? pass : fail).push(name);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * 接口登录后把 session cookie 注入浏览器。
 *
 * 不用 UI 登录（lib/login.mjs）是因为这里要验的是抽屉，不是登录页；
 * hydration 抢输入那次失败会把整轮断言带偏，排查成本远高于换一条更稳的路。
 */
async function sessionCookies() {
  const csrfRes = await fetch(`${BASE}/api/auth/csrf`);
  const csrfCookies = csrfRes.headers.getSetCookie();
  const { csrfToken } = await csrfRes.json();

  const body = new URLSearchParams({
    csrfToken,
    email: ACCOUNT.email,
    password: ACCOUNT.pwd,
    json: "true",
  });

  const loginRes = await fetch(`${BASE}/api/auth/callback/credentials`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      cookie: csrfCookies.map((c) => c.split(";")[0]).join("; "),
    },
    body,
    redirect: "manual",
  });

  const all = [...csrfCookies, ...(loginRes.headers.getSetCookie() ?? [])];
  const parsed = [];
  for (const raw of all) {
    const [pair] = raw.split(";");
    const idx = pair.indexOf("=");
    if (idx <= 0) continue;
    parsed.push({ name: pair.slice(0, idx), value: pair.slice(idx + 1) });
  }
  return parsed;
}

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 900 });

try {
  const cookies = await sessionCookies();
  // __Host- / __Secure- 前缀的 cookie 必须带 secure 和 path=/，否则 CDP 直接判字段非法
  await page.setCookie(
    ...cookies.map((c) => ({ name: c.name, value: c.value, url: BASE, path: "/", secure: true })),
  );
  rec("接口登录并注入会话", cookies.length > 0, `${cookies.length} 个 cookie`);

  await page.goto(`${BASE}/practice/${PAPER}`, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await sleep(1800);

  if (page.url().includes("/login")) {
    throw new Error(`带 cookie 仍被挡回登录页：${page.url()}`);
  }
  rec("进入刷题页", page.url().includes("/practice"));

  /**
   * 先切到「仔细阅读一」。
   *
   * 试卷默认停在选词填空，那一屏是整篇填空，底部没有「问 AI」——
   * 抽屉只挂在逐题作答的 question-pane 上。
   */
  const switched = await page.evaluate(() => {
    const tab = [...document.querySelectorAll("button")].find(
      (b) => (b.textContent || "").trim() === "仔细阅读一",
    );
    if (!tab) return false;
    tab.click();
    return true;
  });
  rec("切换到逐题作答的题型", switched);
  await sleep(2000);

  /**
   * 「问 AI」只在解析展开后出现（按钮和解析面板同属一个条件块）。
   * 直接找按钮会一直落空，先点第一题的「看解析」。
   */
  const openedAnalysis = await page.evaluate(() => {
    const btn = [...document.querySelectorAll("button")].find(
      (b) => (b.textContent || "").trim() === "看解析",
    );
    if (!btn) return false;
    btn.click();
    return true;
  });
  rec("展开第一题的解析", openedAnalysis);
  await sleep(2000);

  // 打开抽屉
  const opened = await page.evaluate(() => {
    const target = [...document.querySelectorAll("button")].find((b) =>
      (b.textContent || "").includes("问 AI"),
    );
    if (!target) return false;
    target.click();
    return true;
  });
  rec("打开「问 AI」抽屉", opened);
  await sleep(2500);

  const bodyText = await page.evaluate(() => document.body.innerText);

  rec("标签改为「内置讲解」", bodyText.includes("内置讲解"));
  rec("旧标签已移除", !bodyText.includes("演示模式"));

  const hasReason =
    bodyText.includes("云账号登录") || bodyText.includes("云会话") || bodyText.includes("云模型");
  rec("给出云模型不可用的原因", hasReason);

  const hasEntry = await page.evaluate(() =>
    [...document.querySelectorAll("a")].some((a) => (a.getAttribute("href") || "").includes("mode=otp")),
  );
  rec("提供「验证码登录」补建会话的入口", hasEntry);

  // 点「这一段是什么意思？」快捷提问
  const asked = await page.evaluate(() => {
    const target = [...document.querySelectorAll("button")].find((b) =>
      (b.textContent || "").trim() === "这一段是什么意思？",
    );
    if (!target) return false;
    target.click();
    return true;
  });
  rec("点击快捷提问", asked);
  await sleep(4000);

  const answer = await page.evaluate(() => {
    const nodes = [...document.querySelectorAll(".prose-tight")];
    return nodes.map((n) => n.innerText).join("\n");
  });

  const located = /这道题出在|词性分堆|填空的判定|主题句/.test(answer);
  rec("回答针对原文，不是通用步骤", located, located ? "" : answer.slice(0, 80));
  rec("不再出现「你问的是」回显", !answer.includes("你问的是"));

  // 横向溢出
  const overflow = await page.evaluate(() => {
    const doc = document.documentElement;
    return doc.scrollWidth - doc.clientWidth;
  });
  rec("1280 宽无横向溢出", overflow <= 1, `溢出 ${overflow}px`);

  await page.screenshot({ path: "docs/shots/ai-drawer-1280.png", fullPage: false });

  // 手机档
  await page.setViewport({ width: 390, height: 780 });
  await sleep(1200);
  const overflowMobile = await page.evaluate(() => {
    const doc = document.documentElement;
    return doc.scrollWidth - doc.clientWidth;
  });
  rec("390 宽无横向溢出", overflowMobile <= 1, `溢出 ${overflowMobile}px`);
  await page.screenshot({ path: "docs/shots/ai-drawer-390.png", fullPage: false });
} catch (error) {
  rec("脚本执行", false, error instanceof Error ? error.message : String(error));
} finally {
  await browser.close();
  console.log(`\n通过 ${pass.length} 项，失败 ${fail.length} 项`);
  process.exit(fail.length ? 1 : 0);
}
