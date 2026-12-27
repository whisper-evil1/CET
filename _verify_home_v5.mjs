/**
 * 首页 Hero v5 验收（2026-12-24 反馈版）：
 *  - 标题上移出卡片；Hero 尺寸收紧；「今日任务」小栏与「学习工具」板块已移除
 *  - AI 轮播：无边界模糊（文字不可被糊）、横条多色、环形暖色彩、记忆曲线等比不压扁
 *  - 示例图标注：图 1/3/4 与零作答的图 2 必须带「示例图」角标；有真实数据的图 2 不带
 *  - 零作答图 2：示例曲线从左到右描出（stroke-dashoffset 1→0）并标注示例
 *  - 浅粉日程卡：默认 早上/中午/晚上 三段 5 个任务、卡片内可上下滑动、无小字备注；
 *    标题改为「日程表」并删掉书名/副标题；连续登录天数为服务端真实数据（LoginDay 表）；
 *    约 N 分钟 = 任务时长实时合计
 *  - 首页环境背景：动态柔光画布（持续变形）+ 跟随鼠标的浅天蓝光晕；静态纸感光斑已隐藏
 *  - 零作答示例图改为淡黄奶油立体框（纸白→淡黄渐变 + 琥珀金曲线 + 浅黄远山），不再用暖棕/深蓝黑
 *  - 语言：默认中文、顶部无切换；切换按钮只在登录页；首页无星点、无鼠标拖尾
 *  - GET /api/stats/daily 真值与柱图从 0 长高、日程交互/持久化、6 视口、英文版
 *
 * 数据隔离：复制本机运行时库（~/.cet-data/cet.db）到 _shots/home-v5/verify.db，
 * 在副本里建两个验证账号（daily@cet.local 带 7 天跨日作答、daily-empty@cet.local 零作答），
 * 通过 CET_DB_URL 让 server.cjs 连副本跑 —— 不污染演示账号与线上数据。
 */
import puppeteer from "puppeteer-core";
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);
const bcrypt = require("bcryptjs");

const PORT = 4080;
const BASE = `http://127.0.0.1:${PORT}`;
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = "_shots/home-v5";
fs.mkdirSync(OUT, { recursive: true });

/* ---------------- 1. 准备隔离库 + 种子数据 ---------------- */
const SRC_DB = path.join(os.homedir(), ".cet-data", "cet.db");
const TMP_DB = path.join(process.cwd(), OUT, "verify.db");
if (!fs.existsSync(SRC_DB)) throw new Error(`找不到运行时库：${SRC_DB}`);
fs.copyFileSync(SRC_DB, TMP_DB);
const DB_URL = `file:${TMP_DB.replace(/\\/g, "/")}`;
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient({ datasources: { db: { url: DB_URL } } });

const USER_MAIN = "daily@cet.local";
const USER_EMPTY = "daily-empty@cet.local";
const PASS = "daily1234";
const STORE_KEY = "cet.home.schedule.v2";

// 相对今天的天数偏移 → [作答题数, 答对题数]；offset 5 故意留空验证「无作答 = 空柱 + —」
const PLAN = {
  6: [4, 2],
  4: [5, 3],
  3: [5, 4],
  2: [5, 2],
  1: [4, 3],
  0: [3, 2],
};
const OFFSETS = [6, 5, 4, 3, 2, 1, 0];
const EXPECT = OFFSETS.map((off) => {
  const p = PLAN[off];
  if (!p) return { answered: 0, correct: 0, accuracy: null };
  return { answered: p[0], correct: p[1], accuracy: Math.round((p[1] / p[0]) * 100) };
});
const EXPECT_TOTAL = EXPECT.reduce((a, d) => ({ answered: a.answered + d.answered, correct: a.correct + d.correct }), { answered: 0, correct: 0 });
const EXPECT_ACC = Math.round((EXPECT_TOTAL.correct / EXPECT_TOTAL.answered) * 100);
// 柱高公式独立实现：无数据 4px 占位；有数据 max(6, round(acc/100*96))
const expectPx = (acc) => (acc === null ? 4 : Math.max(6, Math.round((acc / 100) * 96)));

const TZ_MS = 8 * 3600 * 1000; // UTC+8（与产品口径一致，脚本独立计算）
const now0 = new Date();
const todayIdx = Math.floor((now0.getTime() + TZ_MS) / 86400000);
const keyOfIdx = (idx) => new Date(idx * 86400000).toISOString().slice(0, 10);
const keyOfOff = (off) => keyOfIdx(todayIdx - off); // todayIdx 往前 off 天的 UTC+8 日键
const todayKey = keyOfIdx(todayIdx);
const atLocal = (idx, hour, minute = 0) => new Date(idx * 86400000 - TZ_MS + hour * 3600000 + minute * 60000);

const hash = bcrypt.hashSync(PASS, 10);
await prisma.user.deleteMany({ where: { email: { in: [USER_MAIN, USER_EMPTY] } } });
const qs = await prisma.question.findMany({ take: 80, select: { id: true }, orderBy: { id: "asc" } });
if (qs.length < 30) throw new Error(`题库题目不足（${qs.length}），无法种 26 条作答`);
// 注册日设到 30 天前：模拟老用户（当天注册的账号没有更早的历史可回填，测不到回填路径）
await prisma.user.create({ data: { id: "user-daily-verify", email: USER_MAIN, password: hash, name: "逐日验证", createdAt: atLocal(todayIdx - 30, 9, 0) } });
await prisma.user.create({ data: { id: "user-daily-empty", email: USER_EMPTY, password: hash, name: "空记录验证", createdAt: atLocal(todayIdx - 30, 9, 0) } });
let cursor = 0;
for (const off of OFFSETS) {
  const p = PLAN[off];
  if (!p) continue;
  for (let j = 0; j < p[0]; j++) {
    await prisma.answer.create({
      data: {
        userId: "user-daily-verify",
        questionId: qs[cursor++].id,
        choice: "A",
        isCorrect: j < p[1],
        createdAt: atLocal(todayIdx - off, 9 + j, 30),
      },
    });
  }
}
const seededCount = await prisma.answer.count({ where: { userId: "user-daily-verify" } });
if (seededCount !== EXPECT_TOTAL.answered) throw new Error(`种子作答数不符：${seededCount} ≠ ${EXPECT_TOTAL.answered}`);
await prisma.$disconnect();
console.log(`seeded ${seededCount} answers for ${USER_MAIN}; today=${todayKey}; expected=${JSON.stringify(EXPECT.map((d) => d.accuracy))} total=${EXPECT_ACC}%`);

/* ---------------- 2. 起服务（连副本库） ---------------- */
const child = spawn(process.execPath, ["server.cjs"], {
  env: { ...process.env, PORT: String(PORT), CET_DB_URL: DB_URL },
  stdio: ["ignore", "pipe", "pipe"],
});
let log = "";
child.stdout.on("data", (d) => (log += d));
child.stderr.on("data", (d) => (log += d));
process.on("exit", () => { try { child.kill(); } catch {} });

let ready = false;
for (let i = 0; i < 1500; i++) {
  try {
    const r = await fetch(BASE + "/__boot", { signal: AbortSignal.timeout(400) });
    const j = await r.json();
    if (j.ready) { ready = true; break; }
    if (j.phase === "error") { console.log("boot error", j.error); break; }
  } catch {}
  await sleep(100);
}
if (!ready) { console.log(log.slice(-1500)); throw new Error("server not ready"); }
console.log("server ready");

/* Windows 本机 server.cjs 里的 `npm exec prisma db push` 会因 spawn EINVAL 被吞掉（Linux 线上正常），
   副本库还没建 LoginDay 表；这里对副本显式补一次 db push。
   不再手种 LoginDay：连续登录日走真实回填路径 —— 主账号的 26 条作答分布在 offset 0/1/2/3/4/6
   （offset 5 故意留空），回填后 LoginDay 应为 今天+前 4 天+6 天前+注册日 = 7 行，连续 5 天。
   Linux 上 server.cjs 启动时 backfill-login-days 脚本已先补好；Windows 上 db push 被吞、启动脚本跳过，
   由用户首次进首页时 getLoginStreak 的按需回填补上 —— 两条路径的断言一致。 */
{
  const out = spawnSync(process.platform === "win32" ? "npx.cmd" : "npx", ["prisma", "db", "push", "--skip-generate"], {
    env: { ...process.env, DATABASE_URL: DB_URL },
    encoding: "utf8",
    shell: process.platform === "win32",
  });
  if (out.status !== 0) console.log("verify db push failed:", (out.stderr || out.stdout || "").slice(-400));
}
console.log("expected backfilled login days:", [0, 1, 2, 3, 4, 6].map(keyOfOff).join(","));

/* ---------------- 3. 浏览器 ---------------- */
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
let page = await browser.newPage();
const errors = [];
const wire = (pg) => {
  pg.on("console", (m) => { if (m.type() === "error") errors.push("console:" + m.text().slice(0, 200)); });
  pg.on("pageerror", (e) => errors.push("PAGEERR " + String(e).slice(0, 200)));
  pg.on("response", (r) => { if (r.status() >= 400) errors.push(`resp ${r.status()} ${r.request().method()} ${r.url().replace(BASE, "")}`); });
};
wire(page);

const results = [];
const check = (name, pass, detail) => {
  results.push({ name, pass: !!pass, detail });
  console.log(pass ? "PASS" : "FAIL", name, detail !== undefined ? JSON.stringify(detail) : "");
};
const eqArr = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const jsonOf = async (url, pg = page) => pg.evaluate(async (u) => {
  const r = await fetch(u, { cache: "no-store" });
  const t = await r.text();
  let b = null;
  try { b = JSON.parse(t); } catch { b = t.slice(0, 80); }
  return { status: r.status, body: b };
}, url);

