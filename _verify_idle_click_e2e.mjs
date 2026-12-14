/**
 * 端到端复现用户场景：久置后点站内跳转。
 *
 * 用户原话：「当太久停留在一个页面不操作，点击跳转在另一个页面时，就会出现这种情况」
 * 截图是 /vocab + 「正在铺开真题卷 · 8%」的启动页。
 *
 * 前面两个脚本各证一半：
 *   _repro_idle_nav.mjs   证明「HTML 喂给 RSC 会退化」（但拦请求伪造，不碰真实服务）
 *   _verify_coldstart_rsc 证明「未就绪时 RSC 不再拿到 HTML」（但是 fetch 级，不是浏览器级）
 * 这个脚本把两半接上：真浏览器 + 真服务 + 真冷启动，看点击后页面到底会不会被替换。
 *
 * 判定不靠肉眼看截图，靠一个「文档级标记」：
 *   点之前先把 body 打上 data-marker=alive；
 *   如果发生整页导航，DOM 会重建，标记必然丢失 —— 这就是退化的判据。
 */
import puppeteer from "puppeteer-core";
import { spawn } from "node:child_process";
import fs from "node:fs";

const PORT = 4030;
const BASE = `http://127.0.0.1:${PORT}`;
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 清指纹制造未就绪窗口（与上一个脚本同法）
fs.writeFileSync("prod-artifacts/BUILD_STAMP", "");
try {
  fs.rmSync("prod-artifacts/BUILD_ID", { force: true });
} catch {}

const child = spawn(process.execPath, ["server.cjs"], {
  env: { ...process.env, PORT: String(PORT) },
  stdio: ["ignore", "pipe", "pipe"],
});
let log = "";
child.stdout.on("data", (d) => (log += d));
child.stderr.on("data", (d) => (log += d));

// 1) 先用正常路径登录并停在一个页面上 —— 模拟「停留很久」
let boot = null;
for (let i = 0; i < 400; i++) {
  try {
    const r = await fetch(BASE + "/__boot", { signal: AbortSignal.timeout(300) });
    boot = await r.json();
    if (boot.ready) break;
  } catch {}
  await sleep(50);
}
console.log(`服务就绪（${boot?.elapsedSec}s），开始登录：`);

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1366, height: 860 });
await page.goto(BASE + "/login", { waitUntil: "networkidle2", timeout: 40000 });
await sleep(500);
await page.type('input[name="email"]', "demo@cet.local", { delay: 5 });
await page.type('input[name="password"]', "demo1234", { delay: 5 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "networkidle2", timeout: 30000 }).catch(() => null),
  page.evaluate(() => document.querySelector("form")?.requestSubmit()),
]);
await sleep(1500);
const landed = await page.evaluate(() => location.pathname);
console.log(`登录落点：${landed}`);

// 停在 /insights 不再操作（用户说的「太久停留」）
await page.goto(BASE + "/insights", { waitUntil: "networkidle2", timeout: 30000 }).catch(() => null);
await sleep(800);
console.log(`停留页面：${await page.evaluate(() => location.pathname)}`);

// 2) 打标记，然后让服务进入冷启动 —— 直接杀进程再重启，
//    这比伪造响应更接近「容器被平台回收」的真实情形
await page.evaluate(() => document.body.setAttribute("data-marker", "alive"));
console.log("\n已打文档标记，重启服务模拟容器回收…");
child.kill();
await sleep(600);

const child2 = spawn(process.execPath, ["server.cjs"], {
  env: { ...process.env, PORT: String(PORT) },
  stdio: ["ignore", "pipe", "pipe"],
});
child2.stdout.on("data", (d) => (log += d));
child2.stderr.on("data", (d) => (log += d));

// 等端口开始接受连接但尚未 ready —— 正是「点击」发生的时刻
for (let i = 0; i < 400; i++) {
  try {
    const r = await fetch(BASE + "/__boot", { signal: AbortSignal.timeout(250) });
    const j = await r.json();
    if (j.phase !== "ready") {
      console.log(`服务处于 ${j.phase}（${j.elapsedSec}s），此刻点击站内跳转…`);
      break;
    }
  } catch {}
  await sleep(40);
}

// 3) 点击导航里的「生词本」—— 用户点的是 /vocab
const clicked = await page.evaluate(() => {
  const a = [...document.querySelectorAll("header nav a")].find((x) =>
    /生词本/.test(x.textContent || "")
  );
  if (!a) return null;
  const href = a.getAttribute("href");
  a.click();
  return href;
});
console.log(`点击了导航项 -> ${clicked}`);

await sleep(9000);

// 4) 判定
const after = await page.evaluate(() => ({
  marker: document.body.getAttribute("data-marker"),
  path: location.pathname,
  text: (document.body.innerText || "").replace(/\s+/g, " ").slice(0, 70),
  hasSplash: /正在铺开真题卷|正在把台灯拧亮|正在给铅笔削尖/.test(document.body.innerText || ""),
}));

console.log("\n点击后状态：");
console.log(`  pathname      = ${after.path}`);
console.log(`  marker        = ${after.marker}`);
console.log(`  命中启动页文案 = ${after.hasSplash}`);
console.log(`  正文前 70 字   = ${JSON.stringify(after.text)}`);

console.log("\n判定：");
const replaced = after.marker === null;
if (replaced) {
  console.log("  ✗ 文档被整页替换（marker 丢失）—— 退化成 MPA，用户会看到启动页把整站顶掉");
} else if (after.hasSplash) {
  console.log("  ✗ 页面未替换但显示了启动页文案 —— 仍有异常");
} else if (after.path.includes("vocab")) {
  console.log("  ✓ 无整页替换、无启动页，且已落到 /vocab —— 正是用户期望的结果");
} else {
  console.log(`  ? 未替换、无启动页，但落点是 ${after.path}`);
}

await browser.close();
try { child2.kill(); } catch {}
console.log("\n--- 服务日志（第二段）---");
console.log(log.split("[boot 0.0s]").pop()?.trim().slice(0, 900));
process.exit(replaced ? 1 : 0);