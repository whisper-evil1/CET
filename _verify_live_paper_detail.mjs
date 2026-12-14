/**
 * 抽查新补入试卷的可用性。
 *
 * 补库脚本按 paper → section → passage → question 顺序写入，question 依赖 passage
 * 外键。这条链路只要错一步，卷子在列表里看得见、点进去却是空的 ——
 * 这正是「看起来修好了、实际没修好」的典型形态。
 * 所以断言分两层：列表数量对，且任意一套新卷的题目真能取出来。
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
    const j = async (u) => {
      const r = await fetch(u, { headers: { accept: "application/json" } });
      const ct = r.headers.get("content-type") || "";
      if (!ct.includes("json")) return { status: r.status, body: null };
      return { status: r.status, body: await r.json().catch(() => null) };
    };

    const list = (await j("/api/papers")).body?.data ?? [];
    // 挑三套：最新的、最早的、中间年份的，覆盖不同导入批次
    const picks = [list[0], list[Math.floor(list.length / 2)], list[list.length - 1]].filter(Boolean);

    const details = [];
    for (const p of picks) {
      const d = await j(`/api/papers/${encodeURIComponent(p.id)}`);
      const b = d.body?.data ?? d.body;
      const sections = b?.sections ?? [];
      const passageCount = sections.reduce((n, s) => n + (s.passages?.length ?? 0), 0);
      const questionCount = sections.reduce(
        (n, s) => n + (s.passages ?? []).reduce((m, pa) => m + (pa.questions?.length ?? 0), 0),
        0
      );
      details.push({
        id: p.id,
        title: p.title,
        year: p.year,
        status: d.status,
        sections: sections.length,
        passages: passageCount,
        questions: questionCount,
      });
    }

    return { total: list.length, details };
  });

  const allHaveContent = data.details.every((d) => d.status === 200 && d.sections > 0 && d.questions > 0);
  console.log(JSON.stringify({ ok: data.total === 66 && allHaveContent, ...data }, null, 1));
  process.exit(data.total === 66 && allHaveContent ? 0 : 1);
} finally {
  await browser.close().catch(() => {});
}