async function loginOn(pg, email, password) {
  await pg.goto(BASE + "/login", { waitUntil: "networkidle2", timeout: 60000 });
  await sleep(700);
  if (await pg.$('input[name="email"]')) {
    await pg.type('input[name="email"]', email, { delay: 4 });
    await pg.type('input[name="password"]', password, { delay: 4 });
    await Promise.all([
      pg.waitForNavigation({ waitUntil: "networkidle2", timeout: 30000 }).catch(() => null),
      pg.evaluate(() => document.querySelector("form")?.requestSubmit()),
    ]);
  }
  // 等登录后的跳转与二次重定向彻底落定，避免后续操作落在已分离的 frame 上
  for (let i = 0; i < 60; i++) {
    try {
      const done = await pg.evaluate(() => document.readyState === "complete" && !location.pathname.startsWith("/login"));
      if (done) break;
    } catch { /* 导航中，frame 暂时分离，稍后重试 */ }
    await sleep(250);
  }
  await sleep(600);
}

/**
 * 关闭星宠小店选宠弹层（首次访问空 localStorage 会自动弹出，遮住页面真实鼠标事件）。
 * 用 JS click 触发 React onClick：真实鼠标点击会被浮层外的指针监听吞掉（实测 puppeteer click 后仍开着）。
 */
async function closePetShop(pg) {
  for (let i = 0; i < 20; i++) {
    try {
      const closed = await pg.evaluate(() => {
        const btn = document.querySelector(".pet-shop-close");
        if (!btn) return true;
        btn.click();
        return false;
      });
      if (closed) return true;
      await sleep(300);
    } catch { /* 导航中，稍后重试 */ }
    await sleep(200);
  }
  return !(await pg.evaluate(() => !!document.querySelector(".pet-shop-close")));
}

/* ---------------- 4. 登录页：默认中文、语言按钮仍在这里、无拖尾画布、有星点 ---------------- */
{
  const loginPg = await browser.newPage();
  await loginPg.setViewport({ width: 1440, height: 900 });
  await loginPg.goto(BASE + "/login", { waitUntil: "networkidle2", timeout: 60000 });
  await sleep(700);
  const loginInfo = await loginPg.evaluate(() => ({
    lang: document.documentElement.lang,
    hasSwitch: !!document.querySelector(".auth-lang select"),
    canvas: document.querySelectorAll("canvas").length,
    meteor: !!document.querySelector(".auth-meteor"),
    stars: document.querySelectorAll(".auth-star").length,
    text: (document.querySelector("main")?.textContent || "").slice(0, 120),
  }));
  check(
    "登录页：默认中文、保留语言切换按钮、无鼠标拖尾画布、星点仍在",
    loginInfo.lang === "zh-CN" && loginInfo.hasSwitch && loginInfo.canvas === 0 && !loginInfo.meteor && loginInfo.stars > 20,
    { ...loginInfo, text: undefined },
  );
  await loginPg.close();
}

/* ---------------- 5. 登录（主验证账号）+ 不设语言（验证默认中文） ---------------- */
await page.setViewport({ width: 1440, height: 900 });
await loginOn(page, USER_MAIN, PASS);
await sleep(800);
// 无头 Chrome 实测：表单登录完成后，原 Page 的输入会话不再派发鼠标事件（新开页正常）。
// 换一个共享 Cookie 的新 Page 承载后续真实鼠标交互（悬停暂停、点击圆点依赖它）。
{
  const oldPage = page;
  page = await browser.newPage();
  wire(page);
  await page.setViewport({ width: 1440, height: 900 });
  await oldPage.close();
}
await page.goto(BASE + "/", { waitUntil: "networkidle2", timeout: 60000 });
await page.evaluate(() => {
  localStorage.removeItem("cet.login.lang"); // 不设语言 → 验证默认中文
  localStorage.removeItem("cet.home.schedule.v2");
});
await page.goto(BASE + "/", { waitUntil: "networkidle2", timeout: 60000 });
await sleep(1800);
const petClosed = await closePetShop(page);
if (!petClosed) console.log("WARN 星宠小店弹层未关闭");
await page.mouse.move(4, 4);
await sleep(400);

