import puppeteer from "puppeteer-core";
const BASE = process.env.BASE || "http://127.0.0.1:3500";
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (n, p, d) => { results.push({n,p}); console.log(`${p?"✓":"✗"} ${n}${d?` —— ${d}`:""}`); };

const browser = await puppeteer.launch({ executablePath: CHROME, headless: "new", args: ["--no-sandbox"] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 1000 });
const errs = [];
page.on("pageerror", e => errs.push(e.message));

await page.goto(BASE + "/login", { waitUntil: "networkidle2", timeout: 60000 });
await sleep(700);
await page.type('input[name="email"]', "demo@cet.local", { delay: 4 });
await page.type('input[name="password"]', "demo1234", { delay: 4 });
await Promise.all([
  page.waitForNavigation({ waitUntil: "networkidle2", timeout: 30000 }).catch(()=>null),
  page.evaluate(() => document.querySelector("form")?.requestSubmit()),
]);
await sleep(2000);

// 接口层
const api = await page.evaluate(async () => {
  const r = await fetch("/api/papers");
  const j = await r.json();
  return { status: r.status, count: Array.isArray(j?.data) ? j.data.length : -1 };
});
check("接口返回试卷数", api.count >= 60, `${api.count} 套`);

// 页面层
await page.goto(BASE + "/papers", { waitUntil: "networkidle2", timeout: 60000 });
await sleep(2200);
const info = await page.evaluate(() => {
  const cards = [...document.querySelectorAll("a[href*='/practice/']")];
  const text = document.body.innerText;
  const m = text.match(/共\s*(\d+)\s*套/);
  return {
    links: cards.length,
    declared: m ? Number(m[1]) : null,
    head: text.slice(0, 260).replace(/\n+/g, " | "),
  };
});
check("页面声明套数", info.declared >= 60, `${info.declared} 套`);
check("渲染出试卷链接", info.links >= 10, `${info.links} 个（旧版为 2）`);

// 旧的两套示例卷不应再出现在列表
const hasSim = await page.evaluate(() => /完整套卷\s*仿真材料|2024年12月 四级 完整套卷/.test(document.body.innerText));
check("示例卷已隐藏", !hasSim, hasSim ? "仍在列表中" : "已不显示");

// 年份抽屉
const years = await page.evaluate(() => {
  const t = document.body.innerText;
  return [...t.matchAll(/(20\d\d)\s*年/g)].map(m => m[1]).filter((v,i,a)=>a.indexOf(v)===i);
});
check("覆盖多个年份", years.length >= 4, years.join("/"));

check("无 JS 报错", errs.length === 0, errs.slice(0,2).join(" | "));
console.log("\n页面摘要:", info.head.slice(0, 200));
await browser.close();
const pass = results.filter(r=>r.p).length;
console.log(`\n===== ${pass}/${results.length} =====`);
