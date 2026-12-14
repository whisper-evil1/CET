import puppeteer from "puppeteer-core";
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = "http://127.0.0.1:4000";

const PAGES = ["/", "/papers", "/arcade", "/create", "/vocab", "/vocab/stats", "/mistakes", "/favorites", "/leaderboard", "/profile", "/insights"];
const WIDTHS = [1440, 1024, 768, 390];

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

const p0 = await browser.newPage();
await p0.setViewport({ width: 1440, height: 900 });
await p0.goto(BASE + "/login", { waitUntil: "networkidle2" });
await new Promise((r) => setTimeout(r, 500));
await p0.type('input[name="email"]', "demo@cet.local", { delay: 10 });
await p0.type('input[name="password"]', "demo1234", { delay: 10 });
await Promise.all([
  p0.waitForNavigation({ waitUntil: "networkidle2", timeout: 30000 }).catch(() => null),
  p0.evaluate(() => document.querySelector("form")?.requestSubmit()),
]);
await new Promise((r) => setTimeout(r, 2500));
const cookies = await p0.cookies();
await p0.close();

const rows = [];
for (const w of WIDTHS) {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: 850 });
  for (const c of cookies) await page.setCookie(c);
  const errs = [];
  page.on("pageerror", (e) => errs.push(e.message.slice(0, 90)));
  for (const path of PAGES) {
    await page.goto(BASE + path, { waitUntil: "domcontentloaded", timeout: 40000 }).catch(() => null);
    await new Promise((r) => setTimeout(r, 700));
    const m = await page.evaluate(() => {
      const de = document.documentElement;
      return {
        url: location.pathname,
        ov: de.scrollWidth - de.clientWidth,
        h1: (document.querySelector("main h1, h1")?.textContent || "").trim().slice(0, 20),
      };
    });
    rows.push({ w, path, ...m });
  }
  if (errs.length) console.log(`[${w}] console errors:`, errs.slice(0, 3));
  await page.close();
}

console.log("\n视口 | 路径           | 溢出 | 标题");
console.log("-".repeat(56));
for (const r of rows) {
  const mark = r.ov > 1 ? " ✗" : "";
  console.log(`${String(r.w).padEnd(4)} | ${r.path.padEnd(14)} | ${String(r.ov).padStart(3)}  | ${r.h1}${mark}`);
}
const bad = rows.filter((r) => r.ov > 1);
console.log("\n结论:", bad.length === 0 ? "全部 0 溢出（44 组合）" : "溢出组合: " + bad.map((b) => `${b.w}${b.path}(${b.ov})`).join(" "));
await browser.close();
process.exit(bad.length === 0 ? 0 : 1);