/* ---------------- 6. 首页静态结构：标题、尺寸、布局删减、语言、星点/拖尾 ---------------- */
const s = await page.evaluate(() => {
  const hero = document.querySelector(".hero-paper");
  const h1 = document.querySelector("h1");
  const main = document.querySelector("main");
  const stage = document.querySelector(".ai-stage");
  const sched = document.querySelector(".sched-card");
  const scroller = document.querySelector(".sched-scroll");
  const stageEls = [...document.querySelectorAll(".ai-stage *")];
  const blurEls = stageEls.filter((el) => {
    const cs = getComputedStyle(el);
    const v = cs.backdropFilter || cs.webkitBackdropFilter || "";
    return v && v !== "none";
  });
  return {
    h1: h1?.textContent?.trim(),
    lang: document.documentElement.lang,
    h1InHeroCard: !!(h1 && hero && hero.contains(h1)),
    h1Bottom: Math.round(h1?.getBoundingClientRect().bottom || 0),
    cardTop: Math.round(hero?.getBoundingClientRect().top || 0),
    heroH: Math.round(hero?.getBoundingClientRect().height || 0),
    stageH: Math.round(stage?.getBoundingClientRect().height || 0),
    deckW: Math.round(document.querySelector(".ai-deck")?.getBoundingClientRect().width || 0),
    schedW: Math.round(sched?.getBoundingClientRect().width || 0),
    schedH: Math.round(sched?.getBoundingClientRect().height || 0),
    slides: document.querySelectorAll(".ai-slide").length,
    dots: document.querySelectorAll(".ai-dot").length,
    edges: document.querySelectorAll(".ai-edge").length,
    blurEls: blurEls.length,
    barLabelFilter: (() => { const el = document.querySelector(".ai-bar-label"); if (!el) return null; const cs = getComputedStyle(el); return { filter: cs.filter, opacity: cs.opacity, visibility: cs.visibility }; })(),
    schedGroups: [...document.querySelectorAll(".sched-group-tag")].map((x) => x.textContent?.trim()),
    schedItems: document.querySelectorAll(".sched-item").length,
    schedTitle: document.querySelector(".sched-title")?.textContent,
    schedSubCount: document.querySelectorAll(".sched-sub, .sched-sub-in").length,
    schedStreak: document.querySelector(".sched-streak")?.textContent?.replace(/\s+/g, " ").trim(),
    schedDate: document.querySelector(".sched-date")?.textContent?.replace(/\s+/g, " ").trim(),
    schedHasBook: /Dinosaurs|启航日|三天精读|三日精读/.test(sched?.textContent || ""),
    ambient: (() => {
      const a = document.querySelector(".home-ambient");
      const c = document.querySelector(".home-ambient-canvas");
      const g = document.querySelector(".home-ambient-glow");
      if (!a || !c) return { exists: false };
      const cs = getComputedStyle(a);
      const cb = c.getBoundingClientRect();
      const fb = getComputedStyle(a, "::before");
      // 画布是否真的出了像素（没画出来时 CSS 兜底柔光必须仍在）
      let painted = 0;
      try {
        const ctx = c.getContext("2d");
        if (ctx) {
          const d = ctx.getImageData(0, 0, c.width, c.height).data;
          for (let i = 3; i < d.length; i += 4) if (d[i] > 0) painted++;
        }
      } catch {}
      return {
        exists: true,
        pe: cs.pointerEvents,
        pos: cs.position,
        canvasW: c.width,
        canvasH: c.height,
        cssW: Math.round(cb.width),
        cssH: Math.round(cb.height),
        mainBefore: main ? getComputedStyle(main, "::before").display : null,
        glow: !!g,
        glowInAmbient: !!g && !!g.closest(".home-ambient"),
        glowZ: g ? getComputedStyle(g).zIndex : null,
        ambientBeforeMain: !!(a && main && a.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING),
        live: a.classList.contains("home-ambient--live"),
        painted,
        fallbackBg: (fb.backgroundImage || "").slice(0, 1200),
        fallbackDisplay: fb.display,
        canvasTop: getComputedStyle(c).top,
        canvasLeft: getComputedStyle(c).left,
      };
    })(),
    schedBorder: sched ? getComputedStyle(sched).borderTopColor : null,
    schedBg: sched ? getComputedStyle(sched).backgroundImage.slice(0, 400) : null,
    scroll: scroller ? { overflowY: getComputedStyle(scroller).overflowY, sh: scroller.scrollHeight, ch: scroller.clientHeight } : null,
    itemNotes: document.querySelectorAll(".sched-item-note").length,
    heroText: hero?.textContent?.replace(/\s+/g, " ").trim() || "",
    toolGlass: document.querySelectorAll(".tool-glass").length,
    mainText: main?.textContent || "",
    homeStars: document.querySelectorAll(".home-stars, .auth-stars, .home-stars-top").length,
    homeMeteor: [...document.querySelectorAll(".auth-meteor, canvas")].filter((el) => !el.classList.contains("home-ambient-canvas")).length,
    headerSwitch: document.querySelectorAll("header .site-lang, header select").length,
    homePage: (() => {
      const h = document.querySelector("header.sticky");
      if (!hero) return null;
      const hc = getComputedStyle(hero);
      const hd = h ? getComputedStyle(h) : null;
      return {
        isHomePage: !!document.querySelector(".home-page"),
        heroBg: hc.backgroundColor,
        heroBgImg: hc.backgroundImage.slice(0, 300),
        heroBackdrop: hc.backdropFilter || "none",
        heroShadow: hc.boxShadow,
        headerBg: hd ? hd.backgroundColor : null,
        headerBd: hd ? hd.backdropFilter || "none" : null,
      };
    })(),
    homePage: (() => {
      const h = document.querySelector("header.sticky");
      if (!hero) return null;
      const hc = getComputedStyle(hero);
      const hd = h ? getComputedStyle(h) : null;
      return {
        isHomePage: !!document.querySelector(".home-page"),
        heroBg: hc.backgroundColor,
        heroBgImg: hc.backgroundImage.slice(0, 300),
        heroBackdrop: hc.backdropFilter || "none",
        heroShadow: hc.boxShadow,
        headerBg: hd ? hd.backgroundColor : null,
        headerBd: hd ? hd.backdropFilter || "none" : null,
      };
    })(),
    overflowX: document.documentElement.scrollWidth - window.innerWidth,
    kicker: document.querySelector(".ai-deck-kicker")?.textContent,
    titleInDeck: document.querySelector(".ai-deck h2")?.textContent,
    kv: [...document.querySelectorAll("footer a, footer span")].map((x) => x.textContent?.trim()).join(" | "),
  };
});
console.log("structure:", JSON.stringify({ ...s, heroText: undefined, mainText: undefined }));
check("默认中文：文档语言 zh-CN、标题与导航中文", s.lang === "zh-CN" && s.h1 === "用英语，讲好中国故事" && s.titleInDeck === "AI 学习分析", { lang: s.lang, h1: s.h1, deck: s.titleInDeck, kicker: s.kicker });
check("标题已移出 Hero 卡片外", s.h1InHeroCard === false && s.h1Bottom <= s.cardTop + 2, { h1Bottom: s.h1Bottom, cardTop: s.cardTop });
check("Hero 卡片收紧（不臃肿）", s.heroH >= 320 && s.heroH <= 480, { heroH: s.heroH, stageH: s.stageH, schedW: s.schedW, schedH: s.schedH });
check("AI 轮播 4 张 + 4 圆点", s.slides === 4 && s.dots === 4, { slides: s.slides, dots: s.dots });
check("舞台不再有边界模糊遮罩（文字/数值不糊）", s.edges === 0 && s.blurEls === 0 && s.barLabelFilter?.filter === "none" && s.barLabelFilter?.opacity === "1", { edges: s.edges, blurEls: s.blurEls, barLabelFilter: s.barLabelFilter });
check("顶部导航不再有语言切换；首页无星点、无拖尾画布", s.headerSwitch === 0 && s.homeStars === 0 && s.homeMeteor === 0, { headerSwitch: s.headerSwitch, homeStars: s.homeStars, homeMeteor: s.homeMeteor });
check("已移除「今日任务」小栏与「学习工具」板块", !/限时阅读 5 题|改写或创作一次|今日进度|学习工具|生词本 · 收藏生词/.test(s.mainText) && s.toolGlass === 0 && !/今日/.test(s.heroText), { toolGlass: s.toolGlass });
check("日程表：更浅的粉卡 + 默认 3 段（早上/中午/晚上）+ 5 个任务 + 无小字备注", eqArr(s.schedGroups, ["早上", "中午", "晚上"]) && s.schedItems === 5 && /^rgb\(249, 228, 235\)$/.test(s.schedBorder || "") && /255, 252, 253|254, 246, 249/.test(s.schedBg || "") && s.itemNotes === 0, { groups: s.schedGroups, items: s.schedItems, border: s.schedBorder, bg: s.schedBg, notes: s.itemNotes });
check("日程卡标题改为「日程表」，书名与副标题区已删（卡内无 Dinosaurs/启航日/三天精读）", s.schedTitle === "日程表" && s.schedSubCount === 0 && s.schedHasBook === false, { title: s.schedTitle, sub: s.schedSubCount, hasBook: s.schedHasBook });
check("连续登录天数为服务端真实数据（历史作答回填 + 今天自动补记 → 连续 5 天）", s.schedStreak === "连续 5 天", { streak: s.schedStreak });
{
  // 历史登录日回填落库核对：LoginDay 里应恰好是 作答日（offset 0/1/2/3/4/6）+ 注册日（30 天前），
  // 不存在的第 5 天不能被凭空补出来，且每天只有一行。
  const probe = new PrismaClient({ datasources: { db: { url: DB_URL } } });
  const rows = await probe.loginDay.findMany({
    where: { userId: "user-daily-verify" },
    select: { day: true },
    orderBy: { day: "desc" },
  });
  await probe.$disconnect();
  const days = rows.map((r) => r.day);
  const expectDays = [0, 1, 2, 3, 4, 6, 30].map(keyOfOff).sort().reverse();
  check("历史登录日回填：作答日 + 注册日写入 LoginDay，断档那天不补、无重复行", eqArr(days, expectDays), { got: days, expect: expectDays });
}
check("约 N 分钟为任务时长实时合计（默认 10+10+20+15+20 = 75 分钟）", /约 75 分钟/.test(s.schedDate || ""), { date: s.schedDate });
check("首页环境背景：动态柔光画布铺满视口且不拦截点击，静态纸感光斑已隐藏", s.ambient.exists && s.ambient.pe === "none" && s.ambient.pos === "fixed" && s.ambient.canvasW > 50 && s.ambient.canvasH > 50 && s.ambient.cssW >= 1440 && s.ambient.cssH >= 900 && s.ambient.mainBefore === "none" && s.ambient.glow, s.ambient);
check("光晕在背景层（与画布同在 .home-ambient、DOM 在 main 之前、无 z-index 抬起），不盖在组件上", s.ambient.glowInAmbient && s.ambient.glowZ === "auto" && s.ambient.ambientBeforeMain === true, { glowInAmbient: s.ambient.glowInAmbient, glowZ: s.ambient.glowZ, ambientBeforeMain: s.ambient.ambientBeforeMain });
check(
  "背景画布真实出图 → 标记 --live、CSS 兜底柔光收起（兜底只留给画布没画出来的环境）",
  s.ambient.live === true && s.ambient.painted > 1000 && s.ambient.fallbackDisplay === "none" &&
    /radial-gradient/.test(s.ambient.fallbackBg || "") && /rgba\(251, 240, 186, 0\.3\)/.test(s.ambient.fallbackBg || "") &&
    s.ambient.canvasTop === "0px" && s.ambient.canvasLeft === "0px",
  { live: s.ambient.live, painted: s.ambient.painted, fallbackDisplay: s.ambient.fallbackDisplay, fallbackBg: (s.ambient.fallbackBg || "").slice(0, 200), canvasTop: s.ambient.canvasTop },
);
{
  // 画布没跑成（拿不到上下文 / 脚本失败 / 老内核）时：撤掉 --live，CSS 兜底四色柔光必须顶上来
  const fbProbe = await page.evaluate(() => {
    const a = document.querySelector(".home-ambient");
    a.classList.remove("home-ambient--live");
    const cs = getComputedStyle(a, "::before");
    const r = { display: cs.display, opacity: cs.opacity, bg: (cs.backgroundImage || "").slice(0, 1200), w: a.clientWidth, h: a.clientHeight };
    a.classList.add("home-ambient--live");
    return r;
  });
  check(
    "无画布兜底：CSS ::before 四团淡色柔光（淡黄/淡粉/淡绿/淡蓝）铺满视口，脚本失效也有背景",
    fbProbe.display !== "none" && fbProbe.w >= 1440 && fbProbe.h >= 900 &&
      /rgba\(251, 240, 186, 0\.3\)/.test(fbProbe.bg) && /rgba\(251, 208, 220, 0\.3\)/.test(fbProbe.bg) &&
      /rgba\(202, 234, 210, 0\.28\)/.test(fbProbe.bg) && /rgba\(192, 220, 243, 0\.3\)/.test(fbProbe.bg),
    fbProbe,
  );
  // 老内核降级（html[data-css-fallback]）：body 不能有不透明底，否则会盖住 z-index:-1 的背景层
  const legacyProbe = await page.evaluate(() => {
    document.documentElement.setAttribute("data-css-fallback", "1");
    const htmlBg = getComputedStyle(document.documentElement).backgroundColor;
    const bodyBg = getComputedStyle(document.body).backgroundColor;
    document.documentElement.removeAttribute("data-css-fallback");
    return { htmlBg, bodyBg };
  });
  check(
    "老内核降级背景：纸底在 html（rgb(250, 248, 243)）、body 透明，不盖住 z-index:-1 四色背景层",
    legacyProbe.htmlBg === "rgb(250, 248, 243)" && legacyProbe.bodyBg === "rgba(0, 0, 0, 0)",
    legacyProbe,
  );
}
check(
  "首页组件不透出背景动效：hero 卡为不透明实底且无 backdrop 取样，页头为实色纸底",
  !!s.homePage && s.homePage.isHomePage &&
    /^rgb\(/.test(s.homePage.heroBg || "") && !/rgba/.test(s.homePage.heroBg || "") &&
    /rgb\(255, 254, 251\).*rgb\(251, 247, 239\)/.test(s.homePage.heroBgImg || "") &&
    s.homePage.heroBackdrop === "none" &&
    /^rgb\(250, 248, 243\)$/.test(s.homePage.headerBg || "") && s.homePage.headerBd === "none",
  s.homePage,
);
check(
  "首页大框（hero 卡）立体纸板：3px/5px 厚边台阶 + 顶内高光 + 奶油外晕，比平面卡醒目",
  !!s.homePage && /rgb\(253, 248, 238\) 0px 1px 0px/.test(s.homePage.heroShadow || "") &&
    /rgb\(241, 229, 206\) 0px 4px 0px/.test(s.homePage.heroShadow || "") &&
    /rgb\(232, 217, 188\) 0px 7px 0px/.test(s.homePage.heroShadow || "") &&
    /rgba\(255, 246, 224, 0\.42\) 0px 0px 0px 5px/.test(s.homePage.heroShadow || "") &&
    /inset/.test(s.homePage.heroShadow || ""),
  { shadow: s.homePage?.heroShadow },
);
check("日程卡内部可上下滑动（内容高于可视区、overflow-y auto）", s.scroll?.overflowY === "auto" && s.scroll.sh > s.scroll.ch + 10, s.scroll);
check("1440 无横向溢出", s.overflowX <= 1, { overflowX: s.overflowX });

const scrollTest = await page.evaluate(() => {
  const el = document.querySelector(".sched-scroll");
  if (!el) return null;
  el.scrollTop = 60;
  const after = el.scrollTop;
  el.scrollTop = 0;
  return { after, before: 0 };
});
check("日程滚动区可实际滚动（scrollTop 生效）", scrollTest && scrollTest.after > 10, scrollTest);

/* 背景风吹画布：隔 1.2s 抽两帧算像素差——变形足够明显时大面积像素都在变，而不是只有边缘一点点 */
const motion = await page.evaluate(async () => {
  const c = document.querySelector(".home-ambient-canvas");
  if (!c || !c.width) return null;
  const snap = () => {
    const o = document.createElement("canvas");
    o.width = c.width;
    o.height = c.height;
    const x = o.getContext("2d");
    x.drawImage(c, 0, 0);
    return x.getImageData(0, 0, c.width, c.height).data;
  };
  const a = snap();
  await new Promise((r) => setTimeout(r, 1200));
  const b = snap();
  let changed = 0;
  let sum = 0;
  let n = 0;
  for (let i = 0; i < a.length; i += 4) {
    const d = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) + Math.abs(a[i + 3] - b[i + 3]);
    if (d > 24) changed++;
    sum += d;
    n++;
  }
  return { w: c.width, h: c.height, changedRatio: +(changed / n).toFixed(3), meanDiff: +(sum / n / 4).toFixed(2) };
});
check("背景风吹画布动态明显（1.2s 内 ≥30% 像素显著变化、平均通道差 ≥3）", !!motion && motion.changedRatio >= 0.3 && motion.meanDiff >= 3, motion);

