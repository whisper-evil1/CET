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
await sleep(4500);
// 用当前登录用户的真实数据判断线上库有多少用户活动数据
const r = await page.evaluate(async () => {
  const out = {};
  const get = async (u) => { try { const x = await fetch(u); return { s: x.status, t: await x.text() }; } catch { return { s: 0 }; } };
  const v = await get("/api/vocab");
  out.vocab = { status: v.s, len: v.t?.length };
  const m = await get("/api/mistakes");
  out.mistakes = { status: m.s, len: m.t?.length };
  const p = await get("/api/profile");
  out.profile = { status: p.s, body: (p.t||"").slice(0, 200) };
  return out;
});
console.log(JSON.stringify(r, null, 1));
console.log("当前用户:", await page.evaluate(() => document.body.innerText.slice(0,120).replace(/\n/g," ")));
await browser.close();
