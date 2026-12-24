/**
 * 首页 Hero v5 验收：标题上移 + AI 轮播（自动切换 / 柱图从 0 生长 / 边界模糊）+ 可编辑日程。
 */
import puppeteer from "puppeteer-core";
import { spawn } from "node:child_process";
import fs from "node:fs";

const PORT = 4080;
const BASE = `http://127.0.0.1:${PORT}`;
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = "_shots/home-v5";
fs.mkdirSync(OUT, { recursive: true });

const child = spawn(process.execPath, ["server.cjs"], {
  env: { ...process.env, PORT: String(PORT) },
  stdio: ["ignore", "pipe", "pipe"],
});
let log = "";
child.stdout.on("data", (d) => (log += d));
child.stderr.on("data", (d) => (log += d));

for (let i = 0; i < 1200; i++) {
  try {
    const r = await fetch(BASE + "/__boot", { signal: AbortSignal.timeout(400) });
    const j = await r.json();
    if (j.ready) break;
    if (j.phase === "error") { console.log("boot error", j.error); break; }
  } catch {}
  await sleep(100);
}
console.log("server ready");

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: [
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--disable-background-timer-throttling",
    "--disable-backgrounding-occluded-windows",
    "--disable-renderer-backgrounding",
    "--hide-scrollbars",
  ],
});
const page = await browser.newPage();
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 200)); });
page.on("pageerror", (e) => errors.push("PAGEERR " + String(e).slice(0, 200)));

const results = [];
const check = (name, pass, detail) => {
  results.push({ name, pass: !!pass, detail });
  console.log(pass ? "PASS" : "FAIL", name, detail !== undefined ? JSON.stringify(detail) : "");
};

// ---------- 登录 + 设中文 + 清日程缓存 ----------
await page.setViewport({ width: 1440, height: 900 });
await page.goto(BASE + "/login", { waitUntil: "networkidle2", timeout: 60000 });
await sleep(700);
if (await page.$('input[name="email"]')) {
  await page.type('input[name="email"]', "demo@cet.local", { delay: 4 });
  await page.type('input[name="password"]', "demo1234", { delay: 4 });
  await Promise.all([
    page.waitForNavigation({ waitUntil: "networkidle2", timeout: 30000 }).catch(() => null),
    page.evaluate(() => document.querySelector("form")?.requestSubmit()),
  ]);
}
await sleep(800);
await page.evaluate(() => {
  localStorage.setItem("cet.login.lang", "zh");
  localStorage.removeItem("cet.home.schedule.v1");
});
await page.goto(BASE + "/", { waitUntil: "networkidle2", timeout: 60000 });
await sleep(1800);
const closeBtn = await page.$(".pet-shop-close");
if (closeBtn) { await closeBtn.click().catch(() => {}); await sleep(300); }
await page.mouse.move(4, 4);
await sleep(400);

// ---------- 静态结构断言 ----------
const s = await page.evaluate(() => {
  const hero = document.querySelector(".hero-paper");
  const h1 = document.querySelector("h1");
  const asc = (el) => (el ? getComputedStyle(el).backdropFilter || getComputedStyle(el).webkitBackdropFilter : "");
  return {
    h1: h1?.textContent?.trim(),
    h1InHeroCard: !!(h1 && hero && hero.contains(h1)),
    h1Bottom: Math.round(h1?.getBoundingClientRect().bottom || 0),
    cardTop: Math.round(hero?.getBoundingClientRect().top || 0),
    heroH: Math.round(hero?.getBoundingClientRect().height || 0),
    slides: document.querySelectorAll(".ai-slide").length,
    dots: document.querySelectorAll(".ai-dot").length,
    edges: [...document.querySelectorAll(".ai-edge")].map(asc),
    schedItems: document.querySelectorAll(".sched-item").length,
    schedTitle: document.querySelector(".sched-title")?.textContent,
    overflowX: document.documentElement.scrollWidth - window.innerWidth,
    lang: document.documentElement.lang,
    kicker: document.querySelector(".ai-deck-kicker")?.textContent,
    titleInDeck: document.querySelector(".ai-deck h2")?.textContent,
  };
});
console.log("structure:", JSON.stringify(s));
check("标题已移出 Hero 卡片外", s.h1InHeroCard === false && s.h1Bottom <= s.cardTop + 2 && s.h1 === "用英语，讲好中国故事", { h1: s.h1, h1Bottom: s.h1Bottom, cardTop: s.cardTop });
check("AI 轮播 4 张 + 4 圆点", s.slides === 4 && s.dots === 4, { slides: s.slides, dots: s.dots });
check("舞台两侧有 blur 边界遮罩", s.edges.length === 2 && s.edges.every((v) => /blur/.test(v)), s.edges);
check("日程表默认 5 个任务", s.schedItems === 5, { items: s.schedItems, title: s.schedTitle });
check("1440 无横向溢出", s.overflowX <= 1, { overflowX: s.overflowX });

