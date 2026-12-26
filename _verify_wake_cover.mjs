/**
 * 冷启动引导页 0% 修复 + 唤醒遮罩（WakeCover）验收。
 *
 * A. 真起一个冷 server.cjs（端口 3293）：在引导页阶段用带 ?sharecode= 的
 *    `/__boot?sharecode=…` 轮询（引导页脚本的实际请求形态），断言始终是 JSON、
 *    绝不出现 404/HTML，并最终 ready=true（修复前这里 404 text/html → 轮询永远失败 → 卡 0%）。
 * B. 浏览器端（本地 3210）：
 *    B1 手动广播 cet:wake：/__boot 前 3 次 booting → 遮罩亮起（全屏、z-index 9998、不透明纸底、
 *       像素书桌文案），data-waking=1 期间 .cet-skel 被隐藏；就绪后遮罩淡出移除、骨架恢复可见。
 *    B2 点站内链接 + RSC 被挂起：骨架不裸露（若已挂载则 visibility:hidden），遮罩盖住等待，
 *       就绪后进入目标页并撤罩。
 *    B3 接口 503 + x-boot-state: waking：遮罩亮起、自动等就绪重发一次并成功出词卡。
 *    B4 正常导航（无冷启动）：全程不出现遮罩（不误伤正常访问）。
 *
 * 用法：node _verify_wake_cover.mjs   （先起本地 3210 服务；BASE 可覆盖）
 */
import puppeteer from "puppeteer-core";
import http from "node:http";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { spawn } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { encode } from "next-auth/jwt";
import bcrypt from "bcryptjs";

const BASE = process.env.BASE ?? "http://127.0.0.1:3210";
const CHROME = process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const OUT = path.join(process.cwd(), "_shots", "wake");
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* 本地 3210 服务用 ~/.cet-data/cet.db（与 server.cjs 的 runtimeDbUrl 一致）；
   首页对未登录访客 307 到 /login，浏览器用例需要一枚学生会话 Cookie */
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
async function mintStudentCookie() {
  let u = await prisma.user.findFirst({ where: { email: { notIn: ADMIN_EMAILS } }, orderBy: { createdAt: "desc" } });
  if (!u) {
    const pw = await bcrypt.hash("wake-verify-only", 10);
    u = await prisma.user.create({ data: { email: "wake-verify@cet.local", password: pw, name: "验收同学" } });
  }
  const token = await encode({ token: { sub: u.id, uid: u.id, id: u.id, email: u.email, name: u.name ?? "同学" }, secret: SECRET, salt: COOKIE_NAME });
  return `${COOKIE_NAME}=${token}`;
}
const STUDENT_COOKIE = await mintStudentCookie();

