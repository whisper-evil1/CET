import puppeteer from "puppeteer-core";
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = "http://127.0.0.1:4000";

const VIEWPORTS = [
  { w: 1440, h: 900, name: "1440" },
  { w: 1024, h: 800, name: "1024" },
  { w: 768, h: 900, name: "768" },
  { w: 390, h: 844, name: "390" },
];

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

const page0 = await browser.newPage();
await page0.setViewport({ width: 1440, height: 900 });
await page0.goto(BASE + "/login", { waitUntil: "networkidle2" });
await new Promise((r) => setTimeout(r, 500));
await page0.type('input[name="email"]', "demo@cet.local", { delay: 10 });
await page0.type('input[name="password"]', "demo1234", { delay: 10 });
await Promise.all([
  page0.waitForNavigation({ waitUntil: "networkidle2", timeout: 30000 }).catch(() => null),
  page0.evaluate(() => document.querySelector("form")?.requestSubmit()),
]);
await new Promise((r) => setTimeout(r, 2500));
const cookies = await page0.cookies();
await page0.close();

const fails = [];
for (const vp of VIEWPORTS) {
  const page = await browser.newPage();
  await page.setViewport({ width: vp.w, height: vp.h });
  for (const c of cookies) await page.setCookie(c);
  const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });

  const resp = await page.goto(BASE + "/insights", { waitUntil: "networkidle2", timeout: 40000 });
  await new Promise((r) => setTimeout(r, 900));

  const m = await page.evaluate(() => {
    const de = document.documentElement;
    const wide = [];
    for (const el of document.querySelectorAll("main *")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.right > de.clientWidth + 1 || r.left < -1) {
        const cs = getComputedStyle(el);
        if (cs.position === "fixed" || cs.visibility === "hidden" || cs.opacity === "0") continue;
        // 出血装饰被 overflow-hidden 裁掉的不算
        let p = el.parentElement, clipped = false;
        while (p) {
          if (getComputedStyle(p).overflow === "hidden") { clipped = true; break; }
          p = p.parentElement;
        }
        if (clipped) continue;
        wide.push({ tag: el.tagName, cls: (el.className || "").toString().slice(0, 50), right: Math.round(r.right) });
      }
    }
    const clippedText = [];
    for (const el of document.querySelectorAll("main p, main span, main h1, main h2, main a")) {
      const cs = getComputedStyle(el);
      if (cs.overflowX === "visible") continue;
      if (el.children.length > 0) continue;
      if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) {
        clippedText.push((el.textContent || "").trim().slice(0, 30));
      }
    }
    // 关键元素存在性
    const hasSvg = document.querySelectorAll("main svg").length;
    const hasRadar = document.querySelector("main svg[aria-label='各题型正确率能力图']") !== null;
    const hasArea = document.querySelector("main svg[aria-label='趋势面积图']") !== null;
    const tasks = document.querySelectorAll("main li a[href]").length;
    const heading = (document.querySelector("main h1")?.textContent || "").trim();
    return {
      overflowX: de.scrollWidth - de.clientWidth,
      wide: wide.slice(0, 6),
      clippedText: clippedText.slice(0, 6),
      hasSvg, hasRadar, hasArea, tasks, heading,
      bodyLen: document.body.textContent.length,
    };
  });

  const bad = m.overflowX > 1 || m.wide.length > 0 || m.clippedText.length > 0 || errs.length > 0;
  console.log(`\n===== ${vp.name} =====`);
  console.log(`HTTP=${resp.status()} 标题="${m.heading}"`);
  console.log(`横向溢出=${m.overflowX}  越界=${m.wide.length}  文字截断=${m.clippedText.length}`);
  console.log(`SVG总数=${m.hasSvg}  雷达=${m.hasRadar}  面积图=${m.hasArea}  任务卡=${m.tasks}`);
  if (m.wide.length) console.log("  越界:", JSON.stringify(m.wide));
  if (m.clippedText.length) console.log("  截断:", JSON.stringify(m.clippedText));
  if (errs.length) console.log("  错误:", errs.slice(0, 3));

  if (bad) fails.push(vp.name);

  await page.screenshot({ path: `shots/_verify/insights-${vp.name}.png`, fullPage: vp.name === "1440" || vp.name === "390" });
  await page.close();
}

await browser.close();
console.log("\n=========== 结论 ===========");
console.log(fails.length === 0 ? "全部通过" : "问题视口: " + fails.join(", "));
process.exit(fails.length === 0 ? 0 : 1);