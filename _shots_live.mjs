/**
 * 线上抽查：登录演示账号后逐个板块截图（验证视觉四族已上线、无脚本异常）。
 * 用法：node _shots_live.mjs
 */
import puppeteer from "puppeteer-core";
import path from "node:path";
import fs from "node:fs";

const BASE = "https://cet-reading-82947.app.workbuddy.host";
const SHARE = "XRRLK7HGZP";
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const OUT = path.join(process.cwd(), "_shots", "live27");
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const url = (p) => `${BASE}${p}${p.includes("?") ? "&" : "?"}sharecode=${SHARE}`;

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-http2", "--hide-scrollbars"],
  defaultViewport: { width: 1440, height: 900 },
});
const page = await browser.newPage();
const errs = [];
page.on("pageerror", (e) => errs.push("PAGEERR " + String(e).slice(0, 140)));
page.on("console", (m) => {
  const t = m.text();
  if (m.type() === "error" && !/400|Failed to load resource/.test(t)) errs.push("console " + t.slice(0, 140));
});

// 1) 登录页 → 一键演示账号
await page.goto(url("/login"), { waitUntil: "domcontentloaded", timeout: 90000 });
await page.waitForSelector('section[aria-label="演示账号"] button:not([disabled])', { timeout: 90000 });
await page.evaluate(() => {
  const b = document.querySelector('section[aria-label="演示账号"] button:not([disabled])');
  if (b instanceof HTMLElement) b.click();
});
await page.waitForFunction(() => !location.pathname.startsWith("/login"), { timeout: 90000 });
await sleep(3000);

// 2) 逐板块截图（同浏览器上下文共享 Cookie）
const routes = [
  ["arcade", "/arcade"],
  ["vocab", "/vocab"],
  ["create", "/create"],
  ["papers", "/papers"],
  ["leaderboard", "/leaderboard"],
  ["profile", "/profile"],
  ["mistakes", "/mistakes"],
  ["favorites", "/favorites"],
  ["solve-photo", "/solve/photo"],
];
for (const [name, p] of routes) {
  errs.length = 0;
  let ok = false;
  for (let i = 0; i < 2 && !ok; i++) {
    try {
      await page.goto(url(p), { waitUntil: "networkidle2", timeout: 90000 });
      await sleep(1800);
      ok = true;
    } catch (e) {
      await sleep(2500);
    }
  }
  await page.evaluate(() => document.querySelector(".pet-shop-close")?.click());
  await sleep(700);
  const info = await page.evaluate(() => {
    const skins = [...document.querySelectorAll(".arcade-skin,.create-skin,.vocab-skin,.ds-skin")]
      .map((e) => e.className.split(/\s+/).find((c) => /-skin$/.test(c)))
      .filter(Boolean);
    return {
      path: location.pathname,
      h1: (document.querySelector("h1")?.textContent || "").replace(/\s+/g, " ").trim().slice(0, 40),
      skin: [...new Set(skins)],
      cards: document.querySelectorAll(".glass-card,.ds-card,.arcade-card,.card-game").length,
      textLen: document.body.innerText.replace(/\s+/g, "").length,
    };
  });
  await page.screenshot({ path: path.join(OUT, name + ".png") });
  console.log(name.padEnd(12), JSON.stringify({ ...info, ok, errs: [...errs] }));
}
await browser.close();