/* 背景多色：按色相对 canvas 像素分 8 桶（每桶 45°），至少 4 个主要色相桶（占比 ≥6%）且 5 个色相出现，证明不是单色一片 */
const palette = await page.evaluate(() => {
  const c = document.querySelector(".home-ambient-canvas");
  if (!c || !c.width) return null;
  const o = document.createElement("canvas");
  o.width = c.width;
  o.height = c.height;
  const x = o.getContext("2d");
  x.drawImage(c, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height).data;
  const buckets = new Array(8).fill(0);
  let n = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 16) continue;
    const r = d[i], g = d[i + 1], b = d[i + 2];
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), dl = mx - mn;
    if (dl < 10) continue;
    let h;
    if (mx === r) h = ((g - b) / dl + 6) % 6;
    else if (mx === g) h = (b - r) / dl + 2;
    else h = (r - g) / dl + 4;
    buckets[Math.floor((h * 60) / 45) % 8]++;
    n++;
  }
  const shares = buckets.map((v) => (n ? +(v / n).toFixed(3) : 0));
  return { n, buckets: shares, major: shares.filter((s) => s >= 0.06).length, present: shares.filter((s) => s >= 0.02).length };
});
check("背景四色（色相直方图 ≥4 个主要色相桶各占 ≥6%：淡黄/淡粉/淡绿/淡蓝都在）", !!palette && palette.major >= 4 && palette.present >= 4, palette);

/* 鼠标光晕：小一圈的透亮天蓝（400px、天蓝 multiply、蓝通道 250 不发灰），移到哪跟到哪 */
const readGlow = () => page.evaluate(() => {
  const g = document.querySelector(".home-ambient-glow");
  if (!g) return null;
  const r = g.getBoundingClientRect();
  const cs = getComputedStyle(g);
  const m = (cs.backgroundImage || "").match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  return {
    op: cs.opacity,
    cx: Math.round(r.left + r.width / 2),
    cy: Math.round(r.top + r.height / 2),
    bg: (cs.backgroundImage || "").slice(0, 160),
    rgb: m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null,
    blend: cs.mixBlendMode,
    size: Math.round(r.width),
  };
});
await page.mouse.move(500, 320, { steps: 4 });
await sleep(700);
const glow1 = await readGlow();
await page.mouse.move(980, 560, { steps: 6 });
await sleep(1000);
const glow2 = await readGlow();
check(
  "鼠标光晕：400px 小一圈、透亮天蓝 multiply（蓝通道 250、比纸底只深一点点）、跟随指针",
  !!glow1 && !!glow2 && glow1.op === "1" && glow2.op === "1" &&
    glow1.size >= 360 && glow1.size <= 460 &&
    glow1.rgb && glow1.rgb[0] >= 100 && glow1.rgb[0] <= 150 && glow1.rgb[1] >= 180 && glow1.rgb[1] <= 215 && glow1.rgb[2] >= 230 && glow1.rgb[2] <= 255 &&
    (glow1.bg || "").includes("rgba(126, 200, 250, 0.32") && (glow1.bg || "").includes("rgba(118, 196, 248, 0.14)") && glow1.blend === "multiply" &&
    Math.abs(glow1.cx - 500) <= 60 && Math.abs(glow1.cy - 320) <= 60 &&
    Math.abs(glow2.cx - 980) <= 60 && Math.abs(glow2.cy - 560) <= 60 && glow2.cx > glow1.cx + 300,
  { glow1, glow2 },
);
await page.mouse.move(4, 4);
await sleep(300);

/* 学习线 3 张 + 创作 2 张卡片：边框改参考卡片的「白卡 + 浅灰粗环 + 内外两道细线」，圆角/水印/内容不变 */
const frameCards = await page.evaluate(() =>
  [...document.querySelectorAll(".home-frame-card")].map((el) => {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return {
      w: Math.round(r.width),
      h: Math.round(r.height),
      bg: cs.backgroundColor,
      bd: `${cs.borderTopWidth} ${cs.borderTopStyle} ${cs.borderTopColor}`,
      shadow: cs.boxShadow,
      radius: cs.borderTopLeftRadius,
    };
  }),
);
check(
  "学习线 3 张 + 创作 2 张卡片：白卡 + 浅灰粗描边环（5px 环 + 内外 1px 细线 rgb(217,219,218)），圆角 18px 不变",
  frameCards.length === 5 && frameCards.every((c) => c.bg === "rgb(255, 255, 255)" && c.bd === "1px solid rgb(217, 219, 218)" && c.radius === "18px" && c.shadow.includes("rgb(231, 233, 231) 0px 0px 0px 5px") && c.shadow.includes("rgb(217, 219, 218) 0px 0px 0px 6px") && c.w > 150 && c.h > 100),
  frameCards.map((c) => ({ w: c.w, h: c.h, bg: c.bg, bd: c.bd, radius: c.radius, shadow: c.shadow.slice(0, 110) })),
);

/* 学习线 3 张卡片的大字印：词/读/写 由带底色描边的小方块改为无边框浅色大字；鼠标移到卡片上时扭动 */
const seals0 = await page.evaluate(() =>
  [...document.querySelectorAll(".line-seal")].map((el) => {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const card = el.closest(".home-frame-card")?.getBoundingClientRect();
    return {
      text: (el.textContent || "").trim(),
      size: Math.round(parseFloat(cs.fontSize)),
      color: cs.color,
      font: cs.fontFamily,
      tf: cs.transform,
      bg: cs.backgroundColor,
      bd: `${cs.borderTopWidth} ${cs.borderTopStyle}`,
      shadow: cs.boxShadow,
      radius: cs.borderTopLeftRadius,
      w: Math.round(r.width),
      h: Math.round(r.height),
      overhang: card ? Math.round(card.left - r.left) : 0,
      topOverhang: card ? Math.round(card.top - r.top) : 0,
      cardOverflow: el.closest(".home-frame-card") ? getComputedStyle(el.closest(".home-frame-card")).overflow : "",
    };
  }),
);
const wantSeals = [
  { text: "词", color: "rgb(166, 223, 191)" },
  { text: "读", color: "rgb(247, 222, 160)" },
  { text: "写", color: "rgb(177, 216, 247)" },
];
check(
  "学习线条目：词/读/写 改为无边框浅色大字（78px、无底色/无描边/无圆角，浅绿/浅黄/浅蓝三色再浅一档，雅黑、摆正不倾斜、在卡片左上角略探出）",
  seals0.length === 3 &&
    seals0.every((s, i) => s.text === wantSeals[i].text && s.size === 78 && s.color === wantSeals[i].color && s.font.includes("Microsoft YaHei") && s.tf === "none" && s.topOverhang >= 4 && s.topOverhang <= 16 && s.overhang >= 6 && s.bg === "rgba(0, 0, 0, 0)" && s.bd === "0px solid" && s.shadow === "none" && s.radius === "0px" && s.w >= 60 && s.h >= 70 && s.overhang <= 16 && s.cardOverflow === "visible"),
  seals0,
);

const cardCenters = await page.evaluate(() =>
  [...document.querySelectorAll(".home-frame-card")].slice(0, 3).map((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }),
);
const readSeals = () =>
  page.evaluate(() =>
    [...document.querySelectorAll(".line-seal")].map((el) => {
      const cs = getComputedStyle(el);
      return { anim: cs.animationName, iter: cs.animationIterationCount, tf: cs.transform };
    }),
  );
await page.mouse.move(cardCenters[0].x, cardCenters[0].y, { steps: 5 });
await sleep(100);
const wobA = await readSeals();
await sleep(180);
const wobB = await readSeals();
await sleep(750);
const wobD = await readSeals();
await page.mouse.move(4, 4);
await sleep(200);
const wobC = await readSeals();
check(
  "鼠标移到卡片板块上：对应大字只跳一下（line-seal-pop 放大回弹、播放 1 次不循环），未悬停的两张静止，播完回到原位，移开后不残留动画",
  wobA[0].anim === "line-seal-pop" && wobA[0].iter === "1" && wobA[1].anim === "none" && wobB[1].anim === "none" && wobB[2].anim === "none" &&
    wobA[0].tf !== wobB[0].tf && wobB[1].tf === wobA[1].tf && wobB[2].tf === wobA[2].tf &&
    wobD[0].tf === wobA[1].tf &&
    wobC.every((s) => s.anim === "none"),
  { hovered: [wobA[0], wobB[0], wobD[0], wobC[0]], idle: [wobA[1], wobB[1]] },
);

