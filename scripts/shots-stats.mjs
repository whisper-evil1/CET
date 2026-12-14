/**
 * 统计页视觉核对截图：我的 / 收藏 / 排行榜 / 错题 / 单词数据。
 * 桌面 + 手机两个宽度，输出到 .build/shots/
 */
import puppeteer from "puppeteer-core";
import fs from "node:fs";

const BASE = (process.env.BASE_URL || "http://127.0.0.1:3401").replace(/\/$/, "");
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const OUT = ".build/shots";
fs.mkdirSync(OUT, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--hide-scrollbars"],
});

const routes = [
  ["profile", "/profile"],
  ["favorites", "/favorites"],
  ["leaderboard", "/leaderboard"],
  ["mistakes", "/mistakes"],
  ["vocab-stats", "/vocab/stats"],
];

/**
 * 生产模式下 NextAuth 的 cookie 是 __Secure- 前缀（http 下也照写），
 * 必须用真实登录换 cookie，dev-session 手签的 JWT 在 AUTH_SECRET 同源时能被读，
 * 但域名不同（127.0.0.1 vs localhost）会静默失效 —— 这里统一走登录接口。
 */
const csrf = await fetch(`${BASE}/api/auth/csrf`);
const csrfToken = (await csrf.json()).csrfToken;
const loginRes = await fetch(`${BASE}/api/auth/callback/credentials`, {
  method: "POST",
  headers: {
    "content-type": "application/x-www-form-urlencoded",
    cookie: (csrf.headers.getSetCookie() ?? []).map((c) => c.split(";")[0]).join("; "),
  },
  body: new URLSearchParams({
    csrfToken,
    email: process.env.EMAIL || "demo@cet.local",
    password: process.env.PASSWORD || "demo1234",
    callbackUrl: `${BASE}/`,
    json: "true",
  }).toString(),
  redirect: "manual",
});
const authCookies = (loginRes.headers.getSetCookie() ?? [])
  .map((c) => c.split(";")[0])
  .filter((c) => c.includes("session-token"));
if (authCookies.length === 0) {
  console.error("登录失败，未拿到 session cookie");
  process.exit(1);
}
const cookieHeader = authCookies.join("; ");
console.log(`登录成功：${authCookies.map((c) => c.split("=")[0]).join(", ")}`);

for (const [name, route] of routes) {
  for (const [tag, w, h, mobile] of [
    ["d", 1440, 960, false],
    ["m", 390, 844, true],
  ]) {
    const page = await browser.newPage();
    await page.setViewport({ width: w, height: h, isMobile: mobile, deviceScaleFactor: 1 });
    await page.setExtraHTTPHeaders({ cookie: cookieHeader });
    await page.goto(`${BASE}${route}`, { waitUntil: "networkidle2", timeout: 45000 });
    // 签到弹窗会自动弹出并盖住整页：等它挂载出来再点关闭，
    // 直接 $ 查会赶在 React 首次提交之前拿到 null。
    await new Promise((r) => setTimeout(r, 1600));
    await page.evaluate(() => {
      const btn = document.querySelector('[aria-label="关闭签到弹窗"]');
      if (btn) btn.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await new Promise((r) => setTimeout(r, 700));
    // 横向溢出检测：scrollWidth 超出 clientWidth 就是有元素顶出了视口
    const overflow = await page.evaluate(() => {
      const de = document.documentElement;
      const over = de.scrollWidth - de.clientWidth;
      let worst = null;
      if (over > 0) {
        for (const el of document.querySelectorAll("*")) {
          const r = el.getBoundingClientRect();
          if (r.right > de.clientWidth + 1 && r.width > 0) {
            worst = {
              tag: el.tagName,
              cls: (el.className || "").toString().slice(0, 70),
              right: Math.round(r.right),
            };
            break;
          }
        }
      }
      return { over, worst };
    });
    const file = `${OUT}/${tag}-${name}.png`;
    await page.screenshot({ path: file, fullPage: true });
    console.log(
      `${file}  overflow=${overflow.over}px${overflow.worst ? ` via ${overflow.worst.tag}.${overflow.worst.cls}` : ""}`,
    );
    await page.close();
  }
}

await browser.close();