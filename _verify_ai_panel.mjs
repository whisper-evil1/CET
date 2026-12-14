import puppeteer from "puppeteer-core";
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = process.argv[2] || "http://127.0.0.1:4100";
const TAG = process.argv[3] || "local";

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

const p0 = await browser.newPage();
await p0.setViewport({ width: 1440, height: 900 });
await p0.goto(BASE + "/login", { waitUntil: "networkidle2" });
await new Promise((r) => setTimeout(r, 500));
await p0.type('input[name="email"]', "demo@cet.local", { delay: 10 });
await p0.type('input[name="password"]', "demo1234", { delay: 10 });
await Promise.all([
  p0.waitForNavigation({ waitUntil: "networkidle2", timeout: 30000 }).catch(() => null),
  p0.evaluate(() => document.querySelector("form")?.requestSubmit()),
]);
await new Promise((r) => setTimeout(r, 2000));

// 点按钮，观察面板文字是否真的出现
await p0.goto(BASE + "/insights", { waitUntil: "networkidle2", timeout: 40000 });
await new Promise((r) => setTimeout(r, 900));

const btn = await p0.evaluateHandle(() => {
  const bs = [...document.querySelectorAll("main button, section button")];
  return bs.find((b) => /开始分析|重新分析/.test(b.textContent || "")) || null;
});
const ok = await p0.evaluate((b) => !!b, btn);
if (!ok) {
  console.log("未找到分析按钮");
  await browser.close();
  process.exit(1);
}
await btn.asElement().click();

// 轮询等待文字出现（最多 30s）
let snapshot = null;
for (let i = 0; i < 60; i++) {
  await new Promise((r) => setTimeout(r, 500));
  snapshot = await p0.evaluate(() => {
    const sec = [...document.querySelectorAll("section")].find((s) => /AI 备考诊断/.test(s.textContent || ""));
    if (!sec) return null;
    const note = sec.querySelector("p.mt-3.text-\\[10\\.5px\\], p");
    const body = sec.querySelector("div.whitespace-pre-wrap");
    return {
      bodyLen: body ? (body.textContent || "").length : 0,
      bodyHead: body ? (body.textContent || "").slice(0, 160) : "",
      notes: [...sec.querySelectorAll("p")].map((p) => (p.textContent || "").trim()).filter(Boolean).slice(0, 2),
      btn: (sec.querySelector("button")?.textContent || "").trim(),
    };
  });
  if (snapshot && snapshot.bodyLen > 30 && snapshot.btn === "重新分析") break;
}

console.log(`== [${TAG}] 面板实测 ==`);
console.log(JSON.stringify(snapshot, null, 2));

await p0.screenshot({ path: `shots/_verify/ai-panel-${TAG}.png`, fullPage: false });
await p0.close();
await browser.close();
process.exit(snapshot && snapshot.bodyLen > 30 ? 0 : 1);