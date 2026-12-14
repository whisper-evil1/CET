import puppeteer from "puppeteer-core";
const LIVE = "https://cet-reading-02555.app.workbuddy.host";
const SC = "2AI33QQETY";
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: CHROME, headless: "new", args: ["--no-sandbox"] });
const page = await browser.newPage();
await page.goto(`${LIVE}/login?sharecode=${SC}`, { waitUntil: "networkidle2", timeout: 90000 });
await sleep(1500);
await page.evaluate(() => {
  const b = [...document.querySelectorAll("button,a")].find(x => /进入/.test(x.textContent||""));
  b?.click();
});
await sleep(4000);
// 直接看首页/接口暴露的统计：试 /api/papers
const r = await page.evaluate(async () => {
  const out = {};
  for (const u of ["/api/papers", "/api/papers?level=CET4", "/api/leaderboard"]) {
    try {
      const res = await fetch(u);
      const ct = res.headers.get("content-type")||"";
      if (ct.includes("json")) {
        const j = await res.json();
        out[u] = { status: res.status, shape: Array.isArray(j?.data) ? `array(${j.data.length})` : typeof j?.data, keys: j?.data && !Array.isArray(j.data) ? Object.keys(j.data).slice(0,5) : undefined };
      } else out[u] = { status: res.status, ct };
    } catch(e) { out[u] = "ERR"; }
  }
  return out;
});
console.log(JSON.stringify(r, null, 1));
await browser.close();
