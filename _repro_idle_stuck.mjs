/**
 * 复现：久置后点击站内导航无反应。
 * 场景 A：RSC 请求返回 503（服务端未就绪超过 8s 的真实返回）
 * 场景 B：RSC 请求一直挂着（容器休眠/网关挂起）
 */
import puppeteer from "puppeteer-core";
import { spawn } from "node:child_process";

const PORT = 4050;
const BASE = `http://127.0.0.1:${PORT}`;
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const child = spawn(process.execPath, ["server.cjs"], {
  env: { ...process.env, PORT: String(PORT) },
  stdio: ["ignore", "pipe", "pipe"],
});
child.stdout.on("data", () => {});
child.stderr.on("data", () => {});

for (let i = 0; i < 600; i++) {
  try {
    const r = await fetch(BASE + "/__boot", { signal: AbortSignal.timeout(300) });
    const j = await r.json();
    if (j.ready) { console.log("ready in", j.elapsedSec, "s"); break; }
  } catch {}
  await sleep(100);
}

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

async function login(page) {
  await page.goto(BASE + "/login", { waitUntil: "networkidle2", timeout: 60000 });
  await sleep(700);
  const hasForm = await page.$('input[name="email"]');
  if (hasForm) {
    await page.type('input[name="email"]', "demo@cet.local", { delay: 5 });
    await page.type('input[name="password"]', "demo1234", { delay: 5 });
    await Promise.all([
      page.waitForNavigation({ waitUntil: "networkidle2", timeout: 30000 }).catch(() => null),
      page.evaluate(() => document.querySelector("form")?.requestSubmit()),
    ]);
  }
  await sleep(900);
  const closeBtn = await page.$(".pet-shop-close");
  if (closeBtn) { await closeBtn.click().catch(() => {}); await sleep(300); }
}

async function runCase(label, mode) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1366, height: 860 });
  const errs = [];
  page.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 160)); });
  page.on("pageerror", (e) => errs.push("PAGEERR " + String(e).slice(0, 160)));
  await login(page);
  await page.goto(BASE + "/insights", { waitUntil: "networkidle2", timeout: 30000 }).catch(() => null);
  await sleep(500);
  await page.evaluate(() => document.body.setAttribute("data-marker", "alive"));

  await page.setRequestInterception(true);
  page.on("request", (req) => {
    const u = req.url();
    const isRsc = req.headers()["rsc"] === "1" || u.includes("_rsc=") || (req.headers()["accept"] || "").includes("text/x-component");
    if (isRsc) {
      if (mode === "503") {
        req.respond({ status: 503, contentType: "text/plain", headers: { "x-boot-state": "waking", "retry-after": "1" }, body: "服务正在唤醒，请稍候" }).catch(() => {});
      } else if (mode === "hang") {
        // 永久挂起：不调用 continue/respond，直到页面关闭
        return;
      } else {
        req.continue().catch(() => {});
        return;
      }
    }
    req.continue().catch(() => {});
  });

  const before = await page.evaluate(() => location.pathname);
  const t0 = Date.now();
  await page.evaluate(() => {
    const a = document.querySelector('header nav a[href="/vocab"]') || [...document.querySelectorAll("header nav a")].find((x) => /vocab|生词本|Word/i.test(x.textContent || ""));
    window.__clickInfo = a ? { href: a.getAttribute("href"), text: a.textContent, found: true } : { found: false };
    a?.click();
  });
  const info = await page.evaluate(() => window.__clickInfo);
  console.log(`\n[${label}] 点击 -> ${JSON.stringify(info)} from ${before}`);

  const timeline = [];
  for (const wait of [300, 1000, 1600, 3000, 6800, 9000]) {
    await sleep(Math.max(0, wait - (Date.now() - t0)));
    let st;
    try {
      st = await page.evaluate(() => ({
        path: location.pathname,
        marker: document.body.getAttribute("data-marker"),
        pill: document.querySelector(".nav-watch__pill")?.textContent || null,
        bar: !!document.querySelector(".nav-watch__bar"),
        text: (document.body.innerText || "").replace(/\s+/g, " ").slice(0, 60),
      }));
    } catch (e) {
      // 整页导航过程中执行上下文被销毁，稍后重试
      await sleep(400);
      st = await page.evaluate(() => ({
        path: location.pathname,
        marker: document.body.getAttribute("data-marker"),
        pill: document.querySelector(".nav-watch__pill")?.textContent || null,
        bar: !!document.querySelector(".nav-watch__bar"),
        text: (document.body.innerText || "").replace(/\s+/g, " ").slice(0, 60),
      })).catch(() => ({ path: "<navigating>" }));
    }
    console.log(`  t+${Date.now() - t0}ms`, JSON.stringify(st));
    timeline.push({ at: Date.now() - t0, ...st });
    if (st.path === "/vocab" && wait >= 1000) {
      // 多等 300ms 让页面稳定
      await sleep(300);
      break;
    }
  }
  console.log("  console errors:", errs.slice(0, 4));
  await page.close();
  return { timeline, marker: await 0 };
}

const a = await runCase("A: RSC 503", "503");
const b = await runCase("B: RSC 永久挂起", "hang");
const c = await runCase("C: 正常导航", "pass");

const early = b.timeline.find((x) => x.at >= 250 && x.at < 1200);
const slow = b.timeline.find((x) => x.at >= 1400 && x.at < 5000);
const finalB = b.timeline[b.timeline.length - 1];
const finalC = c.timeline[c.timeline.length - 1];

console.log("\n===== 结论 =====");
console.log("A 503        :", a.timeline[a.timeline.length - 1].path === "/vocab" ? "PASS 落到 /vocab" : "FAIL " + JSON.stringify(a.timeline[a.timeline.length - 1]));
console.log("B 挂起·即刻反馈:", early && early.pill && /正在打开/.test(early.pill) ? `PASS ${early.pill}` : "FAIL " + JSON.stringify(early));
console.log("B 挂起·唤醒文案:", slow && slow.pill && /服务正在唤醒/.test(slow.pill) ? `PASS ${slow.pill}` : "FAIL " + JSON.stringify(slow));
console.log("B 挂起·6s 自救 :", finalB.path === "/vocab" ? `PASS 到达 /vocab (${finalB.at}ms)` : "FAIL " + JSON.stringify(finalB));
console.log("C 正常·无闪扰  :", finalC && finalC.path === "/vocab" && finalC.marker === "alive" && !finalC.pill ? `PASS SPA 到达 /vocab (${finalC.at}ms)` : "FAIL " + JSON.stringify(finalC));

await browser.close();
try { child.kill(); } catch {}
process.exit(0);