/* ---------------- 7. 图表视觉：多色横条、暖色环形、示例图标注、等比记忆曲线 ---------------- */
const visual = await page.evaluate(() => {
  const slides = [...document.querySelectorAll(".ai-slide")];
  const barBgs = [...document.querySelectorAll(".ai-bar-fill")].map((el) => getComputedStyle(el).backgroundImage);
  const donutColors = [...document.querySelectorAll(".ai-donut-seg")].map((el) => el.getAttribute("stroke"));
  const memSvg = document.querySelector(".ai-mem-chart svg");
  const memBox = memSvg?.getBoundingClientRect();
  return {
    barBgs,
    distinctBars: new Set(barBgs).size,
    donutColors,
    memViewBox: memSvg?.getAttribute("viewBox"),
    memPAR: memSvg?.getAttribute("preserveAspectRatio"),
    memRatio: memBox && memBox.height ? +(memBox.width / memBox.height).toFixed(2) : null,
    memHeight: memBox ? Math.round(memBox.height) : null,
    memDays: [...document.querySelectorAll(".ai-mem-day")].map((x) => x.textContent?.trim()),
    slides: slides.map((sl) => ({
      badge: sl.querySelector(".ai-demo-badge")?.textContent?.trim() || null,
      demoChart: !!sl.querySelector(".ai-demo"),
      note: sl.querySelector(".ai-slide-note")?.textContent?.replace(/\s+/g, " ").trim() || null,
    })),
  };
});
console.log("visual:", JSON.stringify(visual).slice(0, 900));
check(
  "图 1 横条 5 色（不再单一灰色）",
  visual.distinctBars === 5 && visual.barBgs.every((v) => v.includes("gradient") && !v.includes("rgb(155, 148, 139)")),
  { distinctBars: visual.distinctBars, first: visual.barBgs[0]?.slice(0, 90) },
);
check(
  "图 3 环形换成暖色淡彩（淡粉/暖黄/淡蓝/淡绿）、去掉底部小字",
  eqArr(visual.donutColors, ["#ee8ca2", "#f0bb63", "#82b3e6", "#7fceac"]) && visual.slides[2].note === null,
  { donutColors: visual.donutColors, note: visual.slides[2].note },
);
check(
  "示例图标注：真实数据图 2 不带标，其余 3 张带「示例图」；三张示例解读以「示例」开头",
  visual.slides[0].badge === "示例图" && visual.slides[1].badge === null && visual.slides[2].badge === "示例图" && visual.slides[3].badge === "示例图" &&
    visual.slides[0].demoChart === false && visual.slides[1].demoChart === false &&
    /^示例解读/.test(visual.slides[0].note || "") && /^示例解读/.test(visual.slides[3].note || ""),
  visual.slides,
);
check(
  "记忆曲线等比渲染不压扁（viewBox 560×132、非 none 拉伸、高度 ≥110、5 个日标签）",
  visual.memViewBox === "0 0 560 132" && visual.memPAR !== "none" && visual.memRatio >= 3.9 && visual.memRatio <= 4.6 && visual.memHeight >= 110 &&
    eqArr(visual.memDays, ["1 天", "3 天", "7 天", "14 天", "30 天"]),
  { memViewBox: visual.memViewBox, memPAR: visual.memPAR, memRatio: visual.memRatio, memHeight: visual.memHeight, memDays: visual.memDays },
);

/* ---------------- 8. 后端接口 /api/stats/daily ---------------- */
const r7 = await jsonOf("/api/stats/daily?days=7");
const d7 = r7.body?.data;
check(
  "接口 GET /api/stats/daily?days=7 返回登录用户逐日数据",
  r7.status === 200 && r7.body?.code === 0 && d7?.range?.days === 7 && d7?.range?.tzOffsetMinutes === 480 &&
    eqArr(d7.days.map((d) => d.date), OFFSETS.map((o) => keyOfIdx(todayIdx - o))) &&
    eqArr(d7.days.map((d) => d.accuracy), EXPECT.map((e) => e.accuracy)) &&
    eqArr(d7.days.map((d) => d.answered), EXPECT.map((e) => e.answered)) &&
    eqArr(d7.days.map((d) => d.answered - d.correct), EXPECT.map((e) => e.answered - e.correct)) &&
    d7.range.from === keyOfIdx(todayIdx - 6) && d7.range.to === todayKey &&
    d7.answered === EXPECT_TOTAL.answered && d7.correct === EXPECT_TOTAL.correct && d7.accuracy === EXPECT_ACC,
  { status: r7.status, acc: d7?.days?.map((d) => d.accuracy), answered: d7?.days?.map((d) => d.answered), range: d7?.range, total: d7 ? [d7.answered, d7.correct, d7.accuracy] : null },
);
check(
  "接口 isToday 只在最后一天、weekday 与日期一致",
  d7?.days?.filter((d) => d.isToday).length === 1 && d7.days[6].isToday === true &&
    d7.days.every((d) => d.weekday === new Date(d.date + "T00:00:00Z").getUTCDay()),
  d7?.days?.map((d) => [d.date, d.weekday, d.isToday]),
);
const r3 = await jsonOf("/api/stats/daily?days=3");
check(
  "接口 days=3 返回最近 3 天（40/75/67，合计 12 题 7 对 58%）",
  r3.status === 200 && r3.body?.data?.days?.length === 3 &&
    eqArr(r3.body.data.days.map((d) => d.accuracy), EXPECT.slice(-3).map((e) => e.accuracy)) &&
    r3.body.data.answered === 12 && r3.body.data.correct === 7 && r3.body.data.accuracy === 58 &&
    r3.body.data.days[0].date === keyOfIdx(todayIdx - 2) && r3.body.data.days[2].isToday === true,
  r3.body?.data ? { acc: r3.body.data.days.map((d) => d.accuracy), t: [r3.body.data.answered, r3.body.data.correct, r3.body.data.accuracy] } : r3,
);
const badDays = {};
for (const q of ["abc", "0", "31", "999", ""]) {
  const r = await jsonOf("/api/stats/daily?days=" + q);
  badDays[q || "(empty)"] = { status: r.status, n: r.body?.data?.days?.length, days: r.body?.data?.days?.length };
}
check("接口 days 非法/越界回落 7（不 500）", Object.values(badDays).every((v) => v.status === 200 && v.n === 7), badDays);

const ctx = await (browser.createBrowserContext ? browser.createBrowserContext() : browser.createIncognitoBrowserContext());
const anon = await ctx.newPage();
await anon.goto(BASE + "/login", { waitUntil: "networkidle2" });
const rAnon = await jsonOf("/api/stats/daily?days=7", anon);
check("未登录访问接口返回 401（不泄漏他人数据）", rAnon.status === 401 && rAnon.body?.code === 4001 && rAnon.body?.data === null, rAnon);
await anon.close();
await ctx.close();

/* ---------------- 9. 首页柱图：渲染值 == 接口值 == 独立推算 ---------------- */
const domWeek = await page.evaluate(() => {
  const cols = [...document.querySelectorAll(".ai-col")];
  const noteEl = [...document.querySelectorAll(".ai-slide")][1]?.querySelector(".ai-slide-note");
  return {
    n: cols.length,
    val: cols.map((c) => c.querySelector(".ai-col-val")?.textContent?.trim()),
    day: cols.map((c) => c.querySelector(".ai-col-day")?.textContent?.trim()),
    h: cols.map((c) => c.style.getPropertyValue("--h").trim()),
    isNow: cols.map((c) => c.classList.contains("is-now")),
    isEmpty: cols.map((c) => c.classList.contains("is-empty")),
    title: cols.map((c) => c.getAttribute("title")),
    cap: document.querySelector(".ai-cols-cap")?.textContent?.replace(/\s+/g, " ").trim(),
    note: noteEl?.textContent?.replace(/\s+/g, " ").trim(),
    hasDemo: !!document.querySelector(".ai-demo"),
  };
});
const zhDay = ["日", "一", "二", "三", "四", "五", "六"];
const enDay = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const expectDays = OFFSETS.map((o) => zhDay[new Date(keyOfIdx(todayIdx - o) + "T00:00:00Z").getUTCDay()]);
// 最高分是哪天由 PLAN 独立推算（不依赖日期刚好是哪一天）
const bestIdx = EXPECT.reduce((bi, e, i) => (e.accuracy !== null && (bi < 0 || e.accuracy > EXPECT[bi].accuracy) ? i : bi), -1);
const bestWeekday = new Date(keyOfIdx(todayIdx - OFFSETS[bestIdx]) + "T00:00:00Z").getUTCDay();
const bestZh = zhDay[bestWeekday];
const bestEn = enDay[bestWeekday];
const bestAcc = EXPECT[bestIdx].accuracy;
const expectVals = EXPECT.map((e) => (e.accuracy === null ? "—" : `${e.accuracy}%`));
const expectH = EXPECT.map((e) => `${expectPx(e.accuracy)}px`);
check(
  "有作答账号：柱图 7 根柱的数值/星期/柱高/标题与真实数据逐项一致，且不显示示例图",
  domWeek.n === 7 && domWeek.hasDemo === false && eqArr(domWeek.val, expectVals) && eqArr(domWeek.day, expectDays) && eqArr(domWeek.h, expectH) &&
    domWeek.title[0].includes(keyOfIdx(todayIdx - 6)) && domWeek.title[1].includes("未作答") &&
    domWeek.title[6].includes(todayKey) && domWeek.title[6].includes("作答 3 题，正确率 67%"),
  { val: domWeek.val, day: domWeek.day, h: domWeek.h, title0: domWeek.title[0], title1: domWeek.title[1], title6: domWeek.title[6], hasDemo: domWeek.hasDemo },
);
check(
  "无作答日画空柱（第 2 根 is-empty=4px、「—」），今天 is-now 且唯一",
  eqArr(domWeek.isEmpty, EXPECT.map((e) => e.accuracy === null)) && eqArr(domWeek.isNow, OFFSETS.map((o) => o === 0)) && domWeek.h[1] === "4px",
  { isEmpty: domWeek.isEmpty, isNow: domWeek.isNow },
);
check(
  "底部说明按真实数据生成（合计 26 题 62%、最高分与对应星期、今天 67% 高于均值）+ 累计正确率",
  /累计正确率/.test(domWeek.cap || "") && /62%/.test(domWeek.cap || "") &&
    (domWeek.note || "").includes("近 7 天作答 26 题，正确率 62%") &&
    (domWeek.note || "").includes(`最高 ${bestAcc}%（周${bestZh}）`) &&
    (domWeek.note || "").includes("今天已做 3 题、正确率 67%，高于一周均值"),
  { cap: domWeek.cap, note: domWeek.note, expectedBest: `最高 ${bestAcc}%（周${bestZh}）` },
);

/* ---------------- 10. 自动轮播 + 悬停暂停 ---------------- */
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

const stage = await page.$(".ai-stage");
await page.evaluate(() => { document.documentElement.style.scrollBehavior = "auto"; });
await stage.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
await sleep(250);
let hoverOk = false;
let hoverAt = null;
for (let i = 0; i < 12; i++) {
  const c = await page.evaluate(() => {
    const r = document.querySelector(".ai-stage").getBoundingClientRect();
    const x = Math.round(r.left + r.width / 2);
    const y = Math.round(r.top + r.height / 2);
    const top = document.elementFromPoint(x, y);
    return { x, y, top: top ? `${top.tagName}.${String(top.className?.baseVal ?? top.className).slice(0, 40)}` : null };
  });
  await page.mouse.move(c.x, c.y, { steps: 4 });
  await sleep(200);
  const hover = await page.evaluate(() => !!document.querySelector(".ai-stage")?.matches(":hover"));
  hoverAt = { ...c, hover };
  hoverOk = hover;
  if (hoverOk) break;
}
const idxHover = await readIdx();
await sleep(5000);
const idxHover2 = await readIdx();
check("悬停暂停自动切换", hoverOk === true && idxHover === idxHover2, { hoverOk, idxHover, idxHover2, hoverAt });

