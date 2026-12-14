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

// 记录每次「文档级导航」（整页加载）与「客户端路由」
await page.evaluateOnNewDocument(() => {
  window.__navs = [];
  window.addEventListener("beforeunload", () => {
    window.__navs.push({ t: Date.now(), type: "unload" });
  });
  const push = history.pushState.bind(history);
  history.pushState = function (...a) {
    window.__navs.push({ t: Date.now(), type: "pushState", url: a[2] });
    return push(...a);
  };
});
await page.goto(BASE + "/", { waitUntil: "networkidle2", timeout: 40000 });
await new Promise((r) => setTimeout(r, 1200));

const navCount0 = await page.evaluate(() => ({ navs: window.__navs.length }));

// 点击顶栏「生词本」，看是客户端导航还是整页加载
const clicked = await page.evaluate(() => {
  const a = [...document.querySelectorAll("header nav a")].find((x) => /生词本/.test(x.textContent || ""));
  if (!a) return null;
  a.click();
  return a.getAttribute("href");
});
await new Promise((r) => setTimeout(r, 2000));
const after = await page.evaluate(() => ({
  navs: window.__navs.slice(),
  path: location.pathname,
  hasSplash: !!document.querySelector("[data-boot-splash]"),
}));
console.log("点击的 href:", clicked);
console.log("导航前计数:", navCount0.navs);
console.log("导航记录:", JSON.stringify(after.navs));
console.log("落点:", after.path, "splash 存在:", after.hasSplash);

await browser.close();