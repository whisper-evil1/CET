/**
 * 星宠伙伴验收（本地 3100）：选宠物首界面、右键菜单、摸一摸、对话、拖拽夹边、移动端。
 * 用法：node scripts/verify-pet-star.mjs [url]
 */
import puppeteer from "puppeteer-core";
import fs from "node:fs";
import path from "node:path";

const URL = process.argv[2] || "http://localhost:3100/";
const SHOTS = path.resolve("../_shots");
fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};

const browser = await puppeteer.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: "new",
  args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"],
});

const errors = [];
const failedReq = [];
async function newPage(w, h, mobile = false) {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 1 });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("response", (r) => {
    if (r.status() >= 400) failedReq.push(`${r.status()} ${r.url()}`);
  });
  return page;
}

/* ================= 1. 首次进站：自动弹星宠小店 ================= */
const page = await newPage(1440, 900);
await page.goto(URL, { waitUntil: "networkidle2", timeout: 60000 });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: "networkidle2" });
await sleep(900);

const shop1 = await page.evaluate(() => {
  const mask = document.querySelector(".pet-shop-mask");
  const cards = [...document.querySelectorAll(".pet-card")];
  const shop = document.querySelector(".pet-shop");
  const r = shop?.getBoundingClientRect();
  return {
    open: !!mask,
    cards: cards.length,
    names: cards.map((c) => c.querySelector(".pet-card-title b")?.textContent),
    inView: r ? r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight : false,
    rect: r ? [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] : null,
    cols: getComputedStyle(document.querySelector(".pet-shop-grid")).gridTemplateColumns.split(" ").length,
    imgsLoaded: [...document.querySelectorAll(".pet-card-fig img")].every((i) => i.complete && i.naturalWidth > 0),
  };
});
check("首次进站自动弹星宠小店", shop1.open, JSON.stringify(shop1.rect));
check("小店列出 9 只宠物", shop1.cards === 9, shop1.names.join("/"));
check("桌面 3 列且图片全部加载", shop1.cols === 3 && shop1.imgsLoaded, `cols=${shop1.cols}`);
await page.screenshot({ path: path.join(SHOTS, "star-pet-shop-1440.png") });

/* ================= 2. 选「奶糖」→ 立即生效并记住 ================= */
await page.evaluate(() => {
  const btn = [...document.querySelectorAll(".pet-card")].find((b) => b.textContent.includes("奶糖"));
  btn.click();
});
await sleep(500);
const afterPick = await page.evaluate(() => ({
  shopOpen: !!document.querySelector(".pet-shop-mask"),
  src: document.querySelector(".pet-figure-img")?.getAttribute("src"),
  stored: localStorage.getItem("pet:id"),
  say: document.querySelector(".pet-say")?.textContent || "",
  title: document.querySelector(".pet-figure")?.getAttribute("title") || "",
}));
check(
  "选奶糖后小店关闭、形象换成奶糖并记住",
  !afterPick.shopOpen && /^\/pet\/naitang\/(greet|interact)-0\.webp$/.test(afterPick.src || "") && afterPick.stored === "naitang",
  JSON.stringify(afterPick),
);
check("选完冒出一句奶糖的口头禅", afterPick.say.length > 0, afterPick.say);
await sleep(1000);
await page.screenshot({ path: path.join(SHOTS, "star-pet-home-1440.png") });

/* ================= 3. 刷新：不再自动弹，仍是奶糖 ================= */
await page.reload({ waitUntil: "networkidle2" });
await sleep(700);
const afterReload = await page.evaluate(() => ({
  shopOpen: !!document.querySelector(".pet-shop-mask"),
  src: document.querySelector(".pet-figure-img")?.getAttribute("src"),
}));
check("刷新后不再弹小店、奶糖还在", !afterReload.shopOpen && afterReload.src === "/pet/naitang/idle-0.webp", JSON.stringify(afterReload));

/* ================= 4. 单击开对话面板，再点宠物会回一句 ================= */
await page.click(".pet-figure");
await sleep(700);
const panel = await page.evaluate(() => {
  const p = document.querySelector(".pet-panel");
  const r = p?.getBoundingClientRect();
  return {
    open: !!p,
    name: document.querySelector(".pet-name")?.textContent,
    welcome: document.querySelector(".pet-text")?.textContent,
    avatar: document.querySelector(".pet-head-pet img")?.getAttribute("src"),
    inView: r ? r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight : false,
    rect: r ? [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] : false,
    chips: [...document.querySelectorAll(".pet-chip")].map((c) => c.textContent),
  };
});
check("单击宠物打开面板且名字/开场白/头像都是奶糖", panel.open && panel.name === "奶糖" && panel.welcome.includes("我是奶糖") && panel.avatar === "/pet/naitang/idle-0.webp", JSON.stringify({ name: panel.name, rect: panel.rect }));
check("面板完整在视口内", panel.inView === true);
check("学习快捷入口齐全", panel.chips.join(",") === "今天练什么,拆个句子,生词本在哪,我学得怎么样", panel.chips.join(","));

