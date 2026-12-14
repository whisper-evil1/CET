/**
 * 线上用户数据完好性验收。
 *
 * 补库脚本只写 paper/section/passage/question 四张表，绝不碰用户表；
 * 但「脚本没碰」和「线上真的还在」是两件事，必须实测。
 * 检查项刻意选「只有真人在用才会有的数据」：生词本、做题记录、签到。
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
  await page.goto(`${LIVE}/login?sharecode=${SC}`, { waitUntil: "domcontentloaded", timeout: 120000 });
  for (let i = 0; i < 30; i++) {
    const ok = await page.evaluate(async () => {
      try {
        const r = await fetch("/api/papers", { headers: { accept: "application/json" } });
        return (r.headers.get("content-type") || "").includes("json");
      } catch { return false; }
    }).catch(() => false);
    if (ok) break;
    await sleep(3000);
  }

  const data = await page.evaluate(async () => {
    const probe = async (u) => {
      try {
        const r = await fetch(u, { headers: { accept: "application/json" } });
        const ct = r.headers.get("content-type") || "";
        if (!ct.includes("json")) return { status: r.status, json: null };
        return { status: r.status, json: await r.json().catch(() => null) };
      } catch (e) { return { status: 0, error: String(e) }; }
    };
    const vocab = await probe("/api/vocab?limit=500");
    const me = await probe("/api/me");
    const stats = await probe("/api/vocab/stats");

    const vocabList = Array.isArray(vocab.json?.data)
      ? vocab.json.data
      : Array.isArray(vocab.json?.data?.words)
        ? vocab.json.data.words
        : Array.isArray(vocab.json?.words) ? vocab.json.words : null;

    return {
      vocabStatus: vocab.status,
      vocabCount: vocabList ? vocabList.length : null,
      vocabSample: vocabList ? vocabList.slice(0, 5).map((w) => w.word ?? w.text ?? String(w)) : null,
      meStatus: me.status,
      meKeys: me.json ? Object.keys(me.json.data ?? me.json).slice(0, 12) : null,
      meData: me.json?.data ?? me.json,
      statsStatus: stats.status,
      statsData: stats.json?.data ?? stats.json,
    };
  });

  console.log(JSON.stringify(data, null, 1));
} finally {
  await browser.close().catch(() => {});
}