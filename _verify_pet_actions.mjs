/**
 * 逐个动作截图：验证「点下去真的动了」。
 *
 * 不只看有没有 class —— 那只能证明代码写了，不能证明看起来对。
 * 这里对每个动作取动画中段的一帧，并记录 transform 的实测值，
 * 若某个动作的 transform 始终是 none，说明 keyframes 没生效。
 *
 * ⚠ 关键：无头 Chrome 默认 matchMedia("(prefers-reduced-motion: reduce)")
 *   返回 **true**，而站里的减弱动效规则会关掉全部动作动画 ——
 *   不处理的话，15 个动作会全部显示 transform:none，看起来像全坏了。
 *   命令行 --force-prefers-reduced-motion 在这版里不生效，
 *   必须用 page.emulateMediaFeatures 显式声明。
 */
import puppeteer from "puppeteer-core";
import fs from "node:fs";

const BASE = "http://127.0.0.1:3620";
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const OUT = ".local-test/pet-shots";
fs.mkdirSync(OUT, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--force-prefers-reduced-motion=no-preference"],
});

const page = await browser.newPage();
await page.setViewport({ width: 1200, height: 1000, deviceScaleFactor: 2 });
// 先声明「不要求减弱动效」，否则所有动作动画都会被关掉，验证会全红
await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "no-preference" }]);
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));

await page.goto(`${BASE}/pet`, { waitUntil: "networkidle2", timeout: 90000 });
await sleep(800);

const reduced = await page.evaluate(() =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches,
);
if (reduced) {
  console.log("⚠ 浏览器仍报告 reduce，动作动画会被降级，本次结果不可信");
}

// 整页先来一张
await page.screenshot({ path: `${OUT}/_page.png`, fullPage: true });

const ACTIONS = [
  "walk", "dance", "sleep", "hop", "jump", "bounce", "spin",
  "flip", "tilt", "nod", "shake", "wave", "stretch", "sneeze", "wiggle",
];

const report = [];

for (const a of ACTIONS) {
  // 点对应按钮
  const clicked = await page.evaluate((name) => {
    const btns = [...document.querySelectorAll(".pet-chip-card")];
    const b = btns.find((x) => x.querySelector(".pet-chip-name")?.textContent?.trim() === name);
    if (!b) return false;
    b.click();
    return true;
  }, mapLabel(a));

  if (!clicked) {
    report.push({ action: a, ok: false, why: "按钮没找到" });
    continue;
  }

  // 取动作中段
  await sleep(220);

  const sample = await page.evaluate(() => {
    const g = document.querySelector(".pet-stage-pet .pet-act");
    if (!g) return null;
    const cs = getComputedStyle(g);
    return {
      cls: g.getAttribute("class"),
      transform: cs.transform,
      face: g.closest("svg")?.getAttribute("data-pet-face"),
      act: g.closest("svg")?.getAttribute("data-pet-action"),
    };
  });

  await page.screenshot({ path: `${OUT}/${a}.png`, clip: await stageClip(page) });

  report.push({
    action: a,
    ok: Boolean(sample) && sample.transform !== "none",
    transform: sample?.transform,
    act: sample?.act,
  });

  // 等它回位，免得下一个动作从末帧开始
  await sleep(1200);
}

// 表情逐个大图
await page.evaluate(() => {
  [...document.querySelectorAll(".pet-chip-card")].forEach((b) => {});
});

console.log("\n=== 动作实测 ===");
for (const r of report) {
  console.log(`${r.ok ? "OK  " : "FAIL"} ${r.action.padEnd(9)} act=${r.act ?? "-"} transform=${r.transform ?? "-"}${r.why ? " " + r.why : ""}`);
}
const bad = report.filter((r) => !r.ok);
console.log(`\n${report.length - bad.length}/${report.length} 动作产生了 transform`);
console.log("JS 错误：", errors.length ? errors.slice(0, 3) : "无");

await browser.close();
process.exit(bad.length === 0 && errors.length === 0 ? 0 : 1);

function mapLabel(k) {
  return {
    walk: "踏步", dance: "跳舞", sleep: "睡着", hop: "小跳", jump: "欢呼跳",
    bounce: "连弹", spin: "转圈", flip: "翻滚", tilt: "歪头", nod: "点头",
    shake: "摇头", wave: "招手", stretch: "伸懒腰", sneeze: "打喷嚏", wiggle: "扭一扭",
  }[k];
}

async function stageClip(page) {
  return await page.evaluate(() => {
    const el = document.querySelector(".pet-stage");
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, width: r.width, height: r.height };
  });
}