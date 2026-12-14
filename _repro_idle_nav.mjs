import puppeteer from "puppeteer-core";
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = "http://127.0.0.1:4000";

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1200, height: 800 });

// 登录
await page.goto(BASE + "/login", { waitUntil: "networkidle2", timeout: 40000 });
await new Promise((r) => setTimeout(r, 600));
await page.type('input[name="email"]', "demo@cet.local", { delay: 8 });
await page.type('input[name="password"]', "demo1234", { delay: 8 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "networkidle2", timeout: 30000 }).catch(() => null),
  page.evaluate(() => document.querySelector("form")?.requestSubmit()),
]);
await new Promise((r) => setTimeout(r, 2000));
console.log("登录后落点:", await page.evaluate(() => location.pathname));

// 记录文档级导航次数：用一个自增的 body 标记，整页加载会丢失
await page.evaluate(() => {
  document.body.setAttribute("data-marker", "alive");
});

// 模拟「闲置很久 + 容器已回收」：把所有同源请求直接断掉
await page.setRequestInterception(true);
page.on("request", (req) => {
  const u = req.url();
  if (u.startsWith(BASE)) {
    // 模拟冷启动：返回引导页 HTML
    if (req.resourceType() === "document") {
      req.respond({
        status: 200,
        contentType: "text/html; charset=utf-8",
        body: "<!doctype html><html><body><p id='holding'>HOLDING-PAGE</p></body></html>",
      });
      return;
    }
    req.abort().catch(() => {});
    return;
  }
  req.continue().catch(() => {});
});

// 点击「生词本」——若走客户端导航，则只发 RSC 请求（类型 fetch/xhr），
// 页面不会被替换；若退化为整页加载，则发 document 请求，页面被换成 HOLDING-PAGE。
await page.evaluate(() => {
  const a = [...document.querySelectorAll("header nav a")].find((x) => /生词本/.test(x.textContent || ""));
  a?.click();
});
await new Promise((r) => setTimeout(r, 2500));

const res = await page.evaluate(() => ({
  marker: document.body.getAttribute("data-marker"),
  holding: !!document.getElementById("holding"),
  text: (document.body.innerText || "").slice(0, 60),
  path: location.pathname,
}));
console.log("点击后:", JSON.stringify(res));
console.log(res.holding ? "→ 退化成整页加载（会看到引导页）" : "→ 仍是客户端导航（页面未替换）");

await browser.close();