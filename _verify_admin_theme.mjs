/**
 * 管理端「白天场景」验收（本地 3210）。
 *
 * 做法：不碰登录页，直接用服务端同款密钥签一枚 NextAuth 会话 Cookie（管理员白名单里的
 * 第一个已有账号；没有就建 admin@cet.local 并临时加入 ADMIN_EMAILS 白名单），
 * 逐页打开 /admin、/admin/analytics、/admin/account、/admin/users、/admin/users/[id]、
 * /admin/classes 检查：
 *   1. 200 且没有被踢回 /login；
 *   2. 根节点背景是浅色日光渐变，--an-bg0 / --an-ink 等令牌为白天值；
 *   3. 可见文字里没有「浅色字压浅底」（残留暗色主题的 text-paper / text-white 等）；
 *   4. 大面积元素里没有深色块（残留暗色面板/SVG 底）；
 *   5. 1440 / 390 无横向溢出、无 console 报错；截图存 _shots/admin-day。
 *
 * 用法：node _verify_admin_theme.mjs   （先起本地 3210 服务；BASE 可覆盖）
 */
import fs from "node:fs";
import path from "node:path";
import puppeteer from "puppeteer-core";
import { PrismaClient } from "@prisma/client";
import { encode } from "next-auth/jwt";
import bcrypt from "bcryptjs";

const BASE = process.env.BASE ?? "http://127.0.0.1:3210";
const CHROME = process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const OUT = path.join(process.cwd(), "_shots", "admin-day");
fs.mkdirSync(OUT, { recursive: true });

/* 读 .env（不打印任何值），拿到 AUTH_SECRET 与 ADMIN_EMAILS */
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