// 若目标张已是激活态，先切到第 1 张让它移除 is-active 再切回，保证 CSS 动画重播
const gotoSlide = async (i) => {
  const cur = await readIdx();
  if (cur === i) {
    await page.evaluate(() => document.querySelectorAll(".ai-dot")[0].click());
    await sleep(200);
  }
  await page.evaluate((n) => document.querySelectorAll(".ai-dot")[n].click(), i);
};

/* ---------------- 11. 柱图入场动画：从 0 升到真实目标高度 ---------------- */
await gotoSlide(1);
await sleep(140);
const earlyBars = await page.evaluate(() => [...document.querySelectorAll(".ai-slide.is-active .ai-col-bar")].map((b) => Math.round(b.getBoundingClientRect().height)));
await sleep(1700);
const lateBars = await page.evaluate(() => [...document.querySelectorAll(".ai-slide.is-active .ai-col-bar")].map((b) => Math.round(b.getBoundingClientRect().height)));
const targetPx = EXPECT.map((e) => expectPx(e.accuracy));
check(
  "柱状图从 0 升到真实目标高度（终态 == 推算值）",
  earlyBars.length === 7 && eqArr(lateBars, targetPx) && earlyBars[0] < targetPx[0] * 0.6 && earlyBars[6] < targetPx[6] * 0.3 && earlyBars.every((h, i) => h <= targetPx[i]),
  { earlyBars, lateBars, targetPx },
);
const emptyBarMid = await page.evaluate(() => {
  const col = document.querySelectorAll(".ai-slide.is-active .ai-col")[1];
  return col ? Math.round(col.querySelector(".ai-col-bar").getBoundingClientRect().height) : null;
});
check("空柱（无作答日）不随动画长高，稳定 4px", emptyBarMid === 4 && earlyBars[1] <= 4 && lateBars[1] === 4, { early: earlyBars[1], mid: emptyBarMid, late: lateBars[1] });
await page.screenshot({ path: `${OUT}/slide2-chart-1440.png`, clip: { x: 0, y: 0, width: 1440, height: 900 } });

/* ---------------- 12. 环形图 / 记忆曲线动画 ---------------- */
await gotoSlide(2);
await sleep(150);
const earlyDonut = await page.evaluate(() => [...document.querySelectorAll(".ai-slide.is-active .ai-donut-seg")].map((c) => getComputedStyle(c).strokeDasharray));
await sleep(1700);
const lateDonut = await page.evaluate(() => [...document.querySelectorAll(".ai-slide.is-active .ai-donut-seg")].map((c) => getComputedStyle(c).strokeDasharray));
check("环形图逐段画出（4 段依次从 0 画出）", lateDonut.length === 4 && lateDonut.every((v) => parseFloat(v) > 10) && parseFloat(earlyDonut[0] || "0") < 20, { earlyDonut, lateDonut });
await page.screenshot({ path: `${OUT}/slide3-donut-1440.png`, clip: { x: 0, y: 0, width: 1440, height: 900 } });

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
check("记忆曲线从左到右描出（stroke-dashoffset 1 → 0）", earlyLine !== null && earlyLine > 0.4 && lateLine.off !== null && lateLine.off < 0.05, { earlyLine, lateLine: lateLine.off });
await page.screenshot({ path: `${OUT}/slide4-memory-1440.png`, clip: { x: 0, y: 0, width: 1440, height: 900 } });

await page.evaluate(() => document.querySelectorAll(".ai-dot")[0].click());
await page.mouse.move(4, 4);
await sleep(1300);

/* ---------------- 13. 日程交互 ---------------- */
const p0 = await page.evaluate(() => ({
  pct: document.querySelector(".sched-progress-pct")?.textContent,
  tx: document.querySelector(".sched-progress-tx")?.textContent,
}));
await page.evaluate(() => document.querySelector(".sched-check").click());
await sleep(300);
const p1 = await page.evaluate(() => ({
  pct: document.querySelector(".sched-progress-pct")?.textContent,
  tx: document.querySelector(".sched-progress-tx")?.textContent,
  stored: !!localStorage.getItem("cet.home.schedule.v2"),
  done: document.querySelector(".sched-check")?.classList.contains("is-done"),
}));
check("勾选任务更新进度并落盘（v2）", p0.pct === "0%" && p1.pct === "20%" && /1 \/ 5/.test(p1.tx || "") && p1.stored && p1.done, { p0, p1 });

await page.evaluate(() => document.querySelector(".sched-group .sched-group-head .sched-dot-btn").click());
await sleep(200);
const swCount = await page.evaluate(() => document.querySelectorAll(".sched-swatches .sched-swatch").length);
await page.evaluate(() => document.querySelectorAll(".sched-swatches .sched-swatch")[2].click());
await sleep(300);
const colorInfo = await page.evaluate(() => {
  const g = document.querySelector(".sched-group");
  return { sc: g.style.getPropertyValue("--sc"), firstItemSc: g.querySelector(".sched-item").style.getPropertyValue("--sc") };
});
check("修改分组颜色（早上→青绿，组内任务联动）", swCount === 6 && colorInfo.sc === "#3f8f6b" && colorInfo.firstItemSc === "#3f8f6b", colorInfo);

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

await page.evaluate(() => document.querySelector(".sched-edit").click());
await sleep(300);
const editOpen = await page.evaluate(() => ({
  inputs: document.querySelectorAll(".sched-card input").length,
  finish: document.querySelector(".sched-edit")?.textContent,
  adds: [...document.querySelectorAll(".sched-add")].map((b) => b.textContent),
  noteInputs: document.querySelectorAll(".sched-item-note-in, .sched-item-note").length,
  titleInputs: document.querySelectorAll(".sched-title-in, .sched-sub-in").length,
  streakInputs: document.querySelectorAll(".sched-streak-in").length,
  badgeInput: !!document.querySelector(".sched-badge-in"),
}));
// 改 Day 标签
await page.evaluate(() => {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
  const inp = document.querySelector(".sched-badge-in");
  set.call(inp, "Day 108");
  inp.dispatchEvent(new Event("input", { bubbles: true }));
});
await sleep(200);
// 把中午「精读前 1/3」的时长从 15–20 分钟（按 20 计）改成 30 分钟 → 合计 75-20+30 = 85
await page.evaluate(() => {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
  const row = [...document.querySelectorAll(".sched-item")].find((li) =>
    (li.querySelector(".sched-item-title-in")?.value || "").includes("精读前 1/3"),
  );
  const inp = row?.querySelector(".sched-item-min-in");
  set.call(inp, "30 分钟");
  inp.dispatchEvent(new Event("input", { bubbles: true }));
});
await sleep(300);
const minsAfterEdit = await page.evaluate(() => ({
  date: document.querySelector(".sched-date")?.textContent?.replace(/\s+/g, " ").trim(),
  title: document.querySelector(".sched-title")?.textContent,
}));
check("改任务时长后「约 N 分钟」实时重算（75-20+30 = 85）", /约 85 分钟/.test(minsAfterEdit.date || "") && minsAfterEdit.title === "日程表", minsAfterEdit);
await page.evaluate(() => {
  const adds = [...document.querySelectorAll(".sched-add")];
  adds[0].click();
});
await sleep(300);
const editAfter = await page.evaluate(() => ({
  title: document.querySelector(".sched-title")?.textContent,
  badgeVal: document.querySelector(".sched-badge-in")?.value,
  date: document.querySelector(".sched-date")?.textContent?.replace(/\s+/g, " ").trim(),
  items: document.querySelectorAll(".sched-item").length,
  count: document.querySelector(".sched-progress-tx")?.textContent,
}));
check(
  "编辑日程：改 Day 标签 + 添加任务（+15 分钟 → 约 100 分钟），没有标题/连续天数/备注输入框",
  editOpen.finish === "完成" && editOpen.adds.length >= 3 && editOpen.noteInputs === 0 &&
    editOpen.titleInputs === 0 && editOpen.streakInputs === 0 && editOpen.badgeInput &&
    editAfter.title === "日程表" && editAfter.badgeVal === "Day 108" && editAfter.items === 6 &&
    /6/.test(editAfter.count || "") && /约 100 分钟/.test(editAfter.date || ""),
  { editOpen, editAfter },
);
await page.screenshot({ path: `${OUT}/edit-mode-1440.png`, clip: { x: 0, y: 0, width: 1440, height: 900 } });

await page.evaluate(() => document.querySelector(".sched-edit").click());
await sleep(300);
const finished = await page.evaluate(() => ({
  title: document.querySelector(".sched-title")?.textContent,
  badge: document.querySelector(".sched-badge")?.textContent,
  date: document.querySelector(".sched-date")?.textContent?.replace(/\s+/g, " ").trim(),
  streak: document.querySelector(".sched-streak")?.textContent?.replace(/\s+/g, " ").trim(),
  stillEdit: !!document.querySelector(".sched-badge-in"),
}));
check("退出编辑：标题仍是「日程表」，显示新 Day 标签 / 实时合计分钟 / 真实连续登录天数", finished.title === "日程表" && finished.badge === "Day 108" && !finished.stillEdit && /约 100 分钟/.test(finished.date || "") && finished.streak === "连续 5 天", finished);

