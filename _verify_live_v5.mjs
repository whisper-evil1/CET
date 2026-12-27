/**
 * 线上验收：首页 v5 第二轮改版 + /api/stats/daily。
 * 覆盖：登录页默认中文且保留语言切换、星点无 canvas 拖尾；首页默认中文无语言切换、无星点、无模糊遮罩、
 * 无「今日任务 / 学习工具」、浅粉可滚动日程表（早/中/晚三段，标题「日程表」，真实连续登录天数，实时合计分钟）、
 * 动态柔光画布背景 + 鼠标浅天蓝光晕、多彩横条、暖色环形且无底部小字、
 * 示例图标注、真实逐日柱图（或零作答示例曲线）、等比记忆曲线、入场动画、390 手机端、/vocab 深链。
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
  results.push({ name, pass: !!pass });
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

  // 1. 打开登录页（带 sharecode）。全新浏览器上下文无本地偏好：应默认中文，且语言切换只在登录页出现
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
  await sleep(1400);
  const loginInfo = await page.evaluate(() => {
    const sel = document.querySelector(".auth-lang select");
    return {
      lang: sel ? sel.value : null,
      htmlLang: document.documentElement.lang,
      stars: document.querySelectorAll(".auth-star").length,
      canvas: document.querySelectorAll("canvas").length,
      meteor: document.querySelectorAll(".auth-meteor").length,
    };
  });
  check("登录页默认中文", loginInfo.htmlLang === "zh-CN" && loginInfo.lang === "zh", loginInfo);
  check("登录页保留语言切换下拉", loginInfo.lang !== null);
  check("登录页星点保留且无 canvas 指针拖尾", loginInfo.stars >= 100 && loginInfo.canvas === 0 && loginInfo.meteor === 0, loginInfo);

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

  // 3. 首页结构（静态可读部分）
  const L = await home.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const qa = (s) => [...document.querySelectorAll(s)];
    const r = (el) => (el ? el.getBoundingClientRect() : null);
    const cs = (el, p) => (el ? getComputedStyle(el)[p] : null);
    const h1 = q(".home-masthead h1");
    const card = q(".hero-paper");
    const sched = q(".sched-card");
    const scroll = q(".sched-scroll");
    const stage = q(".ai-stage");
    return {
      htmlLang: document.documentElement.lang,
      h1Text: h1?.textContent?.trim(),
      inCard: card ? !!card.querySelector("h1") : null,
      h1Bottom: Math.round(r(h1)?.bottom ?? -1),
      cardTop: Math.round(r(card)?.top ?? -1),
      heroH: Math.round(r(card)?.height ?? -1),
      slides: qa(".ai-slide").length,
      dots: qa(".ai-dot").length,
      edges: qa(".ai-edge").length,
      blurInStage: stage ? qa(".ai-stage *").filter((el) => { const f = getComputedStyle(el).backdropFilter || getComputedStyle(el).webkitBackdropFilter; return f && f !== "none"; }).length : -1,
      barFilter: cs(q(".ai-bar-label"), "filter"),
      barBgs: qa(".ai-bar-fill").map((el) => getComputedStyle(el).backgroundImage),
      barLabels: qa(".ai-bar-label").map((el) => (el.textContent || "").trim()),
      donutColors: qa(".ai-donut-seg").map((el) => getComputedStyle(el).stroke),
      slideNotes: qa(".ai-slide").map((s) => { const n = s.querySelector(".ai-slide-note"); return n ? (n.textContent || "").replace(/\s+/g, " ").trim() : ""; }),
      badges: qa(".ai-slide").map((s) => s.querySelector(".ai-demo-badge")?.textContent?.trim() ?? null),
      homeStars: qa(".home-stars, .auth-stars, .home-stars-top").length,
      homeCanvas: qa("canvas").length,
      homeCanvasOther: qa("canvas").filter((c) => !c.classList.contains("home-ambient-canvas")).length,
      homePage: (() => {
        const h = q("header.sticky");
        if (!card) return null;
        const hc = getComputedStyle(card);
        const hd = h ? getComputedStyle(h) : null;
        return {
          isHomePage: !!q(".home-page"),
          heroBg: hc.backgroundColor,
          heroBgImg: hc.backgroundImage.slice(0, 300),
          heroBackdrop: hc.backdropFilter || "none",
          heroShadow: hc.boxShadow,
          headerBg: hd ? hd.backgroundColor : null,
          headerBd: hd ? hd.backdropFilter || "none" : null,
        };
      })(),
      headerLang: qa("header .site-lang, header select").length,
      bodyText: document.body.innerText,
      toolGlass: qa(".tool-glass").length,
      ambient: (() => {
        const a = q(".home-ambient");
        const c = q(".home-ambient-canvas");
        const g = q(".home-ambient-glow");
        if (!a || !c) return { pe: null };
        const fb = getComputedStyle(a, "::before");
        let painted = 0;
        try {
          const ctx = c.getContext("2d");
          if (ctx) {
            const d = ctx.getImageData(0, 0, c.width, c.height).data;
            for (let i = 3; i < d.length; i += 4) if (d[i] > 0) painted++;
          }
        } catch {}
        return {
          pe: getComputedStyle(a).pointerEvents, w: c.width, h: c.height, cssW: Math.round(c.getBoundingClientRect().width),
          glow: !!g, glowInAmbient: !!g && g.parentElement === a, glowZ: g ? getComputedStyle(g).zIndex : null,
          ambientBeforeMain: !!q("main") && !!(a.compareDocumentPosition(q("main")) & Node.DOCUMENT_POSITION_FOLLOWING),
          mainBefore: getComputedStyle(q("main"), "::before").display,
          live: a.classList.contains("home-ambient--live"), painted,
          fallbackDisplay: fb.display, fallbackBg: (fb.backgroundImage || "").slice(0, 1200),
          canvasTop: getComputedStyle(c).top, canvasLeft: getComputedStyle(c).left,
        };
      })(),
      sched: {
        title: q(".sched-title")?.textContent?.trim() ?? null,
        subCount: qa(".sched-sub, .sched-sub-in").length,
        streak: q(".sched-streak")?.textContent?.replace(/\s+/g, " ").trim() ?? null,
        date: q(".sched-date")?.textContent?.replace(/\s+/g, " ").trim() ?? null,
        hasBook: /Dinosaurs|启航日|三天精读/.test(sched?.textContent || ""),
        border: cs(sched, "borderTopColor"),
        bg: (cs(sched, "backgroundImage") || "").slice(0, 400),
        parts: qa(".sched-group-tag").map((e) => (e.textContent || "").trim()),
        items: qa(".sched-group .sched-item").length,
        notes: qa(".sched-item-note").length,
        sh: scroll?.scrollHeight ?? -1,
        ch: scroll?.clientHeight ?? -1,
        oy: cs(scroll, "overflowY"),
        schedH: Math.round(r(sched)?.height ?? -1),
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
      },
    };
  });
  check("首页默认中文（html lang=zh-CN）且标题为中文", L.htmlLang === "zh-CN" && /[\u4e00-\u9fa5]/.test(L.h1Text || ""), { htmlLang: L.htmlLang, h1: L.h1Text });
  check("标题在卡片外上方", L.inCard === false && L.h1Bottom < L.cardTop, { h1Bottom: L.h1Bottom, cardTop: L.cardTop });
  check("Hero 已收紧（320–480px）", L.heroH >= 320 && L.heroH <= 480, { heroH: L.heroH });
  check("AI 轮播 4 张图 + 4 圆点", L.slides === 4 && L.dots === 4, { slides: L.slides, dots: L.dots });
  check("无边界模糊遮罩、舞台内 0 个 backdrop-filter、横条标签无滤镜", L.edges === 0 && L.blurInStage === 0 && L.barFilter === "none", { edges: L.edges, blurInStage: L.blurInStage, barFilter: L.barFilter });
  check("横条 5 根颜色各不相同（多彩）", L.barBgs.length === 5 && new Set(L.barBgs).size === 5, { labels: L.barLabels, colors: L.barBgs.map((b) => (b.match(/#[0-9a-f]{3,6}|rgba?\([^)]+\)/gi) || []).slice(0, 2)) });
  const WARM = ["rgb(238, 140, 162)", "rgb(240, 187, 99)", "rgb(130, 179, 230)", "rgb(127, 206, 172)"];
  check("环形图暖色 4 段（淡粉/暖黄/淡蓝/淡绿）", JSON.stringify(L.donutColors) === JSON.stringify(WARM), L.donutColors);
  check("环形图下方小字已删（图 3 无说明）", L.slideNotes[2] === "", { notes: L.slideNotes });
  check("图 1/3/4 标注「示例图」", L.badges[0] === "示例图" && L.badges[2] === "示例图" && L.badges[3] === "示例图", { badges: L.badges });
  check("图 1/4 示例画像的说明以「示例解读」开头", [0, 3].every((i) => /^示例解读/.test(L.slideNotes[i] || "")), { n0: L.slideNotes[0], n3: L.slideNotes[3] });
  // 首页已无星点背景；唯一的 canvas 是首页环境柔光画布（不是星点/拖尾画布）
  check("首页无星点背景、仅 1 个环境柔光画布（非星点 canvas）", L.homeStars === 0 && L.homeCanvas === 1 && L.homeCanvasOther === 0, { homeStars: L.homeStars, homeCanvas: L.homeCanvas, other: L.homeCanvasOther });
  check("顶部导航无语言切换", L.headerLang === 0, { headerLang: L.headerLang });
  check("已删除「今日任务」「学习工具」板块", L.toolGlass === 0 && !/今日任务|学习工具/.test(L.bodyText), { toolGlass: L.toolGlass });
  check("日程卡更浅粉主题（边框 + 渐变底色）", L.sched.border === "rgb(249, 228, 235)" && /255, 252, 253|254, 246, 249/.test(L.sched.bg), { border: L.sched.border, bg: L.sched.bg.slice(0, 160) });
  check("日程卡标题为「日程表」，书名/副标题已删", L.sched.title === "日程表" && L.sched.subCount === 0 && L.sched.hasBook === false, { title: L.sched.title, sub: L.sched.subCount, hasBook: L.sched.hasBook });
  check("连续登录为真实天数 + 约 N 分钟为实时合计", /^连续 \d+ 天$/.test(L.sched.streak || "") && /约 \d+ 分钟/.test(L.sched.date || ""), { streak: L.sched.streak, date: L.sched.date });
  check("首页环境背景：柔光画布铺满视口不挡点击、静态光斑隐藏、光晕层存在", L.ambient.pe === "none" && L.ambient.w > 50 && L.ambient.cssW >= 1440 && L.ambient.glow && L.ambient.mainBefore === "none", L.ambient);
  check("光晕在背景层（同在 .home-ambient、DOM 在 main 之前、无 z-index），不盖组件", L.ambient.glowInAmbient === true && L.ambient.glowZ === "auto" && L.ambient.ambientBeforeMain === true, { glowInAmbient: L.ambient.glowInAmbient, glowZ: L.ambient.glowZ, ambientBeforeMain: L.ambient.ambientBeforeMain });
  check(
    "线上背景画布真实出图 → 标记 --live、CSS 兜底柔光收起（兜底只给画布没跑成的环境）",
    L.ambient.live === true && L.ambient.painted > 1000 && L.ambient.fallbackDisplay === "none" &&
      /rgba\(251, 240, 186, 0\.3\)/.test(L.ambient.fallbackBg || "") && L.ambient.canvasTop === "0px" && L.ambient.canvasLeft === "0px",
    { live: L.ambient.live, painted: L.ambient.painted, fallbackDisplay: L.ambient.fallbackDisplay, fallbackBg: (L.ambient.fallbackBg || "").slice(0, 200), canvasTop: L.ambient.canvasTop },
  );
  {
    // 撤掉 --live 验证纯 CSS 兜底（画布没跑成 / 极老内核时的退路），再复原
    const fbProbe = await page.evaluate(() => {
      const a = document.querySelector(".home-ambient");
      a.classList.remove("home-ambient--live");
      const cs = getComputedStyle(a, "::before");
      const r = { display: cs.display, w: a.clientWidth, h: a.clientHeight, bg: (cs.backgroundImage || "").slice(0, 1200) };
      a.classList.add("home-ambient--live");
      return r;
    });
    check(
      "线上无画布兜底：CSS ::before 四团淡色柔光（淡黄/淡粉/淡绿/淡蓝）铺满视口，脚本失效也有背景",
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
      "线上老内核降级背景：纸底在 html（rgb(250, 248, 243)）、body 透明，不盖住 z-index:-1 四色背景层",
      legacyProbe.htmlBg === "rgb(250, 248, 243)" && legacyProbe.bodyBg === "rgba(0, 0, 0, 0)",
      legacyProbe,
    );
  }
  check(
    "首页组件不透出背景动效：hero 卡不透明实底且无 backdrop 取样，页头实色纸底",
    !!L.homePage && L.homePage.isHomePage &&
      /^rgb\(/.test(L.homePage.heroBg || "") && !/rgba/.test(L.homePage.heroBg || "") &&
      /rgb\(255, 254, 251\).*rgb\(251, 247, 239\)/.test(L.homePage.heroBgImg || "") &&
      L.homePage.heroBackdrop === "none" &&
      /^rgb\(250, 248, 243\)$/.test(L.homePage.headerBg || "") && L.homePage.headerBd === "none",
    L.homePage,
  );
  check(
    "线上大框（hero 卡）立体纸板：3px/5px 厚边台阶 + 顶内高光 + 奶油外晕",
    /rgb\(253, 248, 238\) 0px 1px 0px/.test(L.homePage?.heroShadow || "") &&
      /rgb\(241, 229, 206\) 0px 4px 0px/.test(L.homePage?.heroShadow || "") &&
      /rgb\(232, 217, 188\) 0px 7px 0px/.test(L.homePage?.heroShadow || "") &&
      /rgba\(255, 246, 224, 0\.42\) 0px 0px 0px 5px/.test(L.homePage?.heroShadow || "") &&
      /inset/.test(L.homePage?.heroShadow || ""),
    { shadow: L.homePage?.heroShadow },
  );
  const motion = await home.evaluate(async () => {
    const c = document.querySelector(".home-ambient-canvas");
    if (!c || !c.width) return null;
    const snap = () => {
      const o = document.createElement("canvas");
      o.width = c.width; o.height = c.height;
      const x = o.getContext("2d");
      x.drawImage(c, 0, 0);
      return x.getImageData(0, 0, c.width, c.height).data;
    };
    const a = snap();
    await new Promise((r) => setTimeout(r, 1200));
    const b = snap();
    let changed = 0, sum = 0, n = 0;
    for (let i = 0; i < a.length; i += 4) {
      const d = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) + Math.abs(a[i + 3] - b[i + 3]);
      if (d > 24) changed++;
      sum += d; n++;
    }
    return { w: c.width, h: c.height, changedRatio: +(changed / n).toFixed(3), meanDiff: +(sum / n / 4).toFixed(2) };
  });
  check("线上背景风吹画布动态明显（1.2s 内 ≥30% 像素显著变化）", !!motion && motion.changedRatio >= 0.3 && motion.meanDiff >= 3, motion);
  const palette = await home.evaluate(() => {
    const c = document.querySelector(".home-ambient-canvas");
    if (!c || !c.width) return null;
    const o = document.createElement("canvas");
    o.width = c.width; o.height = c.height;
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
  check("线上背景四色（色相直方图 ≥4 个主要色相桶各占 ≥6%：淡黄/淡粉/淡绿/淡蓝都在）", !!palette && palette.major >= 4 && palette.present >= 4, palette);
  check("日程时段为 早上/中午/晚上 三段", JSON.stringify(L.sched.parts) === JSON.stringify(["早上", "中午", "晚上"]), L.sched.parts);
  check("日程 5 项任务且无备注小字", L.sched.items === 5 && L.sched.notes === 0, { items: L.sched.items, notes: L.sched.notes });
  const scrolled = await home.evaluate(() => {
    const s = document.querySelector(".sched-scroll");
    if (!s) return { top: -1 };
    s.scrollTop = 0;
    s.scrollTop = 60;
    const top = s.scrollTop;
    s.scrollTop = 0;
    return { top };
  });
  check("日程卡内部可上下滚动", L.sched.oy === "auto" && L.sched.sh > L.sched.ch && scrolled.top > 0, { sh: L.sched.sh, ch: L.sched.ch, oy: L.sched.oy, scrollTop: scrolled.top, schedH: L.sched.schedH });
  check("1440 桌面无横向溢出", L.sched.overflowX <= 0, { overflowX: L.sched.overflowX });

  // 4. 真实逐日接口（带登录态）
  const api = await home.evaluate(async () => {
    const r = await fetch("/api/stats/daily?days=7", { cache: "no-store", credentials: "include" });
    const t = await r.text();
    try { return { status: r.status, body: JSON.parse(t) }; } catch { return { status: r.status, body: t.slice(0, 120) }; }
  });
  const d = api.body?.data;
  const hasData = api.status === 200 && Array.isArray(d?.days) && d.days.length === 7 && d.days.some((x) => x.accuracy !== null);
  check("线上 /api/stats/daily?days=7 返回 7 天真实数据", api.status === 200 && Array.isArray(d?.days) && d.days.length === 7, {
    status: api.status,
    acc: d?.days?.map((x) => x.accuracy),
    answered: d?.days?.map((x) => x.answered),
    total: d?.answered,
  });
  check("图 2 角标随真实作答状态：有作答无标 / 零作答标「示例图」", L.badges[1] === (hasData ? null : "示例图"), { badges: L.badges, hasData });

  // 5. 自动轮播 + 悬停暂停
  const readIdx = () => home.evaluate(() => [...document.querySelectorAll(".ai-slide")].findIndex((x) => x.classList.contains("is-active")));
  const idx0 = await readIdx();
  let idx1 = idx0;
  let switchedAt = 0;
  for (let i = 0; i < 80 && idx1 === idx0; i++) { await sleep(100); idx1 = await readIdx(); switchedAt = (i + 1) * 100; }
  check("自动滑到下一张", idx1 === (idx0 + 1) % 4, { idx0, idx1, switchedAt });

  const stage = await home.$(".ai-stage");
  await stage.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await sleep(400);
  for (let i = 0; i < 8; i++) {
    const b = await stage.boundingBox();
    await home.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 3 });
    await sleep(200);
    if (await home.evaluate(() => !!document.querySelector(".ai-stage")?.matches(":hover"))) break;
  }
  const hoverA = await readIdx();
  await sleep(5200);
  const hoverB = await readIdx();
  check("悬停舞台暂停自动轮播", hoverA === hoverB, { hoverA, hoverB });

  // 鼠标光晕跟随：移到舞台中心后光晕出现并落在指针附近
  const readGlowLive = () => home.evaluate(() => {
    const g = document.querySelector(".home-ambient-glow");
    if (!g) return null;
    const r = g.getBoundingClientRect();
    const cs = getComputedStyle(g);
    const m = (cs.backgroundImage || "").match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    return {
      op: cs.opacity,
      cx: Math.round(r.left + r.width / 2),
      cy: Math.round(r.top + r.height / 2),
      size: Math.round(r.width),
      blend: cs.mixBlendMode,
      bg: (cs.backgroundImage || "").slice(0, 160),
      rgb: m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null,
    };
  });
  const glowA = await readGlowLive();
  await home.mouse.move(1100, 620, { steps: 6 });
  await sleep(900);
  const glowB = await readGlowLive();
  check(
    "鼠标光晕：400px 小一圈、透亮浅天蓝（中心 alpha 0.32、蓝通道 250）且跟随指针移动",
    !!glowA && !!glowB && glowA.op === "1" && glowB.op === "1" &&
      glowA.size === 400 && glowA.blend === "multiply" &&
      !!glowA.rgb && glowA.rgb[0] >= 100 && glowA.rgb[0] <= 150 && glowA.rgb[1] >= 180 && glowA.rgb[1] <= 215 && glowA.rgb[2] >= 230 && glowA.rgb[2] <= 255 &&
      (glowA.bg || "").includes("rgba(126, 200, 250, 0.32") && (glowA.bg || "").includes("rgba(118, 196, 248, 0.14)") &&
      Math.abs(glowB.cx - 1100) <= 80 && Math.abs(glowB.cy - 620) <= 80 && glowB.cx !== glowA.cx,
    { glowA, glowB },
  );

  // 学习线 3 张 + 创作 2 张卡片：参考卡片式「白卡 + 浅灰粗环 + 内外细线」边框
  const frameCards = await home.evaluate(() =>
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
    "线上 5 张卡片：白卡 + 浅灰粗描边环（5px 环 + 内外 1px 细线），圆角 18px",
    frameCards.length === 5 && frameCards.every((c) => c.bg === "rgb(255, 255, 255)" && c.bd === "1px solid rgb(217, 219, 218)" && c.radius === "18px" && c.shadow.includes("rgb(231, 233, 231) 0px 0px 0px 5px") && c.shadow.includes("rgb(217, 219, 218) 0px 0px 0px 6px") && c.w > 150 && c.h > 100),
    frameCards.map((c) => ({ w: c.w, h: c.h, bg: c.bg, bd: c.bd, radius: c.radius, shadow: c.shadow.slice(0, 110) })),
  );

  // 学习线 3 张卡片的大字印：词/读/写 为无边框浅色大字，鼠标移到卡片上时扭动
  const seals0 = await home.evaluate(() =>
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
    "线上学习线条目：词/读/写 为无边框浅色大字（78px、无底色/无描边，浅绿/浅黄/浅蓝再浅一档，雅黑摆正、卡片左上角略探出）",
    seals0.length === 3 &&
      seals0.every((s, i) => s.text === wantSeals[i].text && s.size === 78 && s.color === wantSeals[i].color && s.font.includes("Microsoft YaHei") && s.tf === "none" && s.topOverhang >= 4 && s.topOverhang <= 16 && s.overhang >= 6 && s.bg === "rgba(0, 0, 0, 0)" && s.bd === "0px solid" && s.shadow === "none" && s.radius === "0px" && s.w >= 60 && s.h >= 70 && s.overhang <= 16 && s.cardOverflow === "visible"),
    seals0,
  );

  const cardCenters = await home.evaluate(() =>
    [...document.querySelectorAll(".home-frame-card")].slice(0, 3).map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }),
  );
  const readSealsLive = () =>
    home.evaluate(() =>
      [...document.querySelectorAll(".line-seal")].map((el) => {
        const cs = getComputedStyle(el);
        return { anim: cs.animationName, iter: cs.animationIterationCount, tf: cs.transform };
      }),
    );
  await home.mouse.move(cardCenters[0].x, cardCenters[0].y, { steps: 5 });
  await sleep(100);
  const wobA = await readSealsLive();
  await sleep(180);
  const wobB = await readSealsLive();
  await sleep(750);
  const wobD = await readSealsLive();
  await home.mouse.move(4, 4);
  await sleep(200);
  const wobC = await readSealsLive();
  check(
    "线上悬停卡片：对应大字只跳一下（line-seal-pop 放大回弹、播放 1 次不循环），另两张静止，播完回原位，移开后不残留动画",
    wobA[0].anim === "line-seal-pop" && wobA[0].iter === "1" && wobA[1].anim === "none" && wobB[1].anim === "none" && wobB[2].anim === "none" &&
      wobA[0].tf !== wobB[0].tf && wobB[1].tf === wobA[1].tf && wobB[2].tf === wobA[2].tf &&
      wobD[0].tf === wobA[1].tf &&
      wobC.every((s) => s.anim === "none"),
    { hovered: [wobA[0], wobB[0], wobD[0], wobC[0]], idle: [wobA[1], wobB[1]] },
  );

  // 后面逐张点圆点验入场动画：先把鼠标移回舞台中心，让悬停暂停重新生效（否则 4.6s 自动轮播可能在采样中途切走当前图）
  {
    const sb = await stage.boundingBox();
    for (const [dx, dy] of [[0, 0], [-60, -30], [60, 30], [-80, 40], [80, -40]]) {
      await home.mouse.move(sb.x + sb.width / 2 + dx, sb.y + sb.height / 2 + dy, { steps: 4 });
      await sleep(250);
      if (await home.evaluate(() => !!document.querySelector(".ai-stage")?.matches(":hover"))) break;
    }
  }

  // 切到第 2 张（柱图 / 示例曲线）
  if ((await readIdx()) !== 1) {
    await home.evaluate(() => document.querySelectorAll(".ai-dot")[1].click());
  } else {
    // 已是第 2 张但动画可能已播完：先切到第 1 张再切回，触发重播
    await home.evaluate(() => document.querySelectorAll(".ai-dot")[0].click());
    await sleep(760);
    await home.evaluate(() => document.querySelectorAll(".ai-dot")[1].click());
  }
  await sleep(150);
  const slide2Early = await home.evaluate(() => ({
    bars: [...document.querySelectorAll(".ai-slide.is-active .ai-col")].map((c) => Math.round(c.querySelector(".ai-col-bar")?.getBoundingClientRect().height ?? 0)),
    lineOff: (() => { const el = document.querySelector(".ai-slide.is-active .ai-demo-line"); return el ? parseFloat(getComputedStyle(el).strokeDashoffset) : null; })(),
  }));
  await sleep(1700);
  const slide2 = await home.evaluate(() => {
    const act = document.querySelector(".ai-slide.is-active");
    return {
      bars: [...document.querySelectorAll(".ai-slide.is-active .ai-col")].map((c) => Math.round(c.querySelector(".ai-col-bar")?.getBoundingClientRect().height ?? 0)),
      vals: [...document.querySelectorAll(".ai-slide.is-active .ai-col-val")].map((x) => x.textContent?.trim()),
      empty: document.querySelectorAll(".ai-slide.is-active .ai-col.is-empty").length,
      note: document.querySelector(".ai-slide.is-active .ai-slide-note")?.textContent?.replace(/\s+/g, " ").trim() ?? "",
      cap: document.querySelector(".ai-slide.is-active .ai-cols-cap")?.textContent?.replace(/\s+/g, " ").trim() ?? "",
      hasDemo: !!act?.querySelector(".ai-demo"),
      demoTags: [...(act?.querySelectorAll(".ai-demo-tag") ?? [])].map((x) => x.textContent?.trim()),
      demoLineOff: (() => { const el = act?.querySelector(".ai-demo-line"); return el ? parseFloat(getComputedStyle(el).strokeDashoffset) : null; })(),
      demoAreaOp: (() => { const el = act?.querySelector(".ai-demo-area"); return el ? parseFloat(getComputedStyle(el).opacity) : null; })(),
      demoDots: [...(act?.querySelectorAll(".ai-demo-dot") ?? [])].map((x) => parseFloat(getComputedStyle(x).opacity)),
      demoBg: (() => { const d = act?.querySelector(".ai-demo"); return d ? getComputedStyle(d).backgroundImage.slice(0, 1000) : null; })(),
      demoShadow: (() => { const d = act?.querySelector(".ai-demo"); return d ? getComputedStyle(d).boxShadow : null; })(),
      demoLineStop: document.querySelector("#aiDemoLine stop") ? getComputedStyle(document.querySelector("#aiDemoLine stop")).stopColor : null,
      demoAreaStop: document.querySelector("#aiDemoOrange stop") ? getComputedStyle(document.querySelector("#aiDemoOrange stop")).stopColor : null,
      demoRidgeStop: document.querySelector("#aiDemoTeal stop") ? getComputedStyle(document.querySelector("#aiDemoTeal stop")).stopColor : null,
    };
  });
  if (hasData) {
    const apiVals = d.days.map((x) => (x.accuracy === null ? "—" : `${x.accuracy}%`));
    const expectPx = d.days.map((x) => (x.accuracy === null ? 4 : Math.max(6, Math.round((x.accuracy / 100) * 96))));
    check("图 2 使用真实柱图（非示例图）且数值 = 接口逐日真实值", !slide2.hasDemo && JSON.stringify(slide2.vals) === JSON.stringify(apiVals), { dom: slide2.vals, api: apiVals, hasDemo: slide2.hasDemo });
    check("柱高符合 barHeightPx（96px=100%）", slide2.bars.length === 7 && slide2.bars.every((h, i) => Math.abs(h - expectPx[i]) <= 1), { bars: slide2.bars, expectPx });
    const nonEmptyIdx = d.days.map((x, i) => (x.accuracy === null ? -1 : i)).filter((i) => i >= 0);
    check("柱图从 0 长到目标高度", slide2Early.bars.length === 7 && nonEmptyIdx.every((i) => slide2Early.bars[i] < slide2.bars[i]) && slide2.bars.every((v) => v >= 4), { early: slide2Early.bars, late: slide2.bars });
    const empties = d.days.map((x, i) => (x.accuracy === null ? i : -1)).filter((i) => i >= 0);
    check("无作答日显示 4px 空柱", empties.every((i) => slide2.bars[i] <= 4) && slide2.empty === empties.length, { empties, bars: slide2.bars, emptyClass: slide2.empty });
    const txt = `${slide2.note} ${slide2.cap}`;
    check("图 2 底部说明为真实统计（题数 / 正确率 / 最高日）", txt.includes(`作答 ${d.answered} 题`) && txt.includes(`${d.accuracy}%`) && txt.includes("最高"), { note: slide2.note, cap: slide2.cap, answered: d.answered, accuracy: d.accuracy });
  } else {
    check(
      "零作答窗口显示淡黄奶油立体示例图并标注「示例图」",
      slide2.hasDemo && slide2.demoTags.includes("示例图") &&
        /linear-gradient\(150deg, rgb\(255, 253, 245\).*rgb\(255, 248, 223\).*rgb\(251, 238, 195\)/.test(slide2.demoBg || "") &&
        !/17, 28, 41|34, 42, 59|125, 90, 58|74, 44, 26/.test(slide2.demoBg || "") &&
        slide2.demoLineStop === "rgb(234, 169, 47)" && slide2.demoAreaStop === "rgb(255, 232, 143)" && slide2.demoRidgeStop === "rgb(255, 233, 166)" &&
        /rgb\(245, 231, 192\) 0px 3px 0px/.test(slide2.demoShadow || "") && /rgb\(239, 220, 174\) 0px 5px 0px/.test(slide2.demoShadow || "") &&
        /rgba\(255, 240, 190, 0\.4\) 0px 0px 0px 4px/.test(slide2.demoShadow || ""),
      { hasDemo: slide2.hasDemo, demoTags: slide2.demoTags, bg: slide2.demoBg, lineStop: slide2.demoLineStop, areaStop: slide2.demoAreaStop, ridgeStop: slide2.demoRidgeStop, shadow: slide2.demoShadow },
    );
    check("示例曲线从 0 描出（dashoffset 下降、面积淡入、数据点显示）", slide2Early.lineOff !== null && slide2Early.lineOff > 0.3 && slide2.demoLineOff !== null && slide2.demoLineOff < 0.05 && slide2.demoAreaOp === 1 && slide2.demoDots.length > 0 && slide2.demoDots.every((o) => o === 1), { early: slide2Early.lineOff, late: slide2.demoLineOff, areaOp: slide2.demoAreaOp, dots: slide2.demoDots });
    // 近 7 天零作答：cap 的累计正确率按全量历史规则渲染（累计 ≥5 题显示真实百分比，不足 5 题显示 —）
    check("零作答文案提示示例图将换成真实数据", slide2.note.includes("示例图") && slide2.note.includes("真实数据") && /累计正确率(\d+%|—)$/.test(slide2.cap.replace(/\s+/g, "")), { note: slide2.note, cap: slide2.cap });
  }
  await home.evaluate(() => document.querySelector(".ai-deck")?.scrollIntoView({ block: "center" }));
  await sleep(500);
  await home.screenshot({ path: path.join(OUT, "live-slide2-1440.png") });

  // 6. 第 3 张：暖色环形（入场 dasharray 从 0 展开）
  await home.evaluate(() => document.querySelectorAll(".ai-dot")[2].click());
  await sleep(150);
  const donutEarly = await home.evaluate(() => [...document.querySelectorAll(".ai-slide.is-active .ai-donut-seg")].map((el) => parseFloat(getComputedStyle(el).strokeDasharray) || 0));
  await sleep(1300);
  const donutLate = await home.evaluate(() => ({
    dash: [...document.querySelectorAll(".ai-slide.is-active .ai-donut-seg")].map((el) => parseFloat(getComputedStyle(el).strokeDasharray) || 0),
    note: document.querySelector(".ai-slide.is-active .ai-slide-note")?.textContent?.trim() ?? "",
  }));
  check("环形图分段从 0 展开且 4 段均显示", donutLate.dash.length === 4 && donutLate.dash.every((v) => v > 5) && donutEarly.reduce((a, b) => a + b, 0) < donutLate.dash.reduce((a, b) => a + b, 0) * 0.85, { early: donutEarly, late: donutLate.dash });
  check("环形图下方无说明小字", donutLate.note === "", { note: donutLate.note });
  await home.screenshot({ path: path.join(OUT, "live-slide3-1440.png") });

  // 7. 第 4 张：等比记忆曲线（不拉伸）+ 曲线从 0 描出
  await home.evaluate(() => document.querySelectorAll(".ai-dot")[3].click());
  await sleep(150);
  const memEarly = await home.evaluate(() => {
    const el = document.querySelector(".ai-slide.is-active .ai-mem-line");
    return el ? parseFloat(getComputedStyle(el).strokeDashoffset) : null;
  });
  await sleep(1700);
  const mem = await home.evaluate(() => {
    const svg = document.querySelector(".ai-mem-chart svg");
    const el = document.querySelector(".ai-slide.is-active .ai-mem-line");
    const rr = svg?.getBoundingClientRect();
    return svg ? {
      vb: svg.getAttribute("viewBox"),
      par: svg.getAttribute("preserveAspectRatio"),
      w: Math.round(rr.width), h: Math.round(rr.height),
      ratio: +(rr.width / rr.height).toFixed(2),
      days: [...document.querySelectorAll(".ai-mem-day")].map((x) => x.textContent?.trim()),
      lineOff: el ? parseFloat(getComputedStyle(el).strokeDashoffset) : null,
    } : null;
  });
  check("记忆曲线等比显示（viewBox 560×132、非 none 拉伸、高 ≥ 110）", !!mem && mem.vb === "0 0 560 132" && mem.par !== "none" && mem.h >= 110 && Math.abs(mem.ratio - 560 / 132) < 0.25, mem);
  check("记忆曲线从 0 描出（dashoffset 降至 0）", memEarly !== null && memEarly > 0.2 && mem.lineOff !== null && mem.lineOff < 0.05, { early: memEarly, late: mem?.lineOff });
  check("记忆曲线带 5 个日期标签", !!mem && mem.days.length === 5, { days: mem?.days });
  await home.screenshot({ path: path.join(OUT, "live-slide4-1440.png") });

  // 8. 回到第 1 张，截整页
  await home.evaluate(() => document.querySelectorAll(".ai-dot")[0].click());
  await home.evaluate(() => window.scrollTo(0, 0));
  await sleep(900);
  await home.screenshot({ path: path.join(OUT, "live-home-1440.png") });

  // 9. 移动端 390
  const mobile = await browser.newPage();
  await mobile.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await mobile.goto(withShare("/"), { waitUntil: "domcontentloaded", timeout: 60000 });
  await mobile.waitForSelector(".ai-stage", { timeout: 45000 });
  await sleep(1800);
  await mobile.evaluate(() => document.querySelector(".pet-shop-close")?.click());
  await sleep(500);
  const m = await mobile.evaluate(() => {
    const s = document.querySelector(".sched-scroll");
    return {
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      stageH: Math.round(document.querySelector(".ai-stage").getBoundingClientRect().height),
      schedH: Math.round(document.querySelector(".sched-card").getBoundingClientRect().height),
      sh: s?.scrollHeight ?? -1,
      ch: s?.clientHeight ?? -1,
      parts: [...document.querySelectorAll(".sched-group-tag")].map((e) => (e.textContent || "").trim()),
    };
  });
  check("390 手机端不横向溢出、舞台/日程高度正常且日程可滚动", m.overflow <= 0 && m.stageH >= 280 && m.schedH >= 360 && m.sh > m.ch && m.parts.length === 3, m);
  await mobile.screenshot({ path: path.join(OUT, "live-home-390.png") });

  // 10. 回归：/vocab 可打开（分享码不会丢）
  const nav = await browser.newPage();
  await nav.setViewport({ width: 1440, height: 900 });
  await nav.goto(withShare("/vocab"), { waitUntil: "domcontentloaded", timeout: 60000 });
  await sleep(2500);
  const navInfo = await nav.evaluate(() => ({ path: location.pathname, title: document.title, len: document.body.innerText.length }));
  check("带 sharecode 深链 /vocab 可直达", navInfo.path === "/vocab" && navInfo.len > 100, navInfo);

  // 10.5 其他板块背景：与首页同款四色动态画布 + 天蓝光晕，但更浅一档且不透到组件上
  {
    const sec = await browser.newPage();
    track(sec, "sections");
    await sec.setViewport({ width: 1440, height: 900 });
    const routes = ["/vocab", "/mistakes", "/favorites", "/insights", "/leaderboard", "/profile", "/papers", "/arcade", "/create", "/vocab/stats", "/arcade/vocab"];
    const rows = [];
    for (const r of routes) {
      await sec.goto(withShare(r), { waitUntil: "domcontentloaded", timeout: 60000 });
      // 生词本 / 个人中心等重页面客户端水合较慢，画布首帧约 2s 才打上 --live；等它出现再断言，避免误判
      await sec
        .waitForFunction(
          () => {
            const a = document.querySelector(".home-ambient");
            return !a || a.classList.contains("home-ambient--live");
          },
          { timeout: 8000 },
        )
        .catch(() => {});
      await sleep(150);
      rows.push(await sec.evaluate((route) => {
        const a = document.querySelector(".home-ambient");
        const c = document.querySelector(".home-ambient-canvas");
        const g = document.querySelector(".home-ambient-glow");
        const hdr = document.querySelector("header.sticky");
        const gs = document.querySelector(".glass-scope");
        const card = document.querySelector(".glass-card, .card-game, .arcade-card");
        const gc = g ? getComputedStyle(g) : null;
        const cc = card ? getComputedStyle(card) : null;
        return {
          route,
          ambient: !!a,
          soft: !!a && a.classList.contains("home-ambient--soft"),
          live: !!a && a.classList.contains("home-ambient--live"),
          fallbackOff: a ? getComputedStyle(a, "::before").display === "none" : false,
          z: a ? getComputedStyle(a).zIndex : null,
          canvasOp: c ? getComputedStyle(c).opacity : null,
          canvasCount: document.querySelectorAll(".home-ambient-canvas").length,
          glowInAmbient: !!g && g.parentElement === a,
          glowSky: !!gc && gc.backgroundImage.includes("rgba(126, 200, 250") && gc.mixBlendMode === "multiply",
          bodyBg: getComputedStyle(document.body).backgroundColor,
          headerBg: hdr ? getComputedStyle(hdr).backgroundColor : null,
          headerBackdrop: hdr ? getComputedStyle(hdr).backdropFilter : null,
          oldSpots: gs ? getComputedStyle(gs, "::before").display : "none",
          cardBg: cc ? cc.backgroundColor : null,
          cardBgImg: cc ? cc.backgroundImage : null,
          cardBackdrop: cc ? cc.backdropFilter : null,
          dx: document.documentElement.scrollWidth - window.innerWidth,
        };
      }, r));
    }
    const ok = rows.every(
      (x) =>
        x.ambient && x.soft && x.live && x.fallbackOff && x.z === "-1" && x.canvasOp === "0.55" && x.canvasCount === 1 &&
        x.glowInAmbient && x.glowSky && x.bodyBg === "rgba(0, 0, 0, 0)" &&
        x.headerBg === "rgb(250, 248, 243)" && x.headerBackdrop === "none" &&
        x.oldSpots === "none" && x.dx <= 1 &&
        // ds-skin 台面卡片是「不透明渐变底」：background 用 linear-gradient 时 backgroundColor 会算成 rgba(0,0,0,0)，
        // 渐变底或实色底都算不透明，且都不能带毛玻璃透背景
        (x.cardBg === null || ((/^rgb\(/.test(x.cardBg) || /^linear-gradient\(/.test(x.cardBgImg || "")) && x.cardBackdrop === "none")),
    );
    check(
      "线上其他板块背景：11 页统一淡一档四色动态画布 + 天蓝光晕（z-index:-1 在组件之下、opacity .55）；卡片不透明不透背景；页头实色纸底；旧静态光斑关闭；无溢出",
      ok,
      rows.map((x) => [x.route, x.soft, x.canvasOp, x.z, x.glowSky, x.headerBg, x.oldSpots, x.cardBg, x.cardBackdrop, x.dx]),
    );
    await sec.close();
  }

  // 已知平台云服务探测（与首页样式改动无关，演示账号未开通 WorkBuddy 云 Auth / 云模型）：
  //   - 登录页探 /.cloud/auth/v1/signin 返回 400 后回落本地库登录；
  //   - /mistakes 的 AI 面板挂载即预取 cloud.llm.models.list()（/.cloud/llm/models）返回 401，组件 catch 后走服务端兜底；
  //   - 其它页面在未登录云会话时探 /.cloud/auth/v1/user/me 返回 401。
  // 仅把「/.cloud/ 下且 400/401/403」的响应视为已知探测；任何其它 ≥400 响应或控制台报错仍判失败。
  const cloudBad = badResp.filter((x) => x.includes("/.cloud/") && /\s40[013]\s/.test(x));
  const otherBad = badResp.filter((x) => !cloudBad.includes(x));
  const cloudProbe = cloudBad.filter((x) => x.includes("/.cloud/auth/v1/signin"));
  const realErrors = errors.filter((e) => {
    const m = e.match(/status of (400|401|403)/);
    return !(m && otherBad.length === 0 && cloudBad.some((x) => x.includes(" " + m[1] + " ")));
  });
  check("首页/深链 0 控制台或页面报错（排除已知云服务探测 400/401/403）", realErrors.length === 0 && otherBad.length === 0, {
    realErrors: realErrors.slice(0, 4),
    otherBad: otherBad.slice(0, 6),
    knownCloudAuthProbe: cloudProbe.length,
    knownCloudProbes: cloudBad.slice(0, 6),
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