// ---------- 自动轮播：轮询捕捉「第一次自动切换」，避免采样正好跨过两个周期 ----------
const readIdx = () => page.evaluate(() => [...document.querySelectorAll(".ai-slide")].findIndex((x) => x.classList.contains("is-active")));
const idx0 = await readIdx();
let idx1 = idx0;
let switchedAt = -1;
const t0 = Date.now();
for (let i = 0; i < 70; i++) {
  await sleep(100);
  idx1 = await readIdx();
  if (idx1 !== idx0) { switchedAt = Date.now() - t0; break; }
}
check("自动滑到下一张（按序 +1）", idx1 === (idx0 + 1) % 4 && switchedAt > 0 && switchedAt < 4600, { idx0, idx1, switchedAt });

// 先把鼠标移入舞台触发悬停暂停，再做测量（之前鼠标停在 (4,4) 会误判）
const stage = await page.$(".ai-stage");
await stage.evaluate((el) => el.scrollIntoView({ block: "center" }));
await sleep(250);
const box = await stage.boundingBox();
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await sleep(300);
const idxHover = await page.evaluate(() => [...document.querySelectorAll(".ai-slide")].findIndex((x) => x.classList.contains("is-active")));
await sleep(5000);
const idxHover2 = await page.evaluate(() => [...document.querySelectorAll(".ai-slide")].findIndex((x) => x.classList.contains("is-active")));
check("悬停暂停自动切换", idxHover === idxHover2, { idxHover, idxHover2 });

// 切到指定张；若它当前已处于激活态（自动轮播刚好停在这张），先切到第 1 张让 is-active 移除再切回，动画才会重播
const gotoSlide = async (i) => {
  const cur = await readIdx();
  if (cur === i) {
    await page.evaluate(() => document.querySelectorAll(".ai-dot")[0].click());
    await sleep(200);
  }
  await page.evaluate((n) => document.querySelectorAll(".ai-dot")[n].click(), i);
};

// ---------- 柱状图从 0 升起 ----------
await gotoSlide(1);
await sleep(140);
const earlyBars = await page.evaluate(() =>
  [...document.querySelectorAll(".ai-slide.is-active .ai-col-bar")].map((b) => Math.round(b.getBoundingClientRect().height)),
);
await sleep(1700);
const lateBars = await page.evaluate(() =>
  [...document.querySelectorAll(".ai-slide.is-active .ai-col-bar")].map((b) => Math.round(b.getBoundingClientRect().height)),
);
check(
  "柱状图从 0 升到目标高度",
  earlyBars.length === 7 &&
    lateBars.every((h) => h >= 40) &&
    earlyBars[0] < lateBars[0] * 0.6 &&
    earlyBars[6] < lateBars[6] * 0.3 &&
    lateBars[6] >= 85,
  { earlyBars, lateBars },
);
await page.screenshot({ path: `${OUT}/slide2-chart-1440.png`, clip: { x: 0, y: 0, width: 1440, height: 900 } });

// ---------- 环形图逐段画出 ----------
await gotoSlide(2);
await sleep(150);
const earlyDonut = await page.evaluate(() =>
  [...document.querySelectorAll(".ai-slide.is-active .ai-donut-seg")].map((c) => getComputedStyle(c).strokeDasharray),
);
await sleep(1700);
const lateDonut = await page.evaluate(() =>
  [...document.querySelectorAll(".ai-slide.is-active .ai-donut-seg")].map((c) => getComputedStyle(c).strokeDasharray),
);
check(
  "环形图逐段画出",
  lateDonut.length === 4 && lateDonut.every((v) => parseFloat(v) > 10) && parseFloat(earlyDonut[0] || "0") < 20,
  { earlyDonut, lateDonut },
);
await page.screenshot({ path: `${OUT}/slide3-donut-1440.png`, clip: { x: 0, y: 0, width: 1440, height: 900 } });

