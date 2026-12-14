import puppeteer from "puppeteer-core";
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = "http://127.0.0.1:4000";

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1200, height: 800 });

// 1) 正常进入，确认 splash 会自己消失
await page.goto(BASE + "/", { waitUntil: "networkidle2", timeout: 40000 });
const t0 = Date.now();
let gone = false;
for (let i = 0; i < 40; i++) {
  await new Promise((r) => setTimeout(r, 100));
  const st = await page.evaluate(() => {
    const el = document.querySelector("[data-boot-splash]");
    return el ? el.getAttribute("data-boot-splash") : "absent";
  });
  if (st === "absent") { gone = true; console.log(`第 ${Date.now() - t0}ms 消失（state=absent）`); break; }
}
if (!gone) console.log("40 次轮询内未消失！");

// 2) 模拟「后台标签页」：把 rAF 打桩成不执行，重载后观察 splash 是否卡死
await page.evaluateOnNewDocument(() => {
  window.__rafStubbed = true;
  // 只吞掉前 5 次 rAF（模拟后台被节流），之后再放行
  let n = 0;
  const real = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => {
    n++;
    if (n <= 5) return 0; // 不执行，模拟后台标签页 rAF 被挂起
    return real(cb);
  };
});
await page.goto(BASE + "/", { waitUntil: "networkidle2", timeout: 40000 });
await new Promise((r) => setTimeout(r, 2500));
const stuck = await page.evaluate(() => {
  const el = document.querySelector("[data-boot-splash]");
  return {
    present: !!el,
    state: el ? el.getAttribute("data-boot-splash") : null,
    pct: document.querySelector("[data-boot-splash] b")?.textContent ?? null,
    status: document.querySelector("[data-boot-splash] p:last-child")?.textContent ?? null,
  };
});
console.log("rAF 被挂起 2.5s 后:", JSON.stringify(stuck));

await browser.close();