await page.reload({ waitUntil: "networkidle2" });
await sleep(1800);
const afterReload = await page.evaluate(() => {
  let stored = null;
  try {
    const raw = JSON.parse(localStorage.getItem("cet.home.schedule.v2") || "null");
    stored = raw ? { keys: Object.keys(raw).sort(), hasStreak: "streak" in raw, hasTitle: "title" in raw } : null;
  } catch {}
  return {
    title: document.querySelector(".sched-title")?.textContent,
    badge: document.querySelector(".sched-badge")?.textContent,
    date: document.querySelector(".sched-date")?.textContent?.replace(/\s+/g, " ").trim(),
    streak: document.querySelector(".sched-streak")?.textContent?.replace(/\s+/g, " ").trim(),
    pct: document.querySelector(".sched-progress-pct")?.textContent,
    firstGroupSc: document.querySelector(".sched-group")?.style.getPropertyValue("--sc"),
    secondItemSc: document.querySelectorAll(".sched-group .sched-item")[1]?.style.getPropertyValue("--sc"),
    items: document.querySelectorAll(".sched-item").length,
    weekVal: [...document.querySelectorAll(".ai-col-val")].map((x) => x.textContent.trim()),
    stored,
  };
});
check(
  "刷新后勾选/颜色/Day 标签/时长仍保留；连续登录与分钟合计仍是实时值且不存 localStorage",
  afterReload.title === "日程表" && afterReload.badge === "Day 108" && afterReload.pct === "17%" &&
    afterReload.firstGroupSc === "#3f8f6b" && afterReload.secondItemSc === "#4f8bb0" && afterReload.items === 6 &&
    /约 100 分钟/.test(afterReload.date || "") && afterReload.streak === "连续 5 天" &&
    !!afterReload.stored && eqArr(afterReload.stored.keys, ["badge", "groups"]) && !afterReload.stored.hasStreak && !afterReload.stored.hasTitle &&
    eqArr(afterReload.weekVal, expectVals),
  afterReload,
);

await page.evaluate(() => localStorage.removeItem("cet.home.schedule.v2"));