// ---------- 曲线描边 ----------
await gotoSlide(3);
await sleep(160);
const earlyLine = await page.evaluate(() => {
  const el = document.querySelector(".ai-slide.is-active .ai-mem-line");
  return el ? parseFloat(getComputedStyle(el).strokeDashoffset) : null;
});
await sleep(1700);
const lateLine = await page.evaluate(() => {
  const el = document.querySelector(".ai-slide.is-active .ai-mem-line");
  if (!el) return { off: null };
  return { off: parseFloat(getComputedStyle(el).strokeDashoffset) };
});
check("记忆曲线描边淡入", earlyLine !== null && earlyLine > 0.4 && lateLine.off !== null && lateLine.off < 0.05, { earlyLine, lateLine: lateLine.off });
await page.screenshot({ path: `${OUT}/slide4-memory-1440.png`, clip: { x: 0, y: 0, width: 1440, height: 900 } });

// 回第一张截图，鼠标移出舞台恢复自动轮播
await page.evaluate(() => document.querySelectorAll(".ai-dot")[0].click());
await page.mouse.move(4, 4);
await sleep(1300);

// ---------- 日程交互 ----------
const p0 = await page.evaluate(() => ({
  pct: document.querySelector(".sched-progress-pct")?.textContent,
  tx: document.querySelector(".sched-progress-tx")?.textContent,
}));
await page.evaluate(() => document.querySelector(".sched-check").click());
await sleep(300);
const p1 = await page.evaluate(() => ({
  pct: document.querySelector(".sched-progress-pct")?.textContent,
  tx: document.querySelector(".sched-progress-tx")?.textContent,
  stored: !!localStorage.getItem("cet.home.schedule.v1"),
  done: document.querySelector(".sched-check")?.classList.contains("is-done"),
}));
check("勾选任务更新进度并落盘", p0.pct === "0%" && p1.pct === "20%" && /1 \/ 5/.test(p1.tx || "") && p1.stored && p1.done, { p0, p1 });

// 改第一组颜色（早上 -> jade）
await page.evaluate(() => document.querySelector(".sched-group .sched-group-head .sched-dot-btn").click());
await sleep(200);
const swCount = await page.evaluate(() => document.querySelectorAll(".sched-swatches .sched-swatch").length);
await page.evaluate(() => document.querySelectorAll(".sched-swatches .sched-swatch")[2].click());
await sleep(300);
const colorInfo = await page.evaluate(() => {
  const g = document.querySelector(".sched-group");
  return { sc: g.style.getPropertyValue("--sc"), firstItemSc: g.querySelector(".sched-item").style.getPropertyValue("--sc") };
});
check("修改分组颜色（早上→青绿）", swCount === 6 && colorInfo.sc === "#3f8f6b" && colorInfo.firstItemSc === "#3f8f6b", colorInfo);

// 改单个任务颜色（第二个任务 -> sky）
await page.evaluate(() => {
  const items = document.querySelectorAll(".sched-group .sched-item");
  items[1].querySelector(".sched-dot-btn").click();
});
await sleep(200);
await page.evaluate(() => {
  const ds = document.querySelectorAll(".sched-item .sched-swatches .sched-swatch");
  ds[3].click();
});
await sleep(300);
const itemColor = await page.evaluate(() => {
  const items = document.querySelectorAll(".sched-group .sched-item");
  return { itemSc: items[1].style.getPropertyValue("--sc"), groupSc: document.querySelector(".sched-group").style.getPropertyValue("--sc") };
});
check("修改单个任务颜色（不影响同组）", itemColor.itemSc === "#4f8bb0" && itemColor.groupSc === "#3f8f6b", itemColor);

// 编辑模式：改标题 + 添加任务
await page.evaluate(() => document.querySelector(".sched-edit").click());
await sleep(300);
const editOpen = await page.evaluate(() => ({
  inputs: document.querySelectorAll(".sched-card input").length,
  finish: document.querySelector(".sched-edit")?.textContent,
  adds: [...document.querySelectorAll(".sched-add")].map((b) => b.textContent),
}));
await page.evaluate(() => {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
  const inp = document.querySelector(".sched-title-in");
  set.call(inp, "我的四六级冲刺计划");
  inp.dispatchEvent(new Event("input", { bubbles: true }));
});
await sleep(200);
await page.evaluate(() => {
  const adds = [...document.querySelectorAll(".sched-add")];
  adds[0].click();
});
await sleep(300);
const editAfter = await page.evaluate(() => ({
  title: document.querySelector(".sched-title")?.textContent,
  editVal: document.querySelector(".sched-title-in")?.value,
  items: document.querySelectorAll(".sched-item").length,
  count: document.querySelector(".sched-progress-tx")?.textContent,
}));
check("编辑日程：改标题 + 添加任务", editOpen.finish === "完成" && editOpen.adds.length >= 2 && editAfter.editVal === "我的四六级冲刺计划" && editAfter.items === 6 && /6/.test(editAfter.count || ""), { editOpen, editAfter });
await page.screenshot({ path: `${OUT}/edit-mode-1440.png`, clip: { x: 0, y: 0, width: 1440, height: 900 } });

