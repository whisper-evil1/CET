import puppeteer from "puppeteer-core";
const LIVE = "https://cet-reading-02555.app.workbuddy.host";
const SC = "2AI33QQETY";
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: CHROME, headless: "new", args: ["--no-sandbox"] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 950 });
await page.goto(`${LIVE}/login?sharecode=${SC}`, { waitUntil: "networkidle2", timeout: 90000 });
await sleep(1500);
await page.evaluate(() => {
  const b = [...document.querySelectorAll("button,a")].find(x => /进入/.test(x.textContent||""));
  b?.click();
});
await sleep(4000);
console.log("URL:", page.url());

await page.goto(`${LIVE}/papers?sharecode=${SC}`, { waitUntil: "networkidle2", timeout: 90000 });
await sleep(2500);

const info = await page.evaluate(() => {
  // 抓页面里所有像试卷标题的文本
  const cards = [...document.querySelectorAll("a[href*='/practice/']")].map(a => ({
    text: (a.textContent||"").replace(/\s+/g," ").trim().slice(0, 60),
    href: a.getAttribute("href"),
  }));
  return {
    url: location.href,
    bodyHead: document.body.innerText.slice(0, 500).replace(/\n+/g, " | "),
    cardCount: cards.length,
    cards: cards.slice(0, 12),
  };
});
console.log("练习链接数:", info.cardCount);
console.log("卡片:", JSON.stringify(info.cards, null, 1).slice(0, 900));
console.log("\n页面文本:", info.bodyHead);
await browser.close();
