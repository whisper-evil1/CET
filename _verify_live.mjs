import puppeteer from "puppeteer-core";
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = "https://cet-reading-02555.app.workbuddy.host";
const SC = "2AI33QQETY";

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const p0 = await browser.newPage();
await p0.setViewport({ width: 1440, height: 900 });
const t0 = Date.now();
await p0.goto(`${BASE}/login?sharecode=${SC}`, { waitUntil: "networkidle2", timeout: 60000 });
console.log(`登录页加载 ${Date.now() - t0}ms`);
await new Promise((r) => setTimeout(r, 800));
await p0.type('input[name="email"]', "demo@cet.local", { delay: 10 });
await p0.type('input[name="password"]', "demo1234", { delay: 10 });
await Promise.all([
  p0.waitForNavigation({ waitUntil: "networkidle2", timeout: 40000 }).catch(() => null),
  p0.evaluate(() => document.querySelector("form")?.requestSubmit()),
]);
await new Promise((r) => setTimeout(r, 2500));
const cookies = await p0.cookies();
await p0.close();

for (const path of ["/", "/insights", "/mistakes", "/vocab/stats"]) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  for (const c of cookies) await page.setCookie(c);
  const errs = [];
  page.on("pageerror", (e) => errs.push(e.message.slice(0, 80)));
  const s = Date.now();
  const resp = await page.goto(`${BASE}${path}?sharecode=${SC}`, { waitUntil: "networkidle2", timeout: 60000 });
  const ms = Date.now() - s;
  await new Promise((r) => setTimeout(r, 700));
  const m = await page.evaluate(() => {
    const de = document.documentElement;
    return {
      url: location.pathname,
      ov: de.scrollWidth - de.clientWidth,
      h1: (document.querySelector("main h1, h1")?.textContent || "").trim().slice(0, 16),
      svg: document.querySelectorAll("main svg").length,
    };
  });
  console.log(`${path} -> HTTP ${resp.status()} / ${ms}ms / 落点 ${m.url} / 溢出 ${m.ov} / h1「${m.h1}」/ svg ${m.svg} / 错误 ${errs.length}`);
  if (path === "/insights") await page.screenshot({ path: "shots/_verify/live-insights.png", fullPage: true });
  await page.close();
}
await browser.close();