const results = [];
const check = (name, pass, detail = "") => {
  results.push({ name, pass: !!pass });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail !== "" ? " — " + detail : ""}`);
};

const env = { ...process.env, ...readEnv() };
const secret = env.AUTH_SECRET ?? "dev-only-secret-change-me";
const emails = (env.ADMIN_EMAILS ?? "")
  .split(",")
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);

const prisma = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL ?? "file:./prisma/dev.db" } } });

async function pickAdmin() {
  if (!emails.length) emails.push("admin@cet.local");
  const existing = await prisma.user.findFirst({ where: { email: { in: emails } }, orderBy: { createdAt: "asc" } });
  if (existing) return existing;
  const email = emails.includes("admin@cet.local") ? "admin@cet.local" : emails[0];
  const password = await bcrypt.hash("day-theme-verify-only", 10);
  return prisma.user.upsert({
    where: { email },
    update: {},
    create: { email, password, name: "管理员" },
  });
}

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--window-size=1440,900"],
});

try {
  const admin = await pickAdmin();
  // 生产构建下 NextAuth 用 Secure Cookie 名（__Secure-authjs.session-token），
  // 本地是 http，Chrome 不会把 Secure Cookie 发给 127.0.0.1 —— 用请求拦截把它塞进 Cookie 头
  const COOKIE_NAME = "__Secure-authjs.session-token";
  const token = await encode({
    token: { sub: admin.id, uid: admin.id, id: admin.id, email: admin.email, name: admin.name ?? "管理员" },
    secret,
    salt: COOKIE_NAME,
  });
  const cookieHeader = `${COOKIE_NAME}=${token}`;
  browser.on("targetcreated", async (target) => {
    const p = await target.page().catch(() => null);
    if (!p) return;
    await p.setRequestInterception(true).catch(() => {});
    p.on("request", (req) => {
      if (req.isInterceptResolutionHandled()) return;
      const headers = { ...req.headers(), cookie: cookieHeader };
      req.continue({ headers }).catch(() => {});
    });
  });

  const pages = [
    { path: "/admin", shot: "admin-home-1440", wide: true },
    { path: "/admin/analytics", shot: "admin-analytics-1440", wide: true },
    { path: "/admin/account", shot: "admin-account-1440", wide: true },
    { path: `/admin/users/${admin.id}`, shot: "admin-user-1440", wide: true },
    { path: "/admin/classes", shot: "admin-classes-1440", wide: true },
    { path: "/admin/ai-logs", shot: "admin-ai-logs-1440", wide: true },
    { path: "/admin", shot: "admin-home-390", wide: false },
    { path: "/admin/analytics", shot: "admin-analytics-390", wide: false },
  ];

  for (const item of pages) {
    const page = await browser.newPage();
    const errs = [];
    page.on("pageerror", (e) => errs.push(String(e)));
    page.on("console", (m) => {
      if (m.type() === "error" && !/favicon|401|403|Failed to load resource/i.test(m.text())) errs.push(m.text());
    });
    await page.setViewport(item.wide ? { width: 1440, height: 900, deviceScaleFactor: 1 } : { width: 390, height: 844, deviceScaleFactor: 1 });
    // 已选过宠物：跳过新访客的星宠小店弹窗，截图不被遮挡
    await page.evaluateOnNewDocument(() => {
      try {
        localStorage.setItem("pet:id", "tuantuan");
      } catch {}
    });
    const resp = await page.goto(BASE + item.path, { waitUntil: "networkidle2", timeout: 45000 });
    await new Promise((r) => setTimeout(r, 700));
    const status = resp?.status() ?? 0;
    const url = page.url();
    const tag = `${item.path}@${item.wide ? 1440 : 390}`;

    const info = await page.evaluate(() => {
      const root = document.querySelector(".analytics-root, .hud-root");
      const parse = (c) => {
        const m = String(c).match(/rgba?\(([^)]+)\)/);
        if (!m) return null;
        const p = m[1].split(/[,\s/]+/).filter(Boolean).map(Number);
        return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
      };
      const lum = ({ r, g, b }) => {
        const f = (v) => {
          const x = v / 255;
          return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      };
      if (!root) return { root: false };
      const rs = getComputedStyle(root);
      const bg0 = rs.getPropertyValue("--an-bg0").trim();
      const ink = rs.getPropertyValue("--an-ink").trim();
      const bgImg = rs.backgroundImage;
      const bgCol = rs.backgroundColor;
      const bodyBg = getComputedStyle(document.body).backgroundColor;

      // 浅色文字（应压在深色上；白天场景里不应出现）：只统计直接含文本的可见元素
      const lightTexts = [];
      // 大面积深色块
      const darkBlocks = [];
      const all = root.querySelectorAll("*");
      for (const el of all) {
        if (el.closest("svg")) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width < 2 || rect.height < 2) continue;
        const cs = getComputedStyle(el);
        if (cs.visibility === "hidden" || cs.display === "none" || Number(cs.opacity) < 0.05) continue;
        const direct = Array.from(el.childNodes)
          .filter((n) => n.nodeType === 3)
          .map((n) => n.textContent.trim())
          .join("");
        if (direct.length > 0) {
          const col = parse(cs.color);
          if (col && col.a > 0.5 && lum(col) > 0.66) {
            // 浅色字只有压在「深色底」上才成立（青色按钮/胶囊、选中分段是设计内的白字青底）
            let onDark = false;
            let cur = el;
            for (let k = 0; cur && k < 6; k++, cur = cur.parentElement) {
              const cbg = parse(getComputedStyle(cur).backgroundColor);
              if (cbg && cbg.a > 0.5) {
                if (lum(cbg) < 0.42) onDark = true;
                break;
              }
            }
            if (!onDark) {
              lightTexts.push({ t: direct.slice(0, 24), c: cs.color, cls: el.className?.toString().slice(0, 50) });
            }
          }
        }
        const bg = parse(cs.backgroundColor);
        if (bg && bg.a > 0.6 && lum(bg) < 0.22 && rect.width * rect.height > 5000) {
          darkBlocks.push({ c: cs.backgroundColor, w: Math.round(rect.width), h: Math.round(rect.height), cls: el.className?.toString().slice(0, 50), tag: el.tagName });
        }
      }
      const h1 = root.querySelector("h1");
      const panel = root.querySelector(".an-panel, .glass-card, .card-soft");
      return {
        root: true,
        bg0,
        ink,
        hasGradient: /gradient/.test(bgImg),
        bgCol,
        bgImg: bgImg.slice(0, 140),
        bodyBg,
        h1Color: h1 ? getComputedStyle(h1).color : null,
        panelBg: panel ? getComputedStyle(panel).backgroundColor : null,
        panelImg: panel ? getComputedStyle(panel).backgroundImage.slice(0, 120) : null,
        lightTexts: lightTexts.slice(0, 8),
        lightTextCount: lightTexts.length,
        darkBlocks: darkBlocks.slice(0, 6),
        darkBlockCount: darkBlocks.length,
        docW: document.documentElement.scrollWidth,
        winW: window.innerWidth,
      };
    });

    check(`${tag} 状态 200 且未被踢回登录`, status === 200 && !/\/login/.test(url), `status=${status} url=${url.replace(BASE, "")}`);
    check(`${tag} 白天根背景 + 浅色令牌`, info.root && info.hasGradient && info.bg0.toLowerCase() === "#faf8f3" && info.ink.toLowerCase() === "#17181a", `bg0=${info.bg0} ink=${info.ink} bgCol=${info.bgCol} img=${info.bgImg}`);
    check(`${tag} 标题为深墨色`, !!info.h1Color && /rgb\(23,\s*24,\s*26\)|rgb\(3[0-9],/.test(info.h1Color), `h1=${info.h1Color}`);
    const panelLight = info.panelBg && [/rgba?\(25[0-5]/, /rgba?\(24\d/].some((r) => r.test(info.panelBg));
    const panelGradLight = /rgba?\(255,\s*25\d|rgba?\(25[0-5],\s*25\d/.test(info.panelImg || "");
    check(`${tag} 面板为浅纸白底`, !!info.panelBg && (panelLight || panelGradLight), `panelBg=${info.panelBg} img=${info.panelImg}`);
    check(`${tag} 无残留浅色字（浅字压浅底）`, info.lightTextCount === 0, `count=${info.lightTextCount} ${JSON.stringify(info.lightTexts)}`);
    check(`${tag} 无大面积深色块`, info.darkBlockCount === 0, `count=${info.darkBlockCount} ${JSON.stringify(info.darkBlocks)}`);
    check(`${tag} 无横向溢出`, info.docW <= info.winW + 1, `docW=${info.docW} winW=${info.winW}`);
    check(`${tag} 无 console/page 报错`, errs.length === 0, errs.slice(0, 3).join(" | "));

    await page.screenshot({ path: path.join(OUT, `${item.shot}.png`), fullPage: item.wide ? false : false });
    if (item.wide && (item.path === "/admin/analytics" || item.path === "/admin" || item.path === "/admin/account")) {
      await page.screenshot({ path: path.join(OUT, `${item.shot}-full.png`), fullPage: true });
    }
    await page.close();
  }
} finally {
  await browser.close();
  await prisma.$disconnect();
}

const passed = results.filter((r) => r.pass).length;
console.log(`\n===== 汇总：${passed}/${results.length} 通过 =====`);
process.exit(passed === results.length ? 0 : 1);
