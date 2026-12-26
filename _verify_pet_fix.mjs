/**
 * 宠物 AI 接口修复验收（本地生产产物）。
 * 覆盖：
 *   A. 未登录访问 /login：星宠小店关闭后宠物本体可见、图片加载成功
 *   B. 点宠物打开对话面板
 *   C. 未登录问单词 abandon → 返回词卡（/api/lookup 未登录放行），不再回「请先登录」
 *   D. 云服务请求 host 是当前应用 cet-reading-82947，不是旧应用 cet-reading-02555
 *   E. 产物 chunk 中不含旧应用标识
 *
 * 用法：node _verify_pet_fix.mjs   （本地服务默认 3210，BASE 可覆盖）
 */
import puppeteer from "puppeteer-core";
import path from "node:path";
import fs from "node:fs";

const BASE = process.env.BASE ?? "http://127.0.0.1:3210";
const CHROME = process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const OUT = path.join(process.cwd(), "_shots", "pet-check");
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const results = [];
const check = (name, pass, detail = "") => {
  results.push({ name, pass: !!pass });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail !== "" ? " — " + detail : ""}`);
};

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-background-timer-throttling"],
  defaultViewport: { width: 1280, height: 860 },
});

try {
  const page = await browser.newPage();
  const cloudHosts = new Set();
  const netFails = [];
  page.on("request", (r) => {
    const u = r.url();
    if (u.includes("/.cloud/")) cloudHosts.add(new URL(u).host);
  });
  page.on("pageerror", (e) => netFails.push("pageerror " + String(e).slice(0, 160)));

  // ---- A. 未登录进入登录页 ----
  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded", timeout: 60000 });
  // 全新上下文没选过宠物：自动弹星宠小店
  const shopShown = await page.waitForSelector(".pet-shop", { timeout: 15000 }).then(() => true).catch(() => false);
  check("A1 新访客自动弹星宠小店", shopShown);
  if (shopShown) {
    await page.click(".pet-shop-close");
    await sleep(900);
  }
  await page.waitForSelector(".pet-root", { timeout: 8000 }).catch(() => {});
  const petState = await page.evaluate(() => {
    const root = document.querySelector(".pet-root");
    const img = root?.querySelector("img.pet-figure-img");
    const r = root?.getBoundingClientRect();
    return {
      hasRoot: !!root,
      visible: !!r && r.width > 0 && r.height > 0 && r.right <= innerWidth && r.bottom <= innerHeight,
      rect: r ? { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) } : null,
      imgOk: !!img && img.complete && img.naturalWidth > 0,
      natural: img ? `${img.naturalWidth}x${img.naturalHeight}` : "",
      src: img?.getAttribute("src") ?? "",
    };
  });
  check("A2 关闭小店后宠物悬浮球可见", petState.hasRoot && petState.visible, JSON.stringify(petState));
  check("A3 宠物图片加载成功（非裂图）", petState.imgOk, petState.natural + " " + petState.src);

  // ---- B. 点开对话面板 ----
  await page.click(".pet-figure");
  await page.waitForSelector(".pet-panel", { timeout: 6000 }).catch(() => {});
  const panelOpen = await page.$(".pet-panel").then(Boolean);
  check("B1 点击宠物打开对话面板", panelOpen);
  const welcome = await page.$eval(".pet-panel", (el) => el.innerText.slice(0, 120)).catch(() => "");
  check("B2 开场白在位", /学习伙伴|问我/.test(welcome), welcome.replace(/\n/g, " "));

  // ---- C. 未登录查词走 /api/lookup ----
  const lookupApi = await page.evaluate(async () => {
    const res = await fetch("/api/lookup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ word: "abandon" }),
    });
    const json = await res.json().catch(() => null);
    return { status: res.status, code: json?.code, found: json?.data?.found, defs: json?.data?.entry?.definitions?.length ?? 0, msg: json?.message };
  });
  check("C1 未登录 POST /api/lookup 返回词条", lookupApi.status === 200 && lookupApi.code === 0 && lookupApi.found && lookupApi.defs > 0, JSON.stringify(lookupApi));

  await page.type(".pet-input", "abandon");
  await page.keyboard.press("Enter");
  await page.waitForSelector(".pet-word", { timeout: 10000 }).catch(() => {});
  const card = await page.evaluate(() => {
    const w = document.querySelector(".pet-word");
    const bubbles = [...document.querySelectorAll(".pet-bubble")].map((b) => b.innerText);
    return { hasCard: !!w, text: w ? w.innerText.slice(0, 120) : "", bubbles };
  });
  check("C2 宠物对话里问单词返回词卡", card.hasCard && /放弃|抛弃/.test(card.text), card.text.replace(/\n/g, " "));
  check("C3 未出现「请先登录」报错", !card.bubbles.some((t) => /请先登录/.test(t)), JSON.stringify(card.bubbles).slice(0, 160));

  await sleep(1200);
  await page.screenshot({ path: path.join(OUT, "fix-login-pet-1280.png") });

  // ---- D/E. 云配置指向当前应用 ----
  const badHost = [...cloudHosts].filter((h) => h.includes("02555"));
  check("D1 页面不再请求旧应用云域名（02555）", badHost.length === 0, [...cloudHosts].join(",") || "(未发起云请求)");
  check("D2 云请求走当前应用域名（82947）", cloudHosts.size === 0 || [...cloudHosts].every((h) => h.includes("82947")), [...cloudHosts].join(","));

  const walk = (dir) => {
    let out = [];
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) out = out.concat(walk(p));
      else if (/\.(js|json|html)$/.test(e.name)) out.push(p);
    }
    return out;
  };
  const prod = path.join(process.cwd(), "prod-artifacts");
  const files = [...walk(path.join(prod, "static")), ...walk(path.join(prod, "server"))];
  const stale = files.filter((f) => fs.readFileSync(f, "utf8").includes("cet-reading-02555"));
  check("E1 生产产物不含旧应用 cet-reading-02555", stale.length === 0, stale.slice(0, 3).join(","));
  const cur = files.filter((f) => fs.readFileSync(f, "utf8").includes("cet-reading-82947"));
  check("E2 生产产物已指向当前应用 cet-reading-82947", cur.length > 0, `${cur.length} 个文件`);
  check("E3 无页面脚本异常", netFails.filter((x) => !/Failed to fetch|NetworkError|401/.test(x)).length === 0, netFails.slice(0, 2).join(" | "));
} finally {
  await browser.close();
}

const passed = results.filter((r) => r.pass).length;
console.log(`\n== ${passed}/${results.length} PASS ==`);
process.exit(passed === results.length ? 0 : 1);
