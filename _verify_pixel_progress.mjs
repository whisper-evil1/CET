/**
 * PixelProgress（统一进度组件）专项验收。
 *
 * 覆盖用户本轮要求：
 *   T1 进度方向与同步：进场进度 0→100 从左到右；百分比/进度条/朱砂线/蒙层
 *      四者读数逐帧一致（修复 44% 数字对应 80% 线的错位）。
 *   T2 切换板块：点击导航立即出现进度组件，不出现骨架屏、不出现「正在打开…」
 *      导航胶囊/顶部细线；路由提交后走到 100% 再淡出并落到 /vocab。
 *   T3 板块响应 > 3 秒：进度组件全程停留，百分比随响应时间继续推进（非假 100），
 *      响应到达后才走到 100%。
 *   T4 登录：提交登录 → 进度组件（task / 正在登录）跟随响应时间推进 → 100%
 *      后进入首页；登录失败会收场并露出错误提示（T4b）。
 *   T5 退出登录：点退出 → 进度组件（正在退出登录）→ 100% 后回登录页。
 *   T6 冷启动唤醒：查词撞上 503 x-boot-state → wake 进度按 /__boot 真实阶段
 *      （starting≈94%）同步显示，就绪后自动重发并出词卡。
 *   T7 静态检查：无 loading.tsx / skeleton 组件与引用；无导航胶囊/顶部细线。
 *   T8 窄屏 390px：进度条在视口内、无横向溢出。
 *
 * 用法：node _verify_pixel_progress.mjs   （先起本地 3210 服务；BASE 可覆盖）
 */
import puppeteer from "puppeteer-core";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { PrismaClient } from "@prisma/client";
import { encode } from "next-auth/jwt";
import bcrypt from "bcryptjs";

