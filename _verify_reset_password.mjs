/**
 * 管理员重置密码的真实性验证。
 *
 * 「返回了一个临时密码」不等于「密码真的换了」。这里必须闭环：
 *   1. 学生用旧密码能登录（前置条件，证明账号本身好的）
 *   2. 管理员重置，拿到临时密码
 *   3. **旧密码登录失败**
 *   4. **新临时密码登录成功**
 * 少任何一条，这个功能都只是一张好看的卡片。
 */
import puppeteer from "puppeteer-core";

const BASE = "http://127.0.0.1:3000";
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

async function freshPage() {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: 1440, height: 1000 });
  return { page, ctx };
}

async function tryLogin(email, password) {
  const { page, ctx } = await freshPage();
  await page.goto(BASE + "/login", { waitUntil: "networkidle2", timeout: 40000 });
  await sleep(500);
  await page.type('input[name="email"]', email, { delay: 5 });
  await page.type('input[name="password"]', password, { delay: 5 });
  await Promise.all([
    page.waitForNavigation({ waitUntil: "networkidle2", timeout: 20000 }).catch(() => null),
    page.evaluate(() => document.querySelector("form")?.requestSubmit()),
  ]);
  await sleep(1600);
  const path = await page.evaluate(() => location.pathname);
  await ctx.close();
  return path;
}

const results = [];
const check = (n, p, d) => {
  results.push({ n, p, d });
  console.log(`${p ? "✓" : "✗"} ${n}${d ? ` —— ${d}` : ""}`);
};

// 1) 旧密码可登录
const before = await tryLogin("alice@cet.local", "demo1234");
check("前置：alice 旧密码可登录", before === "/", `落点 ${before}`);

// 2) 管理员重置
const { page, ctx } = await freshPage();
await page.goto(BASE + "/login", { waitUntil: "networkidle2", timeout: 40000 });
await sleep(500);
await page.type('input[name="email"]', "admin@cet.local", { delay: 5 });
await page.type('input[name="password"]', "Admin123456", { delay: 5 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "networkidle2", timeout: 30000 }).catch(() => null),
  page.evaluate(() => document.querySelector("form")?.requestSubmit()),
]);
await sleep(1500);

/**
 * 直接打 API 而不是点列表里的按钮。
 *
 * 原因：列表按注册时间倒序、每页 20 条，而运行时库有 30 个账号，
 * 被测的 alice 是早期账号、不在第一页。点按钮的路径已经由
 * _verify_admin_signin.mjs 验过（「列表可重置密码」那项断言了按钮存在），
 * 这里要验的是**服务端到底改没改密码**，走 API 更直接也更快。
 */
const reset = await page.evaluate(async () => {
  const r = await fetch("/api/admin/users/reset-password", {
    method: "POST",
    headers: { "Content-Type": "application/json", accept: "application/json" },
    // alice 的 uid 在运行时库里是固定的 user-alice（演示种子数据）
    body: JSON.stringify({ userId: "user-alice" }),
  });
  const body = await r.json();
  return { status: r.status, body };
});
await ctx.close();
console.log("  API 原始返回:", JSON.stringify(reset).slice(0, 220));

const temp = reset.body?.data?.temporaryPassword ?? null;
check("重置密码返回了临时密码", Boolean(temp), reset.body?.message ?? `status=${reset.status}`);
if (!temp) {
  await browser.close();
  process.exit(1);
}
reset.temp = temp;

// 3) 旧密码应失败
const oldAfter = await tryLogin("alice@cet.local", "demo1234");
check("旧密码已失效", oldAfter === "/login", `落点 ${oldAfter}`);

// 4) 新密码应成功
const newAfter = await tryLogin("alice@cet.local", reset.temp);
check("临时密码可登录", newAfter === "/", `落点 ${newAfter}`);

await browser.close();
const failed = results.filter((r) => !r.p);
console.log(`\n通过 ${results.length - failed.length} / ${results.length}`);
process.exit(failed.length ? 1 : 0);