const beforeRows = await page.$$eval(".pet-row", (els) => els.length);
await page.click(".pet-figure");
await sleep(400);
const afterPet = await page.$$eval(".pet-row-assistant", (els) => els.map((e) => e.textContent));
check("面板开着时再点宠物：它回一句陪伴台词", afterPet.length >= 2, afterPet[afterPet.length - 1]);
await page.screenshot({ path: path.join(SHOTS, "star-pet-chat-1440.png") });

/* ================= 5. 对话（真实模型接口） ================= */
const rowsBeforeAsk = await page.$$eval(".pet-row-assistant", (els) => els.length);
await page.type(".pet-input", "生词本在哪？");
await page.click(".pet-send");
let answer = "";
const askStart = Date.now();
for (let i = 0; i < 80; i++) {
  await sleep(500);
  const done = await page.$eval(".pet-input", (el) => !el.disabled);
  const rows = await page.$$eval(".pet-row-assistant .pet-text", (els) => els.map((e) => e.textContent || ""));
  if (done && rows.length > rowsBeforeAsk && rows[rows.length - 1] && rows[rows.length - 1].length > 4) {
    answer = rows[rows.length - 1];
    break;
  }
}
const goBtn = await page.$(".pet-go");
check("真实模型流式回复", answer.length > 4, `${Date.now() - askStart}ms · ${answer.slice(0, 60)}`);
check("模型给出站内跳转按钮", !!goBtn, goBtn ? await goBtn.evaluate((el) => el.textContent) : "无");
await page.screenshot({ path: path.join(SHOTS, "star-pet-chat-answer-1440.png") });

/* ================= 6. 右键菜单：只有说话与选宠物，没有 3D / 小窝 ================= */
await page.click(".pet-figure", { button: "right" });
await sleep(350);
const menu = await page.evaluate(() => ({
  open: !!document.querySelector(".pet-menu"),
  items: [...document.querySelectorAll(".pet-menu button")].map((b) => b.textContent.trim()),
  text: document.querySelector(".pet-menu")?.textContent || "",
  allText: document.body.innerText,
}));
check(
  "右键菜单只有两项且无 3D/小窝字样",
  menu.open && menu.items.length === 2 && menu.items[1] === "选宠物" && menu.items[0] === "和奶糖说说话" && !/3D|小窝|小屋|星穹/.test(menu.text),
  menu.items.join(" | "),
);
await page.screenshot({ path: path.join(SHOTS, "star-pet-menu-1440.png") });

/* 点「选宠物」→ 小店重开 → 换成星狐 */
await page.evaluate(() => {
  [...document.querySelectorAll(".pet-menu button")].find((b) => b.textContent.trim() === "选宠物").click();
});
await sleep(450);
const shop2 = await page.evaluate(() => ({
  open: !!document.querySelector(".pet-shop-mask"),
  on: document.querySelector(".pet-card.is-on .pet-card-title b")?.textContent,
  panelOpen: !!document.querySelector(".pet-panel"),
}));
check("右键「选宠物」打开小店并标出当前是奶糖", shop2.open && shop2.on === "奶糖", JSON.stringify(shop2));
await page.evaluate(() => {
  [...document.querySelectorAll(".pet-card")].find((b) => b.textContent.includes("星狐")).click();
});
await sleep(500);
// 点开对话面板，确认开场白变星狐，并问它是谁（校验人设跟随宠物）
await page.click(".pet-figure");
await sleep(500);
const fox = await page.evaluate(() => ({
  name: document.querySelector(".pet-name")?.textContent,
  welcome: document.querySelector(".pet-text")?.textContent,
  stored: localStorage.getItem("pet:id"),
  src: document.querySelector(".pet-figure-img")?.getAttribute("src"),
}));
check(
  "换成星狐后形象、面板、开场白同步",
  fox.name === "星狐" && fox.welcome.includes("我是星狐") && /^\/pet\/xinghu\/(greet|interact|idle)-0\.webp$/.test(fox.src || "") && fox.stored === "xinghu",
  JSON.stringify(fox),
);
await page.click(".pet-icon-btn[title='收起']");
await sleep(250);

/* ================= 7. 拖拽 + 存位置 + 缩窗不丢（糯米旧 bug 回归） ================= */
const box = await page.$eval(".pet-figure", (el) => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
});
await page.mouse.move(box.x, box.y);
await page.mouse.down();
await page.mouse.move(box.x - 500, box.y - 300, { steps: 12 });
const dragPose = await page.$eval(".pet-figure-img", (el) => el.getAttribute("src"));
await page.mouse.up();
await sleep(300);
const dropPose = await page.$eval(".pet-figure-img", (el) => el.getAttribute("src"));
const savedPos = await page.evaluate(() => JSON.parse(localStorage.getItem("pet:pos") || "null"));
check("拖拽时换被拎起的姿态，松手回到待机", dragPose === "/pet/xinghu/drag-0.webp" && dropPose === "/pet/xinghu/idle-0.webp", `${dragPose} -> ${dropPose}`);
check("拖拽后位置写入 localStorage", savedPos && savedPos.x < 900 && savedPos.y < 650, JSON.stringify(savedPos));