// 完成编辑
await page.evaluate(() => document.querySelector(".sched-edit").click());
await sleep(300);
const finished = await page.evaluate(() => ({
  title: document.querySelector(".sched-title")?.textContent,
  stillEdit: !!document.querySelector(".sched-title-in"),
}));
check("退出编辑后显示新标题", finished.title === "我的四六级冲刺计划" && !finished.stillEdit, finished);

// 刷新持久化
await page.reload({ waitUntil: "networkidle2" });
await sleep(1800);
const afterReload = await page.evaluate(() => ({
  title: document.querySelector(".sched-title")?.textContent,
  pct: document.querySelector(".sched-progress-pct")?.textContent,
  firstGroupSc: document.querySelector(".sched-group")?.style.getPropertyValue("--sc"),
  secondItemSc: document.querySelectorAll(".sched-group .sched-item")[1]?.style.getPropertyValue("--sc"),
  items: document.querySelectorAll(".sched-item").length,
}));
check("刷新后编辑/勾选/颜色仍保留", afterReload.title === "我的四六级冲刺计划" && afterReload.pct === "17%" && afterReload.firstGroupSc === "#3f8f6b" && afterReload.secondItemSc === "#4f8bb0" && afterReload.items === 6, afterReload);

// 清掉本地日程，恢复默认给后续截图
await page.evaluate(() => localStorage.removeItem("cet.home.schedule.v1"));

// ---------- 多视口截图 + 溢出 ----------
const viewports = [
  { w: 1920, h: 1080, name: "1920" },
  { w: 1440, h: 900, name: "1440" },
  { w: 1366, h: 768, name: "1366" },
  { w: 1024, h: 768, name: "1024" },
  { w: 900, h: 900, name: "900" },
  { w: 390, h: 844, name: "390" },
];
for (const vp of viewports) {
  await page.setViewport({ width: vp.w, height: vp.h, deviceScaleFactor: 1 });
  await page.goto(BASE + "/", { waitUntil: "networkidle2" });
  await sleep(1700);
  const ov = await page.evaluate(() => ({
    dx: document.documentElement.scrollWidth - window.innerWidth,
    heroH: Math.round(document.querySelector(".hero-paper")?.getBoundingClientRect().height || 0),
    stageH: Math.round(document.querySelector(".ai-stage")?.getBoundingClientRect().height || 0),
    deckW: Math.round(document.querySelector(".ai-deck")?.getBoundingClientRect().width || 0),
    schedW: Math.round(document.querySelector(".sched-card")?.getBoundingClientRect().width || 0),
    schedH: Math.round(document.querySelector(".sched-card")?.getBoundingClientRect().height || 0),
  }));
  check(`视口 ${vp.w} 无横向溢出`, ov.dx <= 1, ov);
  await page.screenshot({ path: `${OUT}/home-${vp.name}.png` });
}

// 英文版截图（1440）
await page.setViewport({ width: 1440, height: 900 });
await page.evaluate(() => localStorage.setItem("cet.login.lang", "en"));
await page.goto(BASE + "/", { waitUntil: "networkidle2" });
await sleep(1700);
const enInfo = await page.evaluate(() => ({
  deckTitle: document.querySelector(".ai-deck h2")?.textContent,
  schedTitle: document.querySelector(".sched-title")?.textContent,
  badge: document.querySelector(".sched-badge")?.textContent,
  dx: document.documentElement.scrollWidth - window.innerWidth,
  schedCardH: Math.round(document.querySelector(".sched-card")?.getBoundingClientRect().height || 0),
  deckH: Math.round(document.querySelector(".ai-deck")?.getBoundingClientRect().height || 0),
}));
check("英文版内容与无溢出", /AI Study Insights/.test(enInfo.deckTitle || "") && /Dinosaurs/.test(enInfo.schedTitle || "") && enInfo.dx <= 1, enInfo);
await page.screenshot({ path: `${OUT}/home-1440-en.png` });
await page.evaluate(() => localStorage.setItem("cet.login.lang", "zh"));

await sleep(300);
console.log("\nconsole errors:", JSON.stringify(errors.slice(0, 8)));
check("无 console / page 报错", errors.length === 0, errors.length);

const failed = results.filter((r) => !r.pass);
console.log(`\n===== 汇总：${results.length - failed.length}/${results.length} 通过 =====`);
if (failed.length) console.log("失败项：", failed.map((f) => f.name).join(" | "));

await browser.close();
try { child.kill(); } catch {}
process.exit(failed.length ? 1 : 0);
