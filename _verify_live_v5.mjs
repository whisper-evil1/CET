/**
 * 线上验收：首页 v5（标题出卡片 + AI 学习分析轮播 + 可编辑手账日程）+ /api/stats/daily。
 * 只读访问 + 只改 localStorage，不动线上用户数据。
 *
 * 用法：node _verify_live_v5.mjs
 */
import puppeteer from "puppeteer-core";
import path from "node:path";
import fs from "node:fs";

const BASE = "https://cet-reading-82947.app.workbuddy.host";
const SHARE = "XRRLK7HGZP";
const OUT = path.join(process.cwd(), "_shots", "home-v5");
fs.mkdirSync(OUT, { recursive: true });
const CHROME = process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const withShare = (p) => `${BASE}${p}${p.includes("?") ? "&" : "?"}sharecode=${SHARE}`;

const results = [];
const check = (name, pass, detail = "") => {
  results.push({ name, pass });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail !== "" ? " — " + (typeof detail === "string" ? detail : JSON.stringify(detail)) : ""}`);
};

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: [
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--disable-http2",
    "--hide-scrollbars",
    "--disable-background-timer-throttling",
    "--disable-backgrounding-occluded-windows",
    "--disable-renderer-backgrounding",
  ],
  defaultViewport: { width: 1440, height: 900 },
});

try {
  const page = await browser.newPage();
  const errors = [];
  const badResp = [];
  const track = (pg, tag) => {
    pg.on("console", (m) => { if (m.type() === "error") errors.push(tag + ":" + m.text().slice(0, 200)); });
    pg.on("pageerror", (e) => errors.push(tag + ":PAGEERR " + String(e).slice(0, 200)));
    pg.on("response", (r) => { if (r.status() >= 400) badResp.push(tag + " " + r.status() + " " + r.url().replace(BASE, "").slice(0, 120)); });
  };
  track(page, "login");
  await page.evaluateOnNewDocument(() => { try { localStorage.setItem("cet.login.lang", "zh"); } catch {} });

  // 1. 打开登录页（带 sharecode）
  let opened = false;
  for (let i = 0; i < 3 && !opened; i++) {
    try {
      await page.goto(withShare("/login"), { waitUntil: "domcontentloaded", timeout: 60000 });
      await page.waitForSelector('section[aria-label="演示账号"] button:not([disabled])', { timeout: 60000 });
      opened = true;
    } catch (e) {
      console.log("open login retry:", String(e.message).slice(0, 80));
      await sleep(2500);
    }
  }
  check("线上登录页可达（带 sharecode）", opened);
  if (!opened) throw new Error("live login unreachable");

  // 2. 一键进入演示账号
  await page.evaluate(() => {
    const b = document.querySelector('section[aria-label="演示账号"] button:not([disabled])');
    if (b instanceof HTMLElement) b.click();
  });
  await page.waitForFunction(() => !location.pathname.startsWith("/login"), { timeout: 60000 });
  await sleep(2500);
  // 会话建立后换新 Page（同浏览器上下文共享 Cookie）：登录页提交后旧 Page 不再派发鼠标事件
  const home = await browser.newPage();
  track(home, "home");
  await home.setViewport({ width: 1440, height: 900 });
  let loaded = false;
  for (let i = 0; i < 3 && !loaded; i++) {
    try {
      await home.goto(withShare("/"), { waitUntil: "domcontentloaded", timeout: 60000 });
      await home.waitForFunction(() => !location.pathname.startsWith("/login"), { timeout: 30000 });
      await home.waitForSelector(".ai-stage", { timeout: 45000 });
      loaded = true;
    } catch (e) {
      console.log("open home retry:", String(e.message).slice(0, 80));
      await sleep(2500);
    }
  }
  check("登录后首页可打开并渲染 AI 轮播", loaded);
  if (!loaded) throw new Error("live home unreachable");
  await sleep(1500);
  await home.evaluate(() => document.querySelector(".pet-shop-close")?.click());
  await sleep(600);

  // 3. 标题已在卡片外
  const layout = await home.evaluate(() => {
    const h1 = document.querySelector(".home-masthead h1");
    const card = document.querySelector(".hero-paper");
    const deck = document.querySelector(".ai-deck");
    const sched = document.querySelector(".sched-card");
    const r = (el) => (el ? el.getBoundingClientRect() : null);
    return {
      h1Text: h1?.textContent?.trim(),
      inCard: card ? !!card.querySelector("h1") : null,
      h1Bottom: r(h1) ? Math.round(r(h1).bottom) : null,
      cardTop: r(card) ? Math.round(r(card).top) : null,
      slides: document.querySelectorAll(".ai-slide").length,
      dots: document.querySelectorAll(".ai-dot").length,
      hasDeck: !!deck,
      hasSched: !!sched,
      deckW: r(deck) ? Math.round(r(deck).width) : null,
      schedW: r(sched) ? Math.round(r(sched).width) : null,
      schedTitle: document.querySelector(".sched-title")?.textContent?.trim(),
      badge: document.querySelector(".sched-badge")?.textContent?.trim(),
      edgeBlur: [...document.querySelectorAll(".ai-edge")].map((e) => getComputedStyle(e).backdropFilter || getComputedStyle(e).webkitBackdropFilter),
    };
  });
  check("首页 v5 标题在卡片外上方", layout.inCard === false && layout.h1Bottom < layout.cardTop, { h1: layout.h1Text, h1Bottom: layout.h1Bottom, cardTop: layout.cardTop });
  check("AI 轮播 4 张图 + 4 圆点", layout.slides === 4 && layout.dots === 4, { slides: layout.slides, dots: layout.dots });
  check("左右边界模糊 blur(9px)", layout.edgeBlur.length === 2 && layout.edgeBlur.every((v) => /blur\(9px\)/.test(v)), layout.edgeBlur);
  check("手账日程表已渲染", layout.hasSched && !!layout.schedTitle, { title: layout.schedTitle, badge: layout.badge, schedW: layout.schedW });

  // 4. 真实逐日接口（带登录态）
  const api = await home.evaluate(async () => {
    const r = await fetch("/api/stats/daily?days=7", { cache: "no-store", credentials: "include" });
    const t = await r.text();
    try { return { status: r.status, body: JSON.parse(t) }; } catch { return { status: r.status, body: t.slice(0, 120) }; }
  });
  const d = api.body?.data;
  check("线上 /api/stats/daily?days=7 返回真实数据", api.status === 200 && Array.isArray(d?.days) && d.days.length === 7, {
    status: api.status,
    acc: d?.days?.map((x) => x.accuracy),
    answered: d?.days?.map((x) => x.answered),
    total: d?.answered,
  });

  // 5. 自动轮播 + 悬停暂停 + 柱图动画
  const readIdx = () => home.evaluate(() => [...document.querySelectorAll(".ai-slide")].findIndex((x) => x.classList.contains("is-active")));
  const idx0 = await readIdx();
  let idx1 = idx0;
  let switchedAt = 0;
  for (let i = 0; i < 80 && idx1 === idx0; i++) { await sleep(100); idx1 = await readIdx(); switchedAt = (i + 1) * 100; }
  check("自动滑到下一张", idx1 === (idx0 + 1) % 4, { idx0, idx1, switchedAt });

  // 切到第 2 张（柱图），先悬停舞台暂停自动轮播
  const stage = await home.$(".ai-stage");
  await stage.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await sleep(400);
  const box = await stage.boundingBox();
  for (let i = 0; i < 8; i++) {
    const b = await stage.boundingBox();
    await home.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 3 });
    await sleep(200);
    if (await home.evaluate(() => !!document.querySelector(".ai-stage")?.matches(":hover"))) break;
  }
  if ((await readIdx()) !== 1) {
    await home.evaluate(() => document.querySelectorAll(".ai-dot")[1].click());
  } else {
    // 已是第 2 张但动画可能已播完：先切到第 1 张再切回，触发重播
    await home.evaluate(() => document.querySelectorAll(".ai-dot")[0].click());
    await sleep(760);
    await home.evaluate(() => document.querySelectorAll(".ai-dot")[1].click());
  }
  await sleep(140);
  const early = await home.evaluate(() => [...document.querySelectorAll(".ai-slide.is-active .ai-col")].map((c) => Math.round(c.querySelector(".ai-col-bar").getBoundingClientRect().height)));
  await sleep(1700);
  const late = await home.evaluate(() => [...document.querySelectorAll(".ai-slide.is-active .ai-col")].map((c) => Math.round(c.querySelector(".ai-col-bar").getBoundingClientRect().height)));
  const domVals = await home.evaluate(() => ({
    vals: [...document.querySelectorAll(".ai-slide.is-active .ai-col-val")].map((x) => x.textContent?.trim()),
    days: [...document.querySelectorAll(".ai-slide.is-active .ai-col-day")].map((x) => x.textContent?.trim()),
    note: document.querySelector(".ai-slide.is-active .ai-slide-note")?.textContent?.replace(/\s+/g, " ").trim(),
    empty: document.querySelectorAll(".ai-slide.is-active .ai-col.is-empty").length,
  }));
  const apiVals = (d?.days ?? []).map((x) => (x.accuracy === null ? "—" : `${x.accuracy}%`));
  check("柱图数值 = 接口逐日真实值", JSON.stringify(domVals.vals) === JSON.stringify(apiVals), { dom: domVals.vals, api: apiVals });
  const nonEmptyIdx = (d?.days ?? []).map((x, i) => (x.accuracy === null ? -1 : i)).filter((i) => i >= 0);
  const grew = nonEmptyIdx.length === 0 || nonEmptyIdx.every((i) => early[i] < late[i] && late[i] >= 5);
  check("柱图从 0 升到目标高度（有作答柱均长高）", grew && late.every((v) => v >= 4), { early, late, nonEmptyIdx });
  check("空日显示空柱（4px）且不参与长高", (() => {
    const empties = (d?.days ?? []).map((x, i) => (x.accuracy === null ? i : -1)).filter((i) => i >= 0);
    return empties.every((i) => late[i] <= 4 && early[i] <= 4) && domVals.empty === empties.length;
  })(), { empties: domVals.days.filter((_, i) => d?.days?.[i]?.accuracy === null), late, emptyClassCount: domVals.empty });

  // 截图：整页 + 柱图
  await home.screenshot({ path: path.join(OUT, "live-home-1440.png") });
  await home.evaluate(() => document.querySelector(".ai-deck")?.scrollIntoView({ block: "center" }));
  await sleep(500);
  await home.screenshot({ path: path.join(OUT, "live-slide2-1440.png") });

  // 6. 移动端 390
  const mobile = await browser.newPage();
  await mobile.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await mobile.goto(withShare("/"), { waitUntil: "domcontentloaded", timeout: 60000 });
  await mobile.waitForSelector(".ai-stage", { timeout: 45000 });
  await sleep(1800);
  await mobile.evaluate(() => document.querySelector(".pet-shop-close")?.click());
  await sleep(500);
  const m = await mobile.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    stageH: Math.round(document.querySelector(".ai-stage").getBoundingClientRect().height),
    hasSched: !!document.querySelector(".sched-card"),
  }));
  check("390 手机端不横向溢出、舞台与日程正常", m.overflow <= 0 && m.stageH > 200 && m.hasSched, m);
  await mobile.screenshot({ path: path.join(OUT, "live-home-390.png") });

  // 7. 回归：/vocab 可打开（分享码不会丢）
  const nav = await browser.newPage();
  await nav.setViewport({ width: 1440, height: 900 });
  await nav.goto(withShare("/vocab"), { waitUntil: "domcontentloaded", timeout: 60000 });
  await sleep(2500);
  const navInfo = await nav.evaluate(() => ({ path: location.pathname, title: document.title, len: document.body.innerText.length }));
  check("带 sharecode 深链 /vocab 可直达", navInfo.path === "/vocab" && navInfo.len > 100, navInfo);

  // 线上登录页会先探 /.cloud/auth/v1/signin（云 Auth 未启用，返回 400 后回落到本地库登录），
  // 是平台既有行为，与本次首页改动无关；单独记录、不计入页面报错。
  const cloudProbe = badResp.filter((x) => x.includes("/.cloud/auth/v1/signin"));
  const realErrors = errors.filter((e) => !(e.includes("status of 400") && cloudProbe.length > 0 && !badResp.some((x) => !x.includes("/.cloud/auth/v1/signin"))));
  const otherBad = badResp.filter((x) => !x.includes("/.cloud/auth/v1/signin"));
  check("首页/深链 0 控制台或页面报错（排除已知云登录探测 400）", realErrors.length === 0 && otherBad.length === 0, {
    realErrors: realErrors.slice(0, 4),
    otherBad: otherBad.slice(0, 6),
    knownCloudAuthProbe: cloudProbe.length,
  });
} catch (e) {
  check("脚本执行未抛异常", false, String(e?.message ?? e).slice(0, 200));
} finally {
  await browser.close();
}

const passed = results.filter((r) => r.pass).length;
console.log(`\n===== 线上验收：${passed}/${results.length} 通过 =====`);
const failed = results.filter((r) => !r.pass);
if (failed.length) console.log("失败项：\n" + failed.map((f) => " - " + f.name).join("\n"));
process.exit(failed.length ? 1 : 0);