await page.setViewport({ width: 1100, height: 640 });
await sleep(500);
const resized = await page.evaluate(() => {
  const r = document.querySelector(".pet-root").getBoundingClientRect();
  const img = document.querySelector(".pet-figure-img");
  return { inView: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, right: Math.round(r.right), bottom: Math.round(r.bottom), vw: innerWidth, vh: innerHeight, loaded: img.complete && img.naturalWidth > 0 };
});
check("缩窗后宠物被夹回视口内", resized.inView, JSON.stringify(resized));
await page.setViewport({ width: 1440, height: 900 });
await sleep(300);

/* 睡着 → 点一下醒（把闲置阈值当作不可等，直接确认 sleep 图能加载即可） */
const sleepImg = await page.evaluate(
  () =>
    new Promise((res) => {
      const im = new Image();
      im.onload = () => res(im.naturalWidth > 0);
      im.onerror = () => res(false);
      im.src = "/pet/xinghu/sleep-0.webp";
    }),
);
check("打盹姿态素材可加载", sleepImg);

/* ================= 8. 没选过直接关掉小店 → 默认星狐、不再弹 ================= */
const page2 = await newPage(1440, 900);
await page2.goto(URL, { waitUntil: "networkidle2" });
await page2.evaluate(() => localStorage.clear());
await page2.reload({ waitUntil: "networkidle2" });
await sleep(700);
await page2.keyboard.press("Escape");
await sleep(350);
const dismissed = await page2.evaluate(() => ({
  shopOpen: !!document.querySelector(".pet-shop-mask"),
  stored: localStorage.getItem("pet:id"),
  hasPet: !!document.querySelector(".pet-figure"),
}));
await page2.reload({ waitUntil: "networkidle2" });
await sleep(700);
const reAfter = await page2.evaluate(() => !!document.querySelector(".pet-shop-mask"));
check("Esc 关掉小店 → 默认团团且下次不再弹", !dismissed.shopOpen && dismissed.stored === "tuantuan" && dismissed.hasPet && !reAfter, JSON.stringify(dismissed));
await page2.close();

/* ================= 9. 移动端 390×844 ================= */
const m = await newPage(390, 844, true);
await m.goto(URL, { waitUntil: "networkidle2" });
await m.evaluate(() => localStorage.clear());
await m.reload({ waitUntil: "networkidle2" });
await sleep(800);
const mShop = await m.evaluate(() => {
  const shop = document.querySelector(".pet-shop");
  const r = shop?.getBoundingClientRect();
  const grid = document.querySelector(".pet-shop-grid");
  return {
    open: !!shop,
    cols: getComputedStyle(grid).gridTemplateColumns.split(" ").length,
    fits: r ? r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && r.top >= 0 : false,
    noHOverflow: document.documentElement.scrollWidth <= innerWidth,
    rect: r ? [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] : null,
  };
});
check("移动端小店 2 列、不溢出", mShop.open && mShop.cols === 2 && mShop.fits && mShop.noHOverflow, JSON.stringify(mShop));
await m.screenshot({ path: path.join(SHOTS, "star-pet-shop-390.png") });
await m.evaluate(() => {
  [...document.querySelectorAll(".pet-card")].find((b) => b.textContent.includes("团团")).click();
});
await sleep(600);
await m.screenshot({ path: path.join(SHOTS, "star-pet-home-390.png") });
await m.tap(".pet-figure");
await sleep(600);
const mPanel = await m.evaluate(() => {
  const p = document.querySelector(".pet-panel");
  const r = p?.getBoundingClientRect();
  const pet = document.querySelector(".pet-root").getBoundingClientRect();
  return {
    open: !!p,
    panel: r ? [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] : null,
    fits: r ? r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight : false,
    petInView: pet.right <= innerWidth && pet.bottom <= innerHeight,
    name: document.querySelector(".pet-name")?.textContent,
  };
});
check("移动端点开对话面板在视口内、宠物在视口内", mPanel.open && mPanel.fits && mPanel.petInView && mPanel.name === "团团", JSON.stringify(mPanel));
await m.screenshot({ path: path.join(SHOTS, "star-pet-chat-390.png") });
await m.close();

/* ================= 汇总 ================= */
// 浏览器直连云模型在未登录云账号时稳定 401 后回退服务端，是老行为（见 pet-assistant 注释），不算本次报错
const noise = (t) => /\.cloud\/llm\/models|status of 401/.test(t);
const realErrors = errors.filter((e) => !noise(e));
check("控制台无报错（忽略已知云端 401 回退）", realErrors.length === 0, realErrors.slice(0, 3).join(" || "));
const badReq = failedReq.filter((s) => !/favicon|\.map|\.cloud\/llm\/models/.test(s));
check("无 4xx/5xx 资源请求", badReq.length === 0, badReq.slice(0, 4).join(" || "));

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n==== ${results.length - failed.length}/${results.length} passed ====`);
if (failed.length) {
  console.log("FAILED:", failed.map((f) => f.name).join("; "));
  process.exit(1);
}
