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

// 精确模拟后台标签页：让 rAF 完全不回调，直到我们手动放行。
// 后台标签页里 Chrome 会把 rAF 挂起，这正是本 bug 的触发条件。
await page.evaluateOnNewDocument(() => {
  const real = window.requestAnimationFrame.bind(window);
  window.__released = false;
  window.__pending = [];
  window.requestAnimationFrame = (cb) => {
    if (!window.__released) {
      window.__pending.push(cb);
      return 0; // 挂起：不排程
    }
    return real(cb);
  };
  window.__release = () => {
    window.__released = true;
    const list = window.__pending.slice();
    window.__pending = [];
    list.forEach((cb) => real(cb));
  };
});

await page.goto(BASE + "/", { waitUntil: "domcontentloaded", timeout: 40000 });
await new Promise((r) => setTimeout(r, 2000));

const before = await page.evaluate(() => {
  const el = document.querySelector("[data-boot-splash]");
  return {
    present: !!el,
    state: el?.getAttribute("data-boot-splash") ?? null,
    pct: el?.querySelector("b")?.textContent ?? null,
    hidden: document.visibilityState,
  };
});
console.log("rAF 挂起 2s 后（模拟后台）:", JSON.stringify(before));

// 模拟「用户切回来 / 点击跳转」：浏览器恢复 rAF
await page.evaluate(() => window.__release());
await new Promise((r) => setTimeout(r, 100));
const rightAfter = await page.evaluate(() => {
  const el = document.querySelector("[data-boot-splash]");
  return { present: !!el, state: el?.getAttribute("data-boot-splash") ?? null, pct: el?.querySelector("b")?.textContent ?? null };
});
console.log("恢复 rAF +100ms:", JSON.stringify(rightAfter));

await new Promise((r) => setTimeout(r, 1300));
const later = await page.evaluate(() => {
  const el = document.querySelector("[data-boot-splash]");
  return { present: !!el, state: el?.getAttribute("data-boot-splash") ?? null, pct: el?.querySelector("b")?.textContent ?? null };
});
console.log("恢复后 +1.4s:", JSON.stringify(later));

await browser.close();