/* ---------------- 14. 零作答账号：示例图（标注示例 + 曲线从 0 描出） ---------------- */
const ctx2 = await (browser.createBrowserContext ? browser.createBrowserContext() : browser.createIncognitoBrowserContext());
const emptyLogin = await ctx2.newPage();
await emptyLogin.setViewport({ width: 1440, height: 900 });
await loginOn(emptyLogin, USER_EMPTY, PASS);
await sleep(600);
const empty = await ctx2.newPage();
wire(empty);
await empty.setViewport({ width: 1440, height: 900 });
await empty.goto(BASE + "/", { waitUntil: "networkidle2", timeout: 60000 });
await sleep(1600);
await closePetShop(empty);
// 鼠标悬停舞台暂停自动轮播
let emptyHover = false;
for (let i = 0; i < 8; i++) {
  const c = await empty.evaluate(() => {
    const r = document.querySelector(".ai-stage").getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
  });
  await empty.mouse.move(c.x, c.y, { steps: 3 });
  await sleep(200);
  emptyHover = await empty.evaluate(() => !!document.querySelector(".ai-stage")?.matches(":hover"));
  if (emptyHover) break;
}
await empty.evaluate(() => document.querySelectorAll(".ai-dot")[1].click());
await sleep(160);
const demoEarly = await empty.evaluate(() => {
  const sl = document.querySelector(".ai-slide.is-active");
  const line = sl?.querySelector(".ai-demo-line");
  const area = sl?.querySelector(".ai-demo-area");
  return {
    idx: [...document.querySelectorAll(".ai-slide")].findIndex((x) => x.classList.contains("is-active")),
    lineOff: line ? parseFloat(getComputedStyle(line).strokeDashoffset) : null,
    areaOpacity: area ? parseFloat(getComputedStyle(area).opacity) : null,
  };
});
await sleep(1700);
const rEmpty = await jsonOf("/api/stats/daily?days=7", empty);
const emptyDom = await empty.evaluate(() => {
  const sl = [...document.querySelectorAll(".ai-slide")][1];
  const line = sl?.querySelector(".ai-demo-line");
  const area = sl?.querySelector(".ai-demo-area");
  const dots = [...(sl?.querySelectorAll(".ai-demo-dot") || [])];
  const demo = sl?.querySelector(".ai-demo");
  return {
    idx: [...document.querySelectorAll(".ai-slide")].findIndex((x) => x.classList.contains("is-active")),
    cols: document.querySelectorAll(".ai-col").length,
    demo: !!demo,
    demoTag: sl?.querySelector(".ai-demo-tag")?.textContent?.trim() || null,
    headBadge: sl?.querySelector(".ai-demo-badge")?.textContent?.trim() || null,
    demoBg: demo ? getComputedStyle(demo).backgroundImage.slice(0, 1000) : null,
    demoShadow: demo ? getComputedStyle(demo).boxShadow : null,
    demoBgColor: demo ? getComputedStyle(demo).backgroundColor : null,
    lineStop: document.querySelector("#aiDemoLine stop") ? getComputedStyle(document.querySelector("#aiDemoLine stop")).stopColor : null,
    areaStop: document.querySelector("#aiDemoOrange stop") ? getComputedStyle(document.querySelector("#aiDemoOrange stop")).stopColor : null,
    ridgeStop: document.querySelector("#aiDemoTeal stop") ? getComputedStyle(document.querySelector("#aiDemoTeal stop")).stopColor : null,
    streak: document.querySelector(".sched-streak")?.textContent?.replace(/\s+/g, " ").trim() || null,
    lineOffLate: line ? parseFloat(getComputedStyle(line).strokeDashoffset) : null,
    areaOpacityLate: area ? parseFloat(getComputedStyle(area).opacity) : null,
    dotsOpacityLate: dots.map((d) => parseFloat(getComputedStyle(d).opacity)),
    note: sl?.querySelector(".ai-slide-note")?.textContent?.replace(/\s+/g, " ").trim() || null,
    cap: document.querySelector(".ai-cols-cap")?.textContent?.replace(/\s+/g, " ").trim() || null,
  };
});
check(
  "零作答账号：接口全 null，不画假柱，改为带「示例图」标注的示例曲线",
  rEmpty.status === 200 && rEmpty.body?.data?.accuracy === null && rEmpty.body?.data?.answered === 0 &&
    rEmpty.body.data.days.every((d) => d.accuracy === null) &&
    emptyHover && emptyDom.idx === 1 && emptyDom.cols === 0 && emptyDom.demo === true &&
    emptyDom.demoTag === "示例图" && emptyDom.headBadge === "示例图" &&
    /linear-gradient\(150deg, rgb\(255, 253, 245\).*rgb\(255, 248, 223\).*rgb\(251, 238, 195\)/.test(emptyDom.demoBg || "") &&
    !/17, 28, 41|34, 42, 59|125, 90, 58|74, 44, 26/.test(emptyDom.demoBg || "") &&
    emptyDom.lineStop === "rgb(234, 169, 47)" && emptyDom.ridgeStop === "rgb(255, 233, 166)" &&
    /近 7 天还没有作答记录/.test(emptyDom.note || "") && /示例/.test(emptyDom.note || "") &&
    /近 7 天还没有作答记录/.test(emptyDom.cap || "") && /—/.test(emptyDom.cap || ""),
  { api: { answered: rEmpty.body?.data?.answered, accuracy: rEmpty.body?.data?.accuracy, days: rEmpty.body?.data?.days?.map((d) => d.accuracy) }, dom: emptyDom, emptyHover },
);
check("零作答示例图为淡黄奶油配色（纸白→淡黄渐变底 + 琥珀金线 + 浅黄远山，非暖棕/深蓝黑）", /linear-gradient\(150deg, rgb\(255, 253, 245\).*rgb\(255, 248, 223\).*rgb\(251, 238, 195\)/.test(emptyDom.demoBg || "") && !/17, 28, 41|34, 42, 59|125, 90, 58|74, 44, 26/.test(emptyDom.demoBg || "") && emptyDom.lineStop === "rgb(234, 169, 47)" && emptyDom.areaStop === "rgb(255, 232, 143)" && emptyDom.ridgeStop === "rgb(255, 233, 166)", { bg: emptyDom.demoBg, lineStop: emptyDom.lineStop, areaStop: emptyDom.areaStop, ridgeStop: emptyDom.ridgeStop });
check("零作答示例图大框立体：顶内高光 + 3px/5px 暖黄底边台阶 + 外晕阴影", /rgb\(245, 231, 192\) 0px 3px 0px/.test(emptyDom.demoShadow || "") && /rgb\(239, 220, 174\) 0px 5px 0px/.test(emptyDom.demoShadow || "") && /inset/.test(emptyDom.demoShadow || "") && /rgba\(255, 240, 190, 0\.4\) 0px 0px 0px 4px/.test(emptyDom.demoShadow || ""), { shadow: emptyDom.demoShadow });
check("零作答账号连续登录 1 天（回填只补了注册日与今天，昨天无记录）", emptyDom.streak === "连续 1 天", { streak: emptyDom.streak });
check(
  "零作答示例曲线从 0 描出（早期 dashoffset 大 → 终态 0；面积与节点淡入）",
  demoEarly.idx === 1 && demoEarly.lineOff !== null && demoEarly.lineOff > 0.4 && emptyDom.lineOffLate !== null && emptyDom.lineOffLate < 0.05 &&
    demoEarly.areaOpacity < 0.2 && emptyDom.areaOpacityLate > 0.95 && emptyDom.dotsOpacityLate.every((o) => o > 0.95),
  { early: demoEarly, late: { lineOff: emptyDom.lineOffLate, area: emptyDom.areaOpacityLate, dots: emptyDom.dotsOpacityLate } },
);
await empty.screenshot({ path: `${OUT}/week-empty-1440.png`, clip: { x: 0, y: 0, width: 1440, height: 900 } });
await ctx2.close();

/* ---------------- 15. 多视口截图 + 溢出 ---------------- */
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
  const ov = await page.evaluate(() => {
    const sc = document.querySelector(".sched-scroll");
    return {
      dx: document.documentElement.scrollWidth - window.innerWidth,
      heroH: Math.round(document.querySelector(".hero-paper")?.getBoundingClientRect().height || 0),
      stageH: Math.round(document.querySelector(".ai-stage")?.getBoundingClientRect().height || 0),
      deckW: Math.round(document.querySelector(".ai-deck")?.getBoundingClientRect().width || 0),
      schedW: Math.round(document.querySelector(".sched-card")?.getBoundingClientRect().width || 0),
      schedH: Math.round(document.querySelector(".sched-card")?.getBoundingClientRect().height || 0),
      scroll: sc ? { oy: getComputedStyle(sc).overflowY, sh: sc.scrollHeight, ch: sc.clientHeight } : null,
    };
  });
  const scrollWorks = ov.scroll && ov.scroll.oy === "auto" && ov.scroll.sh > ov.scroll.ch;
  check(`视口 ${vp.w} 无横向溢出且日程可滚动`, ov.dx <= 1 && scrollWorks, ov);
  await page.screenshot({ path: `${OUT}/home-${vp.name}.png` });
}

/* ---------------- 16. 英文版（在登录页把语言设为 en 后进首页） ---------------- */
await page.setViewport({ width: 1440, height: 900 });
await page.evaluate(() => localStorage.setItem("cet.login.lang", "en"));
await page.goto(BASE + "/", { waitUntil: "networkidle2" });
await sleep(1700);
const enInfo = await page.evaluate(() => ({
  deckTitle: document.querySelector(".ai-deck h2")?.textContent,
  schedTitle: document.querySelector(".sched-title")?.textContent,
  schedDate: document.querySelector(".sched-date")?.textContent?.replace(/\s+/g, " ").trim(),
  schedStreak: document.querySelector(".sched-streak")?.textContent?.replace(/\s+/g, " ").trim(),
  schedSubCount: document.querySelectorAll(".sched-sub, .sched-sub-in").length,
  badge: document.querySelector(".sched-badge")?.textContent,
  groups: [...document.querySelectorAll(".sched-group-tag")].map((x) => x.textContent?.trim()),
  demoBadges: [...document.querySelectorAll(".ai-demo-badge")].map((x) => x.textContent?.trim()),
  dx: document.documentElement.scrollWidth - window.innerWidth,
  schedCardH: Math.round(document.querySelector(".sched-card")?.getBoundingClientRect().height || 0),
  weekVal: [...document.querySelectorAll(".ai-col-val")].map((x) => x.textContent.trim()),
  note: [...document.querySelectorAll(".ai-slide")][1]?.querySelector(".ai-slide-note")?.textContent?.replace(/\s+/g, " ").trim(),
  cap: document.querySelector(".ai-cols-cap")?.textContent?.replace(/\s+/g, " ").trim(),
  headerSwitch: document.querySelectorAll("header .site-lang, header select").length,
}));
check(
  "英文版：文案与真实数据说明正确、日程标题 Schedule、英语连续天数与合计分钟、示例标 Sample、无语言切换、无溢出",
  /AI Study Insights/.test(enInfo.deckTitle || "") && enInfo.schedTitle === "Schedule" && enInfo.schedSubCount === 0 &&
    !/Dinosaurs/.test(enInfo.schedTitle || "") && enInfo.schedStreak === "Streak 5 days" && /about 75 min/.test(enInfo.schedDate || "") &&
    eqArr(enInfo.groups, ["Morning", "Midday", "Evening"]) && eqArr(enInfo.demoBadges, ["Sample", "Sample", "Sample"]) &&
    enInfo.headerSwitch === 0 && enInfo.dx <= 1 &&
    eqArr(enInfo.weekVal, expectVals) &&
    (enInfo.note || "").includes("26 questions in the last 7 days at 62% accuracy") &&
    (enInfo.note || "").includes(`best ${bestAcc}% (${bestEn})`) &&
    (enInfo.note || "").includes("Today: 3 answered at 67%, above the weekly average") &&
    /Overall accuracy/.test(enInfo.cap || ""),
  enInfo,
);
await page.screenshot({ path: `${OUT}/home-1440-en.png` });
await page.evaluate(() => localStorage.setItem("cet.login.lang", "zh"));

/* ---------------- 17. 其他板块背景：跟首页同款四色动态画布 + 天蓝光晕，比首页更浅、且不透到组件上 ---------------- */
{
  const secPg = await browser.newPage();
  await secPg.setViewport({ width: 1440, height: 900 });
  const secErrors = [];
  secPg.on("console", (m) => { if (m.type() === "error") secErrors.push("console:" + m.text().slice(0, 160)); });
  secPg.on("pageerror", (e) => secErrors.push("PAGEERR " + String(e).slice(0, 160)));
  const routes = ["/vocab", "/mistakes", "/favorites", "/insights", "/leaderboard", "/profile", "/papers", "/arcade", "/create", "/vocab/stats", "/arcade/vocab"];
  const rows = [];
  for (const r of routes) {
    await secPg.goto(BASE + r, { waitUntil: "networkidle2", timeout: 60000 });
    await sleep(500);
    await secPg.mouse.move(900, 320, { steps: 4 });
    await sleep(320);
    rows.push(await secPg.evaluate((route) => {
      const a = document.querySelector(".home-ambient");
      const g = document.querySelector(".home-ambient-glow");
      const c = document.querySelector(".home-ambient-canvas");
      const hdr = document.querySelector("header.sticky");
      const gs = document.querySelector(".glass-scope");
      const gc = g ? getComputedStyle(g) : null;
      const hc = hdr ? getComputedStyle(hdr) : null;
      const card = document.querySelector(".glass-card, .card-game, .arcade-card");
      const cc = card ? getComputedStyle(card) : null;
      return {
        route,
        ambient: !!a,
        soft: !!a && a.classList.contains("home-ambient--soft"),
        live: !!a && a.classList.contains("home-ambient--live"),
        fallbackOff: a ? getComputedStyle(a, "::before").display === "none" : null,
        ambientZ: a ? getComputedStyle(a).zIndex : null,
        ambientCount: document.querySelectorAll(".home-ambient").length,
        canvasCount: document.querySelectorAll(".home-ambient-canvas").length,
        canvasOp: c ? getComputedStyle(c).opacity : null,
        glowInAmbient: !!g && g.parentElement === a,
        glowOp: gc ? Number(gc.opacity) : 0,
        glowSky: !!gc && gc.backgroundImage.includes("rgba(126, 200, 250") && gc.mixBlendMode === "multiply",
        htmlBg: getComputedStyle(document.documentElement).backgroundColor,
        bodyBg: getComputedStyle(document.body).backgroundColor,
        headerBg: hc ? hc.backgroundColor : null,
        headerBackdrop: hc ? hc.backdropFilter : null,
        oldSpots: gs ? getComputedStyle(gs, "::before").display : "none",
        cardBg: cc ? cc.backgroundColor : null,
        cardBgImg: cc ? cc.backgroundImage : null,
        cardBackdrop: cc ? cc.backdropFilter : null,
        dx: document.documentElement.scrollWidth - window.innerWidth,
      };
    }, r));
  }
  // 首页保持原饱和度（不带 --soft）
  await secPg.goto(BASE + "/", { waitUntil: "networkidle2", timeout: 60000 });
  await sleep(500);
  const homeAmb = await secPg.evaluate(() => {
    const a = document.querySelector(".home-ambient");
    const c = document.querySelector(".home-ambient-canvas");
    return { soft: !!a && a.classList.contains("home-ambient--soft"), canvasOp: c ? getComputedStyle(c).opacity : null };
  });
  const okRows = rows.every(
    (x) =>
      x.ambient && x.soft && x.live && x.fallbackOff && x.ambientZ === "-1" && x.ambientCount === 1 && x.canvasCount === 1 && x.canvasOp === "0.55" &&
      x.glowInAmbient && x.glowOp >= 0.8 && x.glowSky &&
      x.htmlBg === "rgb(250, 248, 243)" && x.bodyBg === "rgba(0, 0, 0, 0)" &&
      x.headerBg === "rgb(250, 248, 243)" && x.headerBackdrop === "none" &&
      x.oldSpots === "none" && x.dx <= 1 &&
      // 卡片不透明：ds-skin 的台面卡片是「渐变底」（background: linear-gradient 不透明两色，
      // backgroundColor 会算成 rgba(0,0,0,0)）—— 渐变底或实色底都算不透明，且都不能带毛玻璃透背景
      (x.cardBg === null ||
        ((/^rgb\(/.test(x.cardBg) || /^linear-gradient\(/.test(x.cardBgImg || "")) && x.cardBackdrop === "none")),
  );
  const secReal = secErrors.filter((e) => !e.includes("/.cloud/auth/v1/signin") && !(e.startsWith("console:") && e.includes("status of 400")));
  check(
    "其他板块背景：11 个板块页统一换成首页同款四色动态画布 + 天蓝光晕（z-index:-1 在纸底之上、组件之下；比首页浅一档 opacity .55；卡片不透明不透背景；页头实色纸底；旧静态光斑关闭；无溢出）",
    okRows && !homeAmb.soft && homeAmb.canvasOp === "1" && secReal.length === 0,
    { rows: rows.map((x) => [x.route, x.soft, x.live, x.canvasOp, x.ambientZ, x.glowSky, x.headerBg, x.oldSpots, x.cardBg, x.cardBackdrop, x.dx]), homeAmb, secErrors: secReal.slice(0, 4) },
  );
  await secPg.close();
}

await sleep(300);
// 登录页会先探一次云 Auth（构建里的生产域名 /.cloud/auth/v1/signin），本地没有云端配置时返回 400 后自动回落本地库登录 ——
// 与线上验收脚本同一口径：把这条已知探测单独归类，只有「除它之外再无任何 4xx / 报错」才算通过。
const cloudProbe = errors.filter((e) => e.includes("/.cloud/auth/v1/signin"));
const otherResp = errors.filter((e) => e.startsWith("resp ") && !e.includes("/.cloud/auth/v1/signin"));
const realErrors = errors.filter((e) => {
  if (e.includes("/.cloud/auth/v1/signin")) return false;
  if (e.startsWith("console:") && e.includes("status of 400") && cloudProbe.length > 0 && otherResp.length === 0) return false;
  return true;
});
console.log("\nconsole errors:", JSON.stringify(errors.slice(0, 8)));
console.log("known cloud auth probe:", cloudProbe.length, "real errors:", realErrors.length);
check("无 console / page 报错（排除已知云登录探测 400）", realErrors.length === 0 && otherResp.length === 0, { realErrors: realErrors.slice(0, 6), cloudProbe: cloudProbe.length });

const failed = results.filter((r) => !r.pass);
console.log(`\n===== 汇总：${results.length - failed.length}/${results.length} 通过 =====`);
if (failed.length) console.log("失败项：", failed.map((f) => f.name).join(" | "));

await browser.close();
try { child.kill(); } catch {}
process.exit(failed.length ? 1 : 0);