const results = [];
const check = (name, pass, detail = "") => {
  results.push({ name, pass: !!pass });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail !== "" ? " — " + detail : ""}`);
};

/* ============================ A. 冷启动 /__boot 带查询串 ============================ */

function rawGet(port, urlPath, headers = {}) {
  return new Promise((resolve) => {
    const req = http.request(
      { host: "127.0.0.1", port, path: urlPath, method: "GET", headers, timeout: 15000 },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          resolve({
            status: res.statusCode,
            ct: String(res.headers["content-type"] || ""),
            body: Buffer.concat(chunks).toString("utf8"),
          });
        });
      },
    );
    req.on("error", (e) => resolve({ error: e.message }));
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.end();
  });
}

async function testColdBootQuery() {
  const PORT = 3293;
  const child = spawn(process.execPath, ["server.cjs"], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(PORT) },
    stdio: "ignore",
  });
  try {
    let firstOkAt = 0;
    for (let i = 0; i < 150; i++) {
      const r = await rawGet(PORT, "/", { accept: "text/html" });
      if (r && !r.error) {
        firstOkAt = i;
        break;
      }
      await sleep(30);
    }
    const probes = [];
    let docHolding = null;
    const max = 260;
    for (let i = 0; i < max; i++) {
      const r = await rawGet(PORT, "/__boot?sharecode=XRRLK7HGZP", { accept: "application/json" });
      let json = null;
      try {
        json = JSON.parse(r.body);
      } catch {
        /* 非 JSON 记下来 */
      }
      probes.push({
        status: r.status ?? 0,
        ct: r.ct ?? String(r.error ?? ""),
        isJson: !!json,
        phase: json?.phase ?? null,
        ready: json?.ready === true,
      });
      if (i === 0) {
        const d = await rawGet(PORT, "/?sharecode=XRRLK7HGZP", { accept: "text/html" });
        docHolding = { status: d.status, ct: d.ct, hasBootVeil: /class="boot"|id="boot-veil"|正在把台灯拧亮/.test(d.body || ""), hasBootPoll: /\/__boot/.test(d.body || "") };
      }
      if (json?.ready === true) break;
      await sleep(40);
    }
    const bad = probes.filter((p) => p.status !== 200 || !p.isJson);
    const last = probes[probes.length - 1];
    check(
      "A1 冷启动阶段 /__boot?sharecode=… 始终 JSON 200（不落 404/HTML）",
      probes.length > 0 && bad.length === 0,
      `probes=${probes.length} bad=${bad.length} sample=${JSON.stringify(bad[0] ?? probes[0])}`,
    );
    check(
      "A2 带查询串轮询能看到非 ready 阶段并最终 ready=true",
      probes.some((p) => p.isJson && !p.ready) && !!last?.ready,
      `phases=${[...new Set(probes.map((p) => p.phase))].join(",")} last=${JSON.stringify(last)} firstOkAfter=${firstOkAt}`,
    );
    check(
      "A3 冷启动时文档导航仍拿到引导页 HTML（内含 /__boot 轮询脚本）",
      !!docHolding && docHolding.status === 200 && /text\/html/.test(docHolding.ct) && docHolding.hasBootVeil && docHolding.hasBootPoll,
      JSON.stringify(docHolding),
    );
  } finally {
    try {
      child.kill();
    } catch {
      /* ignore */
    }
  }
}

/* ============================ B. 浏览器端 ============================ */

const json = (status, obj, extra = {}) => ({
  status,
  contentType: "application/json",
  headers: { "content-type": "application/json", ...extra },
  body: JSON.stringify(obj),
});

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--window-size=1440,900"],
});

async function newPage(viewport, intercept) {
  const page = await browser.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(String(e)));
  await page.setViewport(viewport);
  await page.setExtraHTTPHeaders({ cookie: STUDENT_COOKIE });
  await page.evaluateOnNewDocument(() => {
    try {
      localStorage.setItem("pet:id", "tuantuan");
    } catch {}
  });
  if (intercept) {
    await page.setRequestInterception(true);
    page.on("request", (req) => {
      if (req.isInterceptResolutionHandled()) return;
      Promise.resolve(intercept(req, page)).catch(() => {});
    });
  }
  return { page, errs };
}

try {
  await testColdBootQuery();

  /* ---------- B1：遮罩本体（cet:wake）+ 就绪后淡出 ---------- */
  {
    let bootCalls = 0;
    const { page, errs } = await newPage({ width: 1440, height: 900, deviceScaleFactor: 1 }, (req) => {
      const u = req.url();
      if (u.includes("/__boot")) {
        bootCalls++;
        if (bootCalls >= 4) return req.respond(json(200, { phase: "ready", ready: true, elapsedSec: 1.3 }));
        return req.respond(json(200, { phase: "booting", ready: false, elapsedSec: 0.4 }));
      }
      return req.continue();
    });
    await page.goto(BASE + "/", { waitUntil: "networkidle2", timeout: 45000 });
    // 等进场动画（BootSplash，约 1.1s）自己收场，避免截图/判定被它叠在上层干扰
    await page.waitForFunction(() => !document.querySelector("[data-boot-splash]"), { timeout: 5000 }).catch(() => {});
    await sleep(150);

    // 触发前：无遮罩
    const before = await page.evaluate(() => ({
      cover: !!document.querySelector("[data-wake-cover]"),
      waking: document.documentElement.getAttribute("data-waking"),
    }));
    check("B1a 平时无遮罩、无 data-waking", !before.cover && !before.waking, JSON.stringify(before));

    // 在页面里塞两个假骨架：遮罩期间应被隐藏，撤罩后恢复
    await page.evaluate(() => {
      const d = document.createElement("div");
      d.id = "verify-skel";
      d.className = "cet-skel";
      d.style.cssText = "position:fixed;left:0;top:0;width:20px;height:20px;background:#ccc;z-index:1";
      d.innerHTML = '<div class="cet-skel__body" style="width:10px;height:10px;background:#aaa"></div>';
      document.body.appendChild(d);
      window.dispatchEvent(new Event("cet:wake"));
    });
    await sleep(260);

    const shown = await page.evaluate(() => {
      const el = document.querySelector('[data-wake-cover="on"]');
      if (!el) return { ok: false };
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
      const skel = document.querySelector("#verify-skel");
      const body = document.querySelector("#verify-skel .cet-skel__body");
      return {
        ok: true,
        pos: cs.position,
        z: cs.zIndex,
        rect: { x: r.left, y: r.top, w: r.width, h: r.height },
        vw: innerWidth,
        vh: innerHeight,
        bg: cs.backgroundColor,
        opaque: cs.opacity === "1",
        onTop: !!top && (top === el || el.contains(top)),
        waking: document.documentElement.getAttribute("data-waking"),
        text: el.innerText.replace(/\s+/g, " ").slice(0, 80),
        skelVis: skel ? getComputedStyle(skel).visibility : "missing",
        skelBodyVis: body ? getComputedStyle(body).visibility : "missing",
      };
    });
    await page.screenshot({ path: path.join(OUT, "wake-cover-1440.png") });
    check(
      "B1b 广播唤醒后全屏像素书桌遮罩亮起（fixed 全屏 / z=9998 / 纸底 / 压在最上层）",
      shown.ok &&
        shown.pos === "fixed" &&
        shown.z === "9998" &&
        Math.abs(shown.rect.w - shown.vw) <= 1 &&
        Math.abs(shown.rect.h - shown.vh) <= 1 &&
        shown.onTop &&
        /rgb\(250,\s*248,\s*243\)/.test(shown.bg),
      JSON.stringify({ pos: shown.pos, z: shown.z, rect: shown.rect, vw: shown.vw, vh: shown.vh, bg: shown.bg, onTop: shown.onTop }),
    );
    check("B1c 遮罩只留品牌名 + 状态（不再有底部那行说明文字）", /阅栈 AI/.test(shown.text) && /正在把台灯拧亮/.test(shown.text) && !/服务正在唤醒|马上为你打开/.test(shown.text), shown.text);
    check("B1d data-waking=1 时 .cet-skel 与 .cet-skel__body 被隐藏", shown.waking === "1" && shown.skelVis === "hidden" && shown.skelBodyVis === "hidden", JSON.stringify({ waking: shown.waking, skel: shown.skelVis, body: shown.skelBodyVis }));

    // 等就绪 → 淡出并移除
    const goneT0 = Date.now();
    const gone = await page.waitForFunction(
      () => !document.querySelector("[data-wake-cover]") && !document.documentElement.hasAttribute("data-waking"),
      { timeout: 8000, polling: 60 },
    ).then(() => true).catch(() => false);
    const after = await page.evaluate(() => ({
      cover: !!document.querySelector("[data-wake-cover]"),
      waking: document.documentElement.getAttribute("data-waking"),
      skelVis: getComputedStyle(document.querySelector("#verify-skel")).visibility,
      bootCalls: window.__n ?? 0,
      dialogs: document.querySelectorAll('[role="status"][data-wake-cover]').length,
    }));
    check("B1e 就绪后遮罩自动淡出并移除、data-waking 清除", gone && !after.cover && after.waking === null, `waited=${Date.now() - goneT0}ms after=${JSON.stringify(after)}`);
    check("B1f 撤罩后骨架恢复正常（visibility: visible）", after.skelVis === "visible", after.skelVis);
    check("B1g 遮罩轮询了多次 /__boot 才收场", bootCalls >= 4, `bootCalls=${bootCalls}`);
    check("B1h 无页面脚本异常", errs.length === 0, errs.slice(0, 2).join(" | "));
    await page.close();
  }

  /* ---------- B2：点站内链接时容器冷（RSC 被挂起）→ 遮罩盖住骨架 ---------- */
  {
    let bootCalls = 0;
    let rscSeen = 0;
    const { page, errs } = await newPage({ width: 1440, height: 900, deviceScaleFactor: 1 }, (req) => {
      const u = req.url();
      if (u.includes("/__boot")) {
        bootCalls++;
        if (bootCalls >= 7) return req.respond(json(200, { phase: "ready", ready: true, elapsedSec: 2.6 }));
        return req.respond(json(200, { phase: "booting", ready: false, elapsedSec: 0.6 }));
      }
      const h = req.headers();
      const isRsc = h["rsc"] === "1" || u.includes("_rsc=");
      if (isRsc) {
        rscSeen++;
        setTimeout(() => req.continue().catch(() => {}), 2500);
        return;
      }
      return req.continue();
    });
    await page.goto(BASE + "/", { waitUntil: "domcontentloaded", timeout: 45000 });
    await page.waitForFunction(() => !!document.querySelector('a[href^="/vocab"]'), { timeout: 15000 });
    await sleep(300);

    await page.evaluate(() => {
      const a = Array.from(document.querySelectorAll("a[href]")).find((x) => {
        try {
          const u = new URL(x.href, location.href);
          return u.pathname === "/vocab";
        } catch {
          return false;
        }
      });
      a?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    });

    // 点击后 ~1.4s：NavWatchdog 探到 booting → 遮罩应亮起，此时 RSC 仍被挂起、骨架已挂载
    const wakeShown = await page.waitForFunction(() => !!document.querySelector('[data-wake-cover="on"]'), { timeout: 3000, polling: 40 }).then(() => true).catch(() => false);
    await sleep(120);
    const mid = await page.evaluate(() => {
      const cover = document.querySelector('[data-wake-cover="on"]');
      const skels = Array.from(document.querySelectorAll(".cet-skel"));
      return {
        cover: !!cover,
        waking: document.documentElement.getAttribute("data-waking"),
        path: location.pathname + location.search,
        skelCount: skels.length,
        skelVis: skels.map((s) => getComputedStyle(s).visibility),
        bodyVis: Array.from(document.querySelectorAll(".cet-skel__body")).map((s) => getComputedStyle(s).visibility),
        navWatch: document.querySelector(".nav-watch")?.innerText?.replace(/\s+/g, " ") ?? null,
      };
    });
    await page.screenshot({ path: path.join(OUT, "wake-cover-rsc-1440.png") });
    check("B2a 点链接后探到未就绪 → 遮罩亮起（data-waking=1）", wakeShown && mid.cover && mid.waking === "1", JSON.stringify(mid));
    check(
      "B2b 遮罩期间若路由骨架已挂载，一律不可见（visibility:hidden）",
      mid.skelCount === 0 || mid.skelVis.every((v) => v === "hidden"),
      `skelCount=${mid.skelCount} vis=${JSON.stringify(mid.skelVis)}`,
    );
    check("B2c 遮罩期间页面 body 骨架也隐藏", mid.bodyVis.every((v) => v === "hidden"), JSON.stringify(mid.bodyVis));
    check("B2d 点击确实走了被挂起的 RSC 请求", rscSeen > 0, `rscSeen=${rscSeen} bootCalls=${bootCalls}`);

    // 等覆盖撤下、路由完成并真正落到 /vocab 内容（不是停在骨架）
    const done = await page.waitForFunction(
      () => location.pathname === "/vocab" && !document.querySelector("[data-wake-cover]") && !document.documentElement.hasAttribute("data-waking"),
      { timeout: 10000, polling: 80 },
    ).then(() => true).catch(() => false);
    const contentOk = await page.waitForFunction(
      () => !document.querySelector(".cet-skel") && !!document.querySelector("h1") && /生词本|背单词|单词/.test(document.body.innerText),
      { timeout: 12000, polling: 100 },
    ).then(() => true).catch(() => false);
    const end = await page.evaluate(() => ({
      path: location.pathname + location.search,
      cover: !!document.querySelector("[data-wake-cover]"),
      waking: document.documentElement.getAttribute("data-waking"),
      skel: !!document.querySelector(".cet-skel"),
      h1: document.querySelector("h1")?.innerText?.slice(0, 30) ?? null,
      hasVocabText: /生词本|背单词|单词/.test(document.body.innerText.slice(0, 2000)),
      bodyHead: document.body.innerText.replace(/\s+/g, " ").slice(0, 160),
    }));
    check("B2e 就绪后进入 /vocab 页面、遮罩移除、无残留 data-waking", done && contentOk && end.path.startsWith("/vocab") && !end.cover && end.waking === null && end.hasVocabText, JSON.stringify(end));
    await page.screenshot({ path: path.join(OUT, "wake-cover-rsc-after-1440.png") });
    check("B2f 无页面脚本异常", errs.length === 0, errs.slice(0, 2).join(" | "));
    await page.close();
  }

  /* ---------- B3：接口 503 + x-boot-state → 遮罩亮 + 等就绪重发成功 ---------- */
  {
    let bootCalls = 0;
    let lookupCalls = 0;
    let failedOnce = false;
    const { page, errs } = await newPage({ width: 1280, height: 800, deviceScaleFactor: 1 }, (req) => {
      const u = req.url();
      if (u.includes("/__boot")) {
        bootCalls++;
        if (bootCalls >= 4) return req.respond(json(200, { phase: "ready", ready: true, elapsedSec: 1.2 }));
        return req.respond(json(200, { phase: "booting", ready: false, elapsedSec: 0.3 }));
      }
      if (u.includes("/api/lookup") && req.method() === "POST") {
        lookupCalls++;
        if (!failedOnce) {
          failedOnce = true;
          return req.respond(json(503, { code: 503, message: "服务正在唤醒，请稍候再试", data: null }, { "x-boot-state": "waking" }));
        }
        return req.continue();
      }
      return req.continue();
    });
    await page.goto(BASE + "/", { waitUntil: "networkidle2", timeout: 45000 });
    await page.waitForSelector(".pet-figure", { timeout: 10000 });
    await page.click(".pet-figure");
    await page.waitForSelector(".pet-panel", { timeout: 8000 });
    await page.type(".pet-input", "abandon");
    await page.keyboard.press("Enter");

    const coverShown = await page.waitForSelector('[data-wake-cover="on"]', { timeout: 4000 }).then(() => true).catch(() => false);
    await page.screenshot({ path: path.join(OUT, "wake-cover-lookup-1280.png") });
    const word = await page.waitForSelector(".pet-word", { timeout: 12000 }).then(() => true).catch(() => false);
    const out = await page.evaluate(() => ({
      cover: !!document.querySelector("[data-wake-cover]"),
      waking: document.documentElement.getAttribute("data-waking"),
      wordText: document.querySelector(".pet-word")?.innerText?.replace(/\s+/g, " ").slice(0, 100) ?? null,
    }));
    // 统一进度组件收场带 170ms 补满 + 70ms 停留 + 180ms 淡出，等它真正卸掉再断言
    const rest = await page
      .waitForFunction(
        () => !document.querySelector("[data-wake-cover]") && !document.documentElement.hasAttribute("data-waking"),
        { timeout: 4000, polling: 40 },
      )
      .then(() => ({ cover: false, waking: null }))
      .catch(async () => ({
        cover: !!document.querySelector("[data-wake-cover]"),
        waking: document.documentElement.getAttribute("data-waking"),
      }));
    check("B3a 查词遇到 503 x-boot-state 时遮罩亮起", coverShown, `lookupCalls=${lookupCalls} bootCalls=${bootCalls}`);
    check("B3b 等就绪后自动重发 /api/lookup 且词卡正常出现", word && lookupCalls === 2 && /abandon/i.test(out.wordText || ""), JSON.stringify({ lookupCalls, wordText: out.wordText }));
    check("B3c 重发成功后遮罩撤下", !rest.cover && rest.waking === null, JSON.stringify(rest));
    check("B3d 无页面脚本异常", errs.length === 0, errs.slice(0, 2).join(" | "));
    await page.close();
  }

  /* ---------- B4：正常导航不出现遮罩（不误伤） ---------- */
  {
    const { page, errs } = await newPage({ width: 1440, height: 900, deviceScaleFactor: 1 }, null);
    await page.goto(BASE + "/", { waitUntil: "networkidle2", timeout: 45000 });
    // 统一进度组件在首屏进场结束前也会短暂带 data-waking="1" 兜底骨架；
    // 等进场进度收完再开始盯，避免把「进场」误算成「唤醒」。
    await page
      .waitForFunction(
        () => !document.querySelector("[data-pixel-progress]") && !document.documentElement.hasAttribute("data-waking"),
        { timeout: 5000, polling: 40 },
      )
      .catch(() => {});
    await page.evaluate(() => {
      window.__wakeSeen = 0;
      const mo = new MutationObserver(() => {
        // 统一进度组件在切板块时也会亮起（route 进度，用户要求），这里只盯「唤醒」：
        // 只有 wake 类型的进度会话才算误弹唤醒遮罩。
        if (document.querySelector('[data-progress-kind="wake"]')) window.__wakeSeen++;
      });
      mo.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-wake-cover", "data-waking", "data-progress-kind"] });
      window.__wakeMO = mo;
    });
    await page.evaluate(() => {
      const a = Array.from(document.querySelectorAll("a[href]")).find((x) => {
        try {
          return new URL(x.href, location.href).pathname === "/papers";
        } catch {
          return false;
        }
      });
      a?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    });
    const nav = await page.waitForFunction(() => location.pathname === "/papers", { timeout: 10000, polling: 60 }).then(() => true).catch(() => false);
    await sleep(1600);
    const info = await page.evaluate(() => ({ seen: window.__wakeSeen, cover: !!document.querySelector("[data-wake-cover]"), waking: document.documentElement.getAttribute("data-waking"), path: location.pathname }));
    check("B4 正常导航全程不弹唤醒遮罩（不误伤正常访问）", nav && info.seen === 0 && !info.cover && info.waking === null && info.path === "/papers", JSON.stringify(info));
    check("B4b 无页面脚本异常", errs.length === 0, errs.slice(0, 2).join(" | "));
    await page.close();
  }
} finally {
  await browser.close();
  await prisma.$disconnect();
}

const passed = results.filter((r) => r.pass).length;
console.log(`\n===== 汇总：${passed}/${results.length} 通过 =====`);
process.exit(passed === results.length ? 0 : 1);
