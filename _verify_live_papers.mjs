/**
 * 线上试卷库验收：确认发布后 /api/papers 恢复 66 套、示例卷已隐藏。
 *
 * 为什么要走浏览器而不是 curl：
 *   站点用 sharecode 建会话，纯 HTTP 请求会被 403「链接不完整」挡掉。
 *   浏览器带着会话 cookie 请求同源接口，才是真实用户路径。
 *
 * 为什么要「先等冷启动」：
 *   容器闲置被回收后，首访会落引导页并触发原地启动；此时页面随时可能导航，
 *   在任何 page.evaluate 上都会抛 "Execution context was destroyed"。
 *   所以先轮询到站点真的稳定（连续两次拿到 JSON），再断言。
 */
import puppeteer from "puppeteer-core";

const LIVE = "https://cet-reading-02555.app.workbuddy.host";
const SC = "2AI33QQETY";
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

try {
  const page = await browser.newPage();
  page.on("console", () => {});

  await page.goto(`${LIVE}/login?sharecode=${SC}`, { waitUntil: "domcontentloaded", timeout: 120000 });

  // 等站点稳定：反复取 /api/papers，直到连续两次拿到 JSON。
  // 冷启动期间会落到引导页（HTML），fetch 也会失败，都按「还没好」处理。
  let stable = false;
  for (let i = 0; i < 40; i++) {
    try {
      const ok = await page.evaluate(async () => {
        try {
          const r = await fetch("/api/papers", { headers: { accept: "application/json" } });
          const ct = r.headers.get("content-type") || "";
          if (!ct.includes("json")) return false;
          const j = await r.json();
          return Array.isArray(j?.data);
        } catch {
          return false;
        }
      });
      if (ok) {
        await sleep(1200);
        const again = await page.evaluate(async () => {
          try {
            const r = await fetch("/api/papers", { headers: { accept: "application/json" } });
            const j = await r.json();
            return Array.isArray(j?.data);
          } catch {
            return false;
          }
        });
        if (again) { stable = true; break; }
      }
    } catch {
      // 页面正在导航，重新载入再等
      try { await page.goto(`${LIVE}/login?sharecode=${SC}`, { waitUntil: "domcontentloaded", timeout: 60000 }); } catch {}
    }
    await sleep(3000);
  }

  if (!stable) {
    console.log(JSON.stringify({ ok: false, reason: "站点在 120 秒内未稳定返回 JSON" }, null, 1));
    process.exit(1);
  }

  const data = await page.evaluate(async () => {
    const get = async (u) => {
      const r = await fetch(u, { headers: { accept: "application/json" } });
      const j = await r.json().catch(() => null);
      return { status: r.status, list: Array.isArray(j?.data) ? j.data : null, raw: j };
    };
    const all = await get("/api/papers");
    const cet4 = await get("/api/papers?level=CET4");
    const cet6 = await get("/api/papers?level=CET6");
    const list = all.list || [];
    return {
      total: list.length,
      cet4: (cet4.list || []).length,
      cet6: (cet6.list || []).length,
      years: [...new Set(list.map((p) => String(p.year ?? "")))].sort(),
      titles: list.slice(0, 5).map((p) => p.title),
      hasSample: list.some((p) => /2024年12月 四级 完整套卷|2024年6月 六级 完整套卷/.test(String(p.title || ""))),
      sampleTitles: list.filter((p) => /完整套卷/.test(String(p.title || ""))).map((p) => p.title),
    };
  });

  const pass = data.total === 66 && data.cet4 > 0 && data.cet6 > 0 && !data.hasSample;
  console.log(JSON.stringify({ ok: pass, ...data }, null, 1));
  process.exit(pass ? 0 : 1);
} finally {
  await browser.close().catch(() => {});
}