const BASE = process.env.BASE ?? "http://127.0.0.1:3210";
const CHROME = process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const OUT = path.join(process.cwd(), "_shots", "progress");
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function readEnv() {
  const out = {};
  const file = path.join(process.cwd(), ".env");
  if (fs.existsSync(file)) {
    for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      let v = m[2].trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      out[m[1]] = v;
    }
  }
  return out;
}
const env = { ...process.env, ...readEnv() };
const SECRET = env.AUTH_SECRET ?? "dev-only-secret-change-me";
const DB_URL = process.env.CET_DB_URL ?? `file:${path.join(os.homedir(), ".cet-data", "cet.db").replace(/\\/g, "/")}`;
const prisma = new PrismaClient({ datasources: { db: { url: DB_URL } } });
const ADMIN_EMAILS = (env.ADMIN_EMAILS ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
const COOKIE_NAME = "__Secure-authjs.session-token";

const TEST_EMAIL = "progress-verify@cet.local";
const TEST_PASSWORD = "progress-pass-123";

async function ensureTestUser() {
  const hash = await bcrypt.hash(TEST_PASSWORD, 10);
  const user = await prisma.user.upsert({
    where: { email: TEST_EMAIL },
    update: { password: hash, name: "进度验收同学" },
    create: { email: TEST_EMAIL, password: hash, name: "进度验收同学" },
  });
  const token = await encode({
    token: { sub: user.id, uid: user.id, id: user.id, email: user.email, name: user.name ?? "同学" },
    secret: SECRET,
    salt: COOKIE_NAME,
  });
  return { user, cookie: `${COOKIE_NAME}=${token}` };
}
const { cookie: STUDENT_COOKIE } = await ensureTestUser();

const results = [];
const check = (name, pass, detail = "") => {
  results.push({ name, pass: !!pass });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail !== "" ? " — " + detail : ""}`);
};

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--window-size=1440,900"],
});

/** 在页面里安装采样函数：一次读取进度组件的全部读数 */
const SAMPLE_FN = `
window.__ppSample = function () {
  const root = document.querySelector("[data-pixel-progress]");
  if (!root) return null;
  const inner = root.querySelector('[class*="inner"]');
  const veil = root.querySelector('[class*="veil"]');
  const edge = root.querySelector('[class*="edge"]');
  const fill = root.querySelector('[class*="barFill"]');
  const bar = root.querySelector('[role="progressbar"]');
  const pctEl = root.querySelector('[class*="pct"] b');
  const statusEl = root.querySelector('[class*="status"]');
  const cs = getComputedStyle(root);
  const ir = inner.getBoundingClientRect();
  const er = edge.getBoundingClientRect();
  const vr = veil.getBoundingClientRect();
  const br = bar.getBoundingClientRect();
  const fr = fill.getBoundingClientRect();
  const top = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
  return {
    phase: root.getAttribute("data-pixel-progress"),
    kind: root.getAttribute("data-progress-kind"),
    pct: Number(root.getAttribute("data-pct")),
    label: Number((pctEl && pctEl.textContent) || NaN),
    aria: Number(bar.getAttribute("aria-valuenow")),
    edgeRatio: ((er.left + er.width / 2 - ir.left) / ir.width) * 100,
    veilRatio: ((vr.left - ir.left) / ir.width) * 100,
    fillRatio: (fr.width / br.width) * 100,
    fillLeftRatio: ((fr.left - br.left) / br.width) * 100,
    status: statusEl ? statusEl.textContent : "",
    blocking: root.getAttribute("data-blocking"),
    z: cs.zIndex,
    pos: cs.position,
    bg: cs.backgroundColor,
    opacity: cs.opacity,
    rect: { w: root.getBoundingClientRect().width, h: root.getBoundingClientRect().height },
    vw: innerWidth,
    vh: innerHeight,
    onTop: !!top && (top === root || root.contains(top)),
    hasBar: !!bar,
    hasSkel: !!document.querySelector(".cet-skel, .react-loading-skeleton"),
    hasPill: !!document.querySelector(".nav-watch, .nav-watch__pill, .page-transition"),
  };
};
window.__ppStartSampler = function (ms) {
  window.__ppSamples = [];
  if (window.__ppTimer) clearInterval(window.__ppTimer);
  window.__ppTimer = setInterval(function () {
    const s = window.__ppSample();
    if (s) window.__ppSamples.push({ t: Math.round(performance.now()), ...s });
  }, ms || 35);
};
window.__ppStopSampler = function () {
  if (window.__ppTimer) clearInterval(window.__ppTimer);
  window.__ppTimer = null;
  return window.__ppSamples || [];
};
`;

function syncErrors(s) {
  const errs = [];
  if (!s) return ["sample null"];
  const near = (a, b, tol, name) => {
    if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a - b) > tol) {
      errs.push(`${name}: ${Number.isFinite(a) ? a.toFixed(2) : a} vs ${Number.isFinite(b) ? b.toFixed(2) : b}`);
    }
  };
  near(s.label, Math.round(s.fillRatio), 1.6, "label≈fill");
  near(s.pct, Math.round(s.fillRatio), 1.6, "pct≈fill");
  near(s.aria, Math.round(s.fillRatio), 1.6, "aria≈fill");
  near(s.edgeRatio, s.fillRatio, 1.8, "edge≈fill");
  near(s.veilRatio, s.fillRatio, 1.8, "veilStart≈fill");
  near(s.fillLeftRatio, 0, 0.8, "fill anchored left");
  if (s.fillRatio < -0.5 || s.fillRatio > 100.5) errs.push(`fill out of range ${s.fillRatio}`);
  if (!s.hasBar) errs.push("missing progressbar");
  if (s.hasSkel) errs.push("skeleton present");
  if (s.hasPill) errs.push("nav pill/page-transition present");
  return errs;
}

async function newPage(opts = {}) {
  const ctx = opts.isolated ? await browser.createBrowserContext() : null;
  const page = ctx ? await ctx.newPage() : await browser.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(String(e)));
  await page.setViewport(opts.viewport ?? { width: 1440, height: 900, deviceScaleFactor: 1 });
  if (opts.cookie !== false) {
    await page.setExtraHTTPHeaders({ cookie: STUDENT_COOKIE });
  }
  await page.evaluateOnNewDocument((kill) => {
    try {
      localStorage.setItem("pet:id", "tuantuan");
      if (kill) sessionStorage.clear();
    } catch {}
    window.__ppWatch = { skel: 0, pill: 0, watched: 0, kinds: [] };
    const mo = new MutationObserver(function () {
      const w = window.__ppWatch;
      if (!w) return;
      if (document.querySelector(".cet-skel, .react-loading-skeleton")) w.skel++;
      if (document.querySelector(".nav-watch, .nav-watch__pill, .page-transition")) w.pill++;
      const r = document.querySelector("[data-pixel-progress]");
      if (r) {
        w.watched++;
        const k = r.getAttribute("data-progress-kind");
        if (w.kinds[w.kinds.length - 1] !== k) w.kinds.push(k);
      }
    });
    const startMo = () => {
      if (document.documentElement) mo.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-pixel-progress", "data-progress-kind"] });
      else document.addEventListener("DOMContentLoaded", startMo, { once: true });
    };
    startMo();
  }, !!opts.freshStorage);
  if (opts.intercept) {
    await page.setRequestInterception(true);
    page.on("request", (req) => {
      if (req.isInterceptResolutionHandled()) return;
      Promise.resolve(opts.intercept(req, page)).catch(() => {});
    });
  }
  return { page, errs, ctx };
}

const json = (status, obj, extra = {}) => ({
  status,
  contentType: "application/json",
  headers: { "content-type": "application/json", ...extra },
  body: JSON.stringify(obj),
});
const isRsc = (req) => {
  const h = req.headers();
  return h["rsc"] === "1" || /[?&]_rsc=/.test(req.url());
};
const isPrefetch = (req) => {
  const h = req.headers();
  return h["next-router-prefetch"] === "1" || String(h["purpose"] || "") === "prefetch";
};
const pathnameOf = (u) => {
  try {
    return new URL(u).pathname;
  } catch {
    return "";
  }
};

async function waitOverlayGone(page, timeout = 5000) {
  return page
    .waitForFunction(() => !document.querySelector("[data-pixel-progress]"), { timeout, polling: 30 })
    .then(() => true)
    .catch(() => false);
}

async function clickNavTo(page, targetPath) {
  const ok = await page.evaluate((p) => {
    const a = Array.from(document.querySelectorAll("a[href]")).find((el) => {
      try {
        return new URL(el.href, location.href).pathname === p;
      } catch {
        return false;
      }
    });
    if (!a) return false;
    a.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    return true;
  }, targetPath);
  return ok;
}

try {
  /* ============================ T7 静态检查 ============================ */
  {
    const loadingFiles = [];
    const walk = (dir) => {
      for (const n of fs.readdirSync(dir)) {
        const p = path.join(dir, n);
        const st = fs.statSync(p);
        if (st.isDirectory()) walk(p);
        else if (n === "loading.tsx") loadingFiles.push(path.relative(process.cwd(), p));
      }
    };
    walk(path.join(process.cwd(), "src", "app"));
    check("T7a 路由级骨架 loading.tsx 全部移除", loadingFiles.length === 0, loadingFiles.join(","));
    check(
      "T7b skeleton 组件目录已删除",
      !fs.existsSync(path.join(process.cwd(), "src", "components", "skeleton")),
    );
    const offenders = [];
    const walk2 = (dir) => {
      for (const n of fs.readdirSync(dir)) {
        const p = path.join(dir, n);
        const st = fs.statSync(p);
        if (st.isDirectory()) walk2(p);
        else if (/\.(ts|tsx|css)$/.test(n)) {
          const t = fs.readFileSync(p, "utf8");
          if (/react-loading-skeleton|nav-watch__pill|page-transition__bar|正在打开/.test(t)) {
            // 注释里提到旧名字不算：只看非注释行
            const code = t
              .replace(/\/\*[\s\S]*?\*\//g, "")
              .replace(/^\s*\/\/.*$/gm, "")
              .replace(/^\s*\*.*$/gm, "");
            if (/react-loading-skeleton|nav-watch__pill|page-transition__bar|正在打开/.test(code)) {
              offenders.push(path.relative(process.cwd(), p));
            }
          }
        }
      }
    };
    walk2(path.join(process.cwd(), "src"));
    check("T7c 源码不再引用骨架库/导航胶囊/顶部细进度线", offenders.length === 0, offenders.join(","));
    const serverSrc = fs.readFileSync(path.join(process.cwd(), "server.cjs"), "utf8");
    check(
      "T7d 引导页含显式进度条（barfill）且宽度绑定 pct",
      /id="barfill"/.test(serverSrc) && /barfill\.style\.width\s*=\s*p\.toFixed/.test(serverSrc),
    );
    check(
      "T7e 源码只剩 PixelProgress 一套进度画面（BootSplash/WakeCover 旧文件已删）",
      !fs.existsSync(path.join(process.cwd(), "src", "components", "boot-splash.tsx")) &&
        !fs.existsSync(path.join(process.cwd(), "src", "components", "wake-cover.tsx")) &&
        fs.existsSync(path.join(process.cwd(), "src", "components", "pixel-progress.tsx")),
    );
  }

  /* ============================ T1 进场进度方向与同步 ============================ */
  {
    const { page, errs } = await newPage({ cookie: false, freshStorage: true });
    await page.goto(BASE + "/login", { waitUntil: "domcontentloaded", timeout: 45000 });
    await page.evaluate(SAMPLE_FN);
    const samples = [];
    let shot = false;
    const t0 = Date.now();
    while (Date.now() - t0 < 2200) {
      const s = await page.evaluate(() => window.__ppSample && window.__ppSample());
      if (s) {
        samples.push(s);
        if (!shot && s.phase === "on" && s.pct >= 15) {
          await page.screenshot({ path: path.join(OUT, "boot-entry-1440.png") });
          shot = true;
        }
      }
      await sleep(28);
    }
    const gone = await waitOverlayGone(page, 3000);

    const onSamples = samples.filter((s) => s.phase === "on" && s.kind === "boot");
    const allSync = onSamples.every((s) => syncErrors(s).length === 0);
    const badSync = onSamples.map((s) => syncErrors(s)).find((e) => e.length > 0);
    let monotonic = true;
    for (let i = 1; i < onSamples.length; i++) {
      if (onSamples[i].fillRatio + 0.6 < onSamples[i - 1].fillRatio) monotonic = false;
    }
    const maxPct = Math.max(0, ...onSamples.map((s) => s.fillRatio));
    const first = onSamples[0];
    check(
      "T1a 进场进度组件出现（像素书桌/z=9998/全屏/纸底/不拦截点击）",
      onSamples.length >= 3 &&
        first &&
        first.pos === "fixed" &&
        first.z === "9998" &&
        Math.abs(first.rect.w - first.vw) <= 1 &&
        Math.abs(first.rect.h - first.vh) <= 1 &&
        /rgb\(250,\s*248,\s*243\)/.test(first.bg) &&
        first.blocking === "0" &&
        !first.onTop,
      JSON.stringify({ n: onSamples.length, first: first && { z: first.z, bg: first.bg, blocking: first.blocking } }),
    );
    check(
      "T1b 进度 0→100 从左到右单调推进（有进度条且填充锚在左侧）",
      onSamples.length >= 3 && monotonic && maxPct >= 60 && (first?.fillRatio ?? 0) <= 60,
      `n=${onSamples.length} first=${first?.fillRatio?.toFixed(1)} max=${maxPct.toFixed(1)} monotonic=${monotonic}`,
    );
    check(
      "T1c 百分比 / 进度条 / 朱砂线 / 蒙层逐帧同步（无 44% 配 80% 错位）",
      allSync,
      badSync ? JSON.stringify(badSync) : `samples=${onSamples.length} e.g. ${JSON.stringify(onSamples.map((s) => [Math.round(s.fillRatio), s.label, Math.round(s.edgeRatio)]).slice(0, 8))}`,
    );
    check("T1d 进场进度结束后组件卸载、页面正常交互", gone, `errs=${errs.slice(0, 1).join("|")}`);
    check("T1e 无页面脚本异常", errs.length === 0, errs.slice(0, 2).join(" | "));
    await page.close();
  }

  /* ============================ T2 切换板块：进度组件替代骨架 ============================ */
  {
    const state = { arm: false, clickAt: 0, delayMs: 900, rscSeen: 0, path: "/vocab", held: [] };
    const releaseHeld = () => {
      for (const req of state.held.splice(0)) {
        try {
          req.continue().catch(() => {});
        } catch {}
      }
    };
    const { page, errs } = await newPage({
      intercept: (req) => {
        const p = pathnameOf(req.url());
        if (p === state.path && isRsc(req)) {
          if (!state.arm) {
            state.held.push(req);
            return;
          }
          state.rscSeen++;
          const left = state.delayMs - (Date.now() - state.clickAt);
          if (left > 0) setTimeout(() => req.continue().catch(() => {}), left);
          else req.continue();
          return;
        }
        return req.continue();
      },
    });
    await page.goto(BASE + "/", { waitUntil: "domcontentloaded", timeout: 45000 });
    await waitOverlayGone(page, 4000);
    await page.evaluate(SAMPLE_FN);
    await sleep(150);

    const before = await page.evaluate(() => ({
      cover: !!document.querySelector("[data-pixel-progress]"),
      skel: !!document.querySelector(".cet-skel"),
      pill: !!document.querySelector(".nav-watch, .nav-watch__pill"),
      path: location.pathname,
    }));
    check("T2a 进入首页后进度组件已收场、无骨架无胶囊", !before.cover && !before.skel && !before.pill && before.path === "/", JSON.stringify(before));

    // 预取请求先扣住；点击瞬间开始计时，delayMs 后放行，等价于「慢 900ms 的 RSC 响应」
    state.arm = true;
    state.clickAt = Date.now();
    const clicked = await clickNavTo(page, "/vocab");
    setTimeout(releaseHeld, state.delayMs);
    await sleep(110);
    const mid = await page.evaluate(() => window.__ppSample());
    await page.evaluate(() => window.__ppStartSampler(35));
    await sleep(380);
    if (mid && mid.phase === "on") await page.screenshot({ path: path.join(OUT, "route-vocab-1440.png") });
    await sleep(150);
    const arrived = await page
      .waitForFunction(() => location.pathname === "/vocab" && !document.querySelector("[data-pixel-progress]"), { timeout: 8000, polling: 40 })
      .then(() => true)
      .catch(() => false);
    const contentOk = await page
      .waitForFunction(() => /生词本|背单词|单词/.test(document.body.innerText.slice(0, 2000)), { timeout: 5000, polling: 60 })
      .then(() => true)
      .catch(() => false);
    const samples = await page.evaluate(() => window.__ppStopSampler());
    const after = await page.evaluate(() => ({
      path: location.pathname,
      cover: !!document.querySelector("[data-pixel-progress]"),
      waking: document.documentElement.getAttribute("data-waking"),
      skel: !!document.querySelector(".cet-skel, .react-loading-skeleton"),
      pill: !!document.querySelector(".nav-watch, .nav-watch__pill, .page-transition"),
      watch: window.__ppWatch,
      body: document.body.innerText.replace(/\s+/g, " ").slice(0, 80),
    }));
    const allSync = samples.every((s) => syncErrors(s).length === 0);
    const bad = samples.map((s) => syncErrors(s)).find((e) => e.length > 0);
    const maxPct = Math.max(0, ...samples.map((s) => s.pct));
    const saw100 = samples.some((s) => s.phase === "out" && s.pct === 100) || maxPct === 100;
    let mono = true;
    for (let i = 1; i < samples.length; i++) if (samples[i].pct + 1 < samples[i - 1].pct) mono = false;

    check("T2b 点击导航立刻出现进度组件（route 会话、拦截点击、盖在最上层）", clicked && !!mid && mid.phase === "on" && mid.kind === "route" && mid.blocking === "1" && mid.onTop, JSON.stringify(mid && { phase: mid.phase, kind: mid.kind, pct: mid.pct, blocking: mid.blocking, onTop: mid.onTop }));
    check("T2c 等待期间无骨架屏、无「正在打开…」胶囊/顶部细线", !!mid && !mid.hasSkel && !mid.hasPill && before && samples.every((s) => !s.hasSkel && !s.hasPill), JSON.stringify({ midSkel: mid?.hasSkel, midPill: mid?.hasPill }));
    check("T2d 进度条随响应时间从左到右推进、四读数同步", samples.length >= 3 && mono && allSync && samples.some((s) => s.pct > 0), bad ? JSON.stringify(bad) : `n=${samples.length} pcts=${samples.map((s) => s.pct).join(",")}`);
    check("T2e 响应到达后先走到 100% 再淡出（out 阶段 pct=100）", saw100 && !!samples.find((s) => s.phase === "out"), `max=${maxPct} phases=${[...new Set(samples.map((s) => s.phase))].join(",")}`);
    check("T2f 落到 /vocab 且内容完整、无残留骨架/胶囊/data-waking", arrived && contentOk && after.path === "/vocab" && !after.cover && after.waking === null && !after.skel && !after.pill && after.watch.skel === 0 && after.watch.pill === 0, JSON.stringify({ arrived, contentOk, after }));
    check("T2g 点击确实命中了被延迟的真实 RSC 请求", state.rscSeen > 0, `rscSeen=${state.rscSeen} held=${state.held.length}`);
    await page.screenshot({ path: path.join(OUT, "route-vocab-after-1440.png") });
    check("T2h 无页面脚本异常", errs.length === 0, errs.slice(0, 2).join(" | "));
    await page.close();
  }

  /* ============================ T3 板块响应超过 3 秒 ============================ */
  {
    const state = { arm: false, clickAt: 0, delayMs: 3600, rscSeen: 0, path: "/papers", held: [] };
    const releaseHeld = () => {
      for (const req of state.held.splice(0)) {
        try {
          req.continue().catch(() => {});
        } catch {}
      }
    };
    const { page, errs } = await newPage({
      intercept: (req) => {
        const p = pathnameOf(req.url());
        if (p === state.path && isRsc(req)) {
          if (!state.arm) {
            state.held.push(req);
            return;
          }
          state.rscSeen++;
          const left = state.delayMs - (Date.now() - state.clickAt);
          if (left > 0) setTimeout(() => req.continue().catch(() => {}), left);
          else req.continue();
          return;
        }
        return req.continue();
      },
    });
    await page.goto(BASE + "/", { waitUntil: "domcontentloaded", timeout: 45000 });
    await waitOverlayGone(page, 4000);
    await page.evaluate(SAMPLE_FN);
    await sleep(120);
    state.arm = true;
    state.clickAt = Date.now();
    const clicked = await clickNavTo(page, "/papers");
    setTimeout(releaseHeld, state.delayMs);
    await page.evaluate(() => window.__ppStartSampler(60));
    const points = [];
    let prevAt = 0;
    for (const at of [350, 1300, 2600, 3400]) {
      await sleep(Math.max(0, at - prevAt));
      prevAt = at;
      const s = await page.evaluate(() => window.__ppSample());
      points.push({ at, s });
      if (at === 1300) await page.screenshot({ path: path.join(OUT, "route-slow-3s-1440.png") });
    }
    const arrived = await page
      .waitForFunction(() => location.pathname === "/papers" && !document.querySelector("[data-pixel-progress]"), { timeout: 9000, polling: 50 })
      .then(() => true)
      .catch(() => false);
    const samples = await page.evaluate(() => window.__ppStopSampler());
    const allSync = samples.every((s) => syncErrors(s).length === 0) && points.every((p) => !p.s || syncErrors(p.s).length === 0);
    const pctAt = (i) => points[i].s?.pct ?? NaN;
    const watchedLong = points.every((p) => p.s && p.s.phase === "on" && p.s.kind === "route" && p.s.pct <= 96);
    const rising = pctAt(3) > pctAt(1) && pctAt(1) > pctAt(0) && pctAt(2) > pctAt(1);
    const maxPct = Math.max(0, ...samples.map((s) => s.pct));
    const after = await page.evaluate(() => ({
      path: location.pathname,
      cover: !!document.querySelector("[data-pixel-progress]"),
      skel: !!document.querySelector(".cet-skel, .react-loading-skeleton"),
      pill: !!document.querySelector(".nav-watch, .nav-watch__pill, .page-transition"),
      watch: window.__ppWatch,
    }));
    check("T3a 慢响应（3.6s）期间进度组件持续停留、类型 route、拦截点击", clicked && watchedLong, JSON.stringify(points.map((p) => p.s && { at: p.at, pct: p.s.pct, phase: p.s.phase, kind: p.s.kind })));
    check("T3b 百分比随响应时间持续上升且不提前到 100（≤96）", rising && pctAt(3) > 60, `pct=${[0, 1, 2, 3].map(pctAt).join("→")}`);
    check("T3c >3s 全程四读数同步（进度条/朱砂线/蒙层/百分比）", allSync, allSync ? "" : JSON.stringify(samples.map((s) => syncErrors(s)).find((e) => e.length > 0)));
    check("T3d 响应到达后走到 100% 并落到 /papers", arrived && maxPct === 100 && samples.some((s) => s.phase === "out") && after.path === "/papers" && !after.cover, JSON.stringify({ arrived, maxPct, after }));
    check("T3e 全程没有出现骨架/胶囊/顶部细线", after.watch.skel === 0 && after.watch.pill === 0 && !after.skel && !after.pill, JSON.stringify(after.watch));
    check("T3f 确实命中了被延迟 3.6s 的 RSC 请求", state.rscSeen > 0, `rscSeen=${state.rscSeen} held=${state.held.length}`);
    check("T3g 无页面脚本异常", errs.length === 0, errs.slice(0, 2).join(" | "));
    await page.close();
  }

  /* ============================ T4 登录进度组件 ============================ */
  {
    let credCalls = 0;
    const { page, errs, ctx } = await newPage({
      isolated: true,
      cookie: false,
      intercept: (req) => {
        if (req.method() === "POST" && req.url().includes("/api/auth/callback/credentials")) {
          credCalls++;
          setTimeout(() => req.continue().catch(() => {}), 950);
          return;
        }
        return req.continue();
      },
    });
    await page.goto(BASE + "/login", { waitUntil: "networkidle2", timeout: 45000 });
    await waitOverlayGone(page, 4000);
    await page.evaluate(SAMPLE_FN);
    await sleep(120);
    await page.type("#login-email", TEST_EMAIL);
    await page.type("#login-password", TEST_PASSWORD);
    const samplesBefore = await page.evaluate(() => ({ cover: !!document.querySelector("[data-pixel-progress]") }));
    await page.click('form button[type="submit"]');
    await sleep(120);
    const mid = await page.evaluate(() => window.__ppSample());
    await page.evaluate(() => window.__ppStartSampler(40));
    await sleep(260);
    await page.screenshot({ path: path.join(OUT, "login-mid-1440.png") });
    const samples = await page.evaluate(() => window.__ppStopSampler());
    const landed = await page
      .waitForFunction(() => location.pathname === "/" && document.body.innerText.length > 200, { timeout: 15000, polling: 60 })
      .then(() => true)
      .catch(() => false);
    const tLand = Date.now();
    const goneFast = await waitOverlayGone(page, 2500);
    const msToGone = Date.now() - tLand;
    const after = await page.evaluate(() => ({
      path: location.pathname,
      cover: !!document.querySelector("[data-pixel-progress]"),
      bootAttr: !!document.querySelector("[data-boot-splash]"),
      body: document.body.innerText.replace(/\s+/g, " ").slice(0, 120),
      watch: window.__ppWatch,
    }));
    const allSync = samples.every((s) => syncErrors(s).length === 0) && (!mid || syncErrors(mid).length === 0);
    const bad = samples.map((s) => syncErrors(s)).find((e) => e.length > 0);
    let mono = true;
    for (let i = 1; i < samples.length; i++) if (samples[i].pct + 1 < samples[i - 1].pct) mono = false;
    check("T4a 登录前无残留进度组件", !samplesBefore.cover, JSON.stringify(samplesBefore));
    check(
      "T4b 提交登录后亮起进度组件（task / 正在登录 / 拦截点击 / 百分比随响应上升）",
      !!mid && mid.phase === "on" && mid.kind === "task" && /正在登录/.test(mid.status) && mid.blocking === "1" && samples.length >= 2 && mono && samples[samples.length - 1].pct > samples[0].pct,
      JSON.stringify({ mid: mid && { kind: mid.kind, status: mid.status, pct: mid.pct, blocking: mid.blocking }, pcts: samples.map((s) => s.pct) }),
    );
    check("T4c 登录进度四读数同步、无骨架无胶囊", allSync && !mid?.hasSkel && !mid?.hasPill, bad ? JSON.stringify(bad) : "");
    check("T4d 登录请求确实经过真实回调（被延迟 950ms）", credCalls === 1, `credCalls=${credCalls}`);
    check(
      "T4e 登录成功进入首页、进度组件收场、且不重播进场进度",
      landed && goneFast && msToGone < 1500 && after.path === "/" && !after.cover && !after.bootAttr && after.watch.skel === 0 && after.watch.pill === 0,
      JSON.stringify({ landed, goneFast, msToGone, after: { path: after.path, cover: after.cover, bootAttr: after.bootAttr, watch: after.watch } }),
    );
    check("T4f 无页面脚本异常", errs.length === 0, errs.slice(0, 2).join(" | "));
    await page.close();
    if (ctx) await ctx.close();
  }

  /* ============================ T4b 登录失败：收场并露出错误 ============================ */
  {
    let calls = 0;
    const { page, errs, ctx } = await newPage({
      isolated: true,
      cookie: false,
      intercept: (req) => {
        if (req.method() === "POST" && req.url().includes("/api/auth/callback/credentials")) {
          calls++;
          setTimeout(() => {
            req
              .respond({
                status: 401,
                contentType: "application/json",
                body: JSON.stringify({ url: `${BASE}/login?error=CredentialsSignin&code=credentials` }),
              })
              .catch(() => {});
          }, 420);
          return;
        }
        return req.continue();
      },
    });
    await page.goto(BASE + "/login", { waitUntil: "networkidle2", timeout: 45000 });
    await waitOverlayGone(page, 4000);
    await page.evaluate(SAMPLE_FN);
    await sleep(100);
    await page.type("#login-email", TEST_EMAIL);
    await page.type("#login-password", "wrong-password-xxx");
    // 直接触发表单提交（避免宠物换装弹窗等浮层偶然挡住按钮导致假失败）
    await page.evaluate(() => document.querySelector("form")?.requestSubmit());
    await sleep(150);
    const mid = await page.evaluate(() => window.__ppSample && window.__ppSample());
    const gone = await waitOverlayGone(page, 4000);
    const errShown = await page
      .waitForFunction(
        () => {
          const p = Array.from(document.querySelectorAll("p")).find((x) => /邮箱或密码|Incorrect email/.test(x.textContent || ""));
          return !!p;
        },
        { timeout: 2500, polling: 40 },
      )
      .then(() => true)
      .catch(() => false);
    const after = await page.evaluate(() => ({
      path: location.pathname,
      cover: !!document.querySelector("[data-pixel-progress]"),
      errorText:
        Array.from(document.querySelectorAll("p"))
          .map((x) => (x.textContent || "").trim())
          .find((t) => /邮箱或密码|Incorrect email/.test(t)) ?? "",
      btnDisabled: document.querySelector('form button[type="submit"]')?.disabled ?? null,
    }));
    check(
      "T4g 登录失败：进度组件先亮起，失败后收场并露出错误提示、按钮恢复可点",
      !!mid && mid.kind === "task" && gone && errShown && !after.cover && after.path === "/login" && /邮箱或密码|Incorrect email/.test(after.errorText) && after.btnDisabled === false,
      JSON.stringify({ calls, mid: mid && { kind: mid.kind, pct: mid.pct, status: mid.status }, after }),
    );
    check("T4h 无页面脚本异常", errs.length === 0, errs.slice(0, 2).join(" | "));
    await page.close();
    if (ctx) await ctx.close();
  }

  /* ============================ T5 退出登录进度组件 ============================ */
  {
    let logoutCalls = 0;
    const { page, errs } = await newPage({
      intercept: (req) => {
        if (req.method() === "POST" && pathnameOf(req.url()) === "/api/logout") {
          logoutCalls++;
          setTimeout(() => req.continue().catch(() => {}), 950);
          return;
        }
        return req.continue();
      },
    });
    await page.goto(BASE + "/profile", { waitUntil: "networkidle2", timeout: 45000 });
    await waitOverlayGone(page, 4000);
    await page.evaluate(SAMPLE_FN);
    await sleep(120);
    const hasBtn = await page.evaluate(() => {
      const b = Array.from(document.querySelectorAll("button")).find((x) => /退出登录/.test(x.textContent || ""));
      if (!b) return false;
      b.setAttribute("data-verify-logout", "1");
      return true;
    });
    // 先摘掉额外注入的 cookie 头，让退出后的 "/" 按真实浏览器（cookie 已清）跳去登录页
    await page.setExtraHTTPHeaders({});
    await page.click('[data-verify-logout="1"]');
    await sleep(130);
    const mid = await page.evaluate(() => window.__ppSample());
    await page.evaluate(() => window.__ppStartSampler(40));
    await sleep(300);
    await page.screenshot({ path: path.join(OUT, "logout-mid-1440.png") });
    const samples = await page.evaluate(() => window.__ppStopSampler());
    const landed = await page
      .waitForFunction(() => location.pathname === "/login" || location.pathname === "/", { timeout: 12000, polling: 80 })
      .then(() => true)
      .catch(() => false);
    const landedPath = await page.evaluate(() => location.pathname).catch(() => "");
    const gone = await waitOverlayGone(page, 3000);
    const after = await page.evaluate(() => ({
      path: location.pathname,
      cover: !!document.querySelector("[data-pixel-progress]"),
      hasLoginForm: !!document.querySelector("#login-email"),
      watch: window.__ppWatch,
    }));
    const allSync = samples.every((s) => syncErrors(s).length === 0) && (!mid || syncErrors(mid).length === 0);
    let mono = true;
    for (let i = 1; i < samples.length; i++) if (samples[i].pct + 1 < samples[i - 1].pct) mono = false;
    check(
      "T5a 点退出登录亮起进度组件（task / 正在退出登录 / 拦截点击 / 进度上升）",
      hasBtn && !!mid && mid.phase === "on" && mid.kind === "task" && /正在退出登录/.test(mid.status) && mid.blocking === "1" && samples.length >= 2 && mono && samples[samples.length - 1].pct >= samples[0].pct,
      JSON.stringify({ hasBtn, mid: mid && { kind: mid.kind, status: mid.status, pct: mid.pct }, pcts: samples.map((s) => s.pct) }),
    );
    check("T5b 退出进度四读数同步、无骨架无胶囊", allSync && !mid?.hasSkel && !mid?.hasPill, "");
    check(
      "T5c 退出请求返回后进度到 100% 并淡出、回到登录页且不重播进场",
      logoutCalls === 1 && landed && gone && after.path === "/login" && after.hasLoginForm && !after.cover && after.watch.skel === 0 && after.watch.pill === 0,
      JSON.stringify({ logoutCalls, landedPath, gone, after: { path: after.path, hasLoginForm: after.hasLoginForm, cover: after.cover, watch: after.watch } }),
    );
    check("T5d 无页面脚本异常", errs.length === 0, errs.slice(0, 2).join(" | "));
    await page.close();
  }

  /* ============================ T6 冷启动唤醒：/__boot 真实阶段同步 ============================ */
  {
    let bootCalls = 0;
    let lookupCalls = 0;
    let failedOnce = false;
    const { page, errs } = await newPage({
      intercept: (req) => {
        const p = pathnameOf(req.url());
        if (p === "/__boot") {
          bootCalls++;
          if (bootCalls >= 4) return req.respond(json(200, { phase: "ready", ready: true, elapsedSec: 2.1 }));
          return req.respond(json(200, { phase: "starting", ready: false, elapsedSec: 1 }));
        }
        if (p === "/api/lookup" && req.method() === "POST") {
          lookupCalls++;
          if (!failedOnce) {
            failedOnce = true;
            return req.respond(json(503, { code: 503, message: "服务正在唤醒，请稍候再试", data: null }, { "x-boot-state": "waking" }));
          }
          return req.continue();
        }
        return req.continue();
      },
    });
    await page.goto(BASE + "/", { waitUntil: "networkidle2", timeout: 45000 });
    await waitOverlayGone(page, 4000);
    await page.waitForSelector(".pet-figure", { timeout: 12000 });
    await page.evaluate(SAMPLE_FN);
    await page.click(".pet-figure");
    await page.waitForSelector(".pet-panel", { timeout: 8000 });
    await page.type(".pet-input", "abandon");
    await page.keyboard.press("Enter");
    const shown = await page
      .waitForFunction(() => !!document.querySelector('[data-progress-kind="wake"][data-pixel-progress="on"]'), { timeout: 4000, polling: 30 })
      .then(() => true)
      .catch(() => false);
    // 进度按服务端阶段估算 94% 爬升（有速率上限），等它爬到 >=90 再取样
    await page
      .waitForFunction(
        () => {
          const r = document.querySelector('[data-progress-kind="wake"][data-pixel-progress="on"]');
          return !!r && Number(r.getAttribute("data-pct")) >= 90;
        },
        { timeout: 3000, polling: 30 },
      )
      .catch(() => {});
    const mid = await page.evaluate(() => window.__ppSample());
    await page.screenshot({ path: path.join(OUT, "wake-lookup-1440.png") });
    const word = await page.waitForSelector(".pet-word", { timeout: 12000 }).then(() => true).catch(() => false);
    const gone = await waitOverlayGone(page, 4000);
    const after = await page.evaluate(() => ({
      cover: !!document.querySelector("[data-pixel-progress]"),
      waking: document.documentElement.getAttribute("data-waking"),
      word: document.querySelector(".pet-word")?.innerText?.replace(/\s+/g, " ").slice(0, 100) ?? null,
      watch: window.__ppWatch,
    }));
    check("T6a 查词遇 503 x-boot-state 亮起 wake 进度组件", shown && !!mid && mid.kind === "wake" && mid.phase === "on" && mid.blocking === "1", JSON.stringify(mid && { kind: mid.kind, pct: mid.pct, status: mid.status }));
    check(
      "T6b 进度按 /__boot 真实阶段同步（starting ≈ 94%）且四读数一致",
      !!mid && mid.pct >= 90 && mid.pct <= 96 && /马上翻到第一页/.test(mid.status) && syncErrors(mid).length === 0,
      JSON.stringify(mid && { pct: mid.pct, fill: mid.fillRatio, edge: mid.edgeRatio, veil: mid.veilRatio, label: mid.label, status: mid.status, errs: syncErrors(mid) }),
    );
    check("T6c 就绪后自动重发查词、词卡出现且进度组件收场", word && lookupCalls === 2 && gone && !after.cover && after.waking === null && /abandon/i.test(after.word || "") && after.watch.skel === 0, JSON.stringify({ word, lookupCalls, bootCalls, gone, after: { waking: after.waking, word: after.word, watch: after.watch } }));
    check("T6d 无页面脚本异常", errs.length === 0, errs.slice(0, 2).join(" | "));
    await page.close();
  }

  /* ============================ T8 窄屏 390px ============================ */
  {
    const { page, errs } = await newPage({
      viewport: { width: 390, height: 844, deviceScaleFactor: 2 },
    });
    await page.goto(BASE + "/", { waitUntil: "networkidle2", timeout: 45000 });
    await waitOverlayGone(page, 4000);
    await page.evaluate(SAMPLE_FN);
    await sleep(120);
    // 390px 下顶部导航折叠进菜单：注入一次站内链接点击（与 NavWatchdog 捕获的点击同构，
    // preventDefault 只阻止默认跳转，进度会话照常由 NavWatchdog 建立）
    const clicked = await page.evaluate(() => {
      const a = document.createElement("a");
      a.href = "/mistakes";
      a.textContent = "错题本";
      a.style.cssText = "position:fixed;left:4px;top:4px;z-index:10000;font-size:10px";
      document.body.appendChild(a);
      a.addEventListener("click", (e) => e.preventDefault());
      a.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
      return true;
    });
    await sleep(280);
    const s = await page.evaluate(() => window.__ppSample());
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
    const barInside = await page.evaluate(() => {
      const b = document.querySelector('[role="progressbar"]');
      if (!b) return false;
      const r = b.getBoundingClientRect();
      return r.left >= 0 && r.right <= innerWidth + 0.5 && r.width > 100;
    });
    await page.screenshot({ path: path.join(OUT, "route-mobile-390.png") });
    check(
      "T8a 390px 窄屏：进度组件正常显示、四读数同步、进度条在视口内且无横向溢出",
      clicked && !!s && s.phase === "on" && s.kind === "route" && syncErrors(s).length === 0 && barInside && overflow,
      JSON.stringify({ s: s && { pct: s.pct, label: s.label, fill: s.fillRatio, edge: s.edgeRatio, bar: s.hasBar }, overflow, barInside, errs: s ? syncErrors(s) : [] }),
    );
    check("T8b 无页面脚本异常", errs.length === 0, errs.slice(0, 2).join(" | "));
    await page.close();
  }
} finally {
  await browser.close();
  await prisma.$disconnect();
}

const passed = results.filter((r) => r.pass).length;
console.log(`\n===== 汇总：${passed}/${results.length} 通过 =====`);
process.exit(passed === results.length ? 0 : 1);
