#!/usr/bin/env node
/** 创作页 / 创作子页截图（交付目检，不进 git） */
import puppeteer from "puppeteer-core";
import fs from "node:fs";

const BASE = "http://127.0.0.1:3630";
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

fs.mkdirSync("shots", { recursive: true });

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ["--no-sandbox", "--hide-scrollbars"],
});

const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 1.5 });

// 关掉可能的星宠弹窗等干扰
await page.goto(`${BASE}/create`, { waitUntil: "networkidle2", timeout: 60000 });
await sleep(1500);
await page.evaluate(() => {
  for (const sel of ["[data-pet]", ".pet-fab", "[aria-label*='宠物']", "[aria-label*='星宠']"]) {
    document.querySelectorAll(sel).forEach((el) => el.remove());
  }
});
await sleep(400);
await page.screenshot({ path: "shots/create-hub-1280.png" });
await page.screenshot({ path: "shots/create-hub-full-1280.png", fullPage: true });

await page.goto(`${BASE}/create/novel`, { waitUntil: "networkidle2", timeout: 60000 });
await sleep(1200);
await page.evaluate(() => {
  for (const sel of ["[data-pet]", ".pet-fab", "[aria-label*='宠物']", "[aria-label*='星宠']"]) {
    document.querySelectorAll(sel).forEach((el) => el.remove());
  }
});
await sleep(300);
await page.screenshot({ path: "shots/create-novel-1280.png" });

await page.goto(`${BASE}/create/video`, { waitUntil: "networkidle2", timeout: 60000 });
await sleep(1200);
await page.evaluate(() => {
  for (const sel of ["[data-pet]", ".pet-fab", "[aria-label*='宠物']", "[aria-label*='星宠']"]) {
    document.querySelectorAll(sel).forEach((el) => el.remove());
  }
});
await sleep(300);
await page.screenshot({ path: "shots/create-video-1280.png" });

// 移动端首页
const mobile = await browser.newPage();
await mobile.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await mobile.goto(`${BASE}/create`, { waitUntil: "networkidle2", timeout: 60000 });
await sleep(1200);
await mobile.evaluate(() => {
  for (const sel of ["[data-pet]", ".pet-fab", "[aria-label*='宠物']", "[aria-label*='星宠']"]) {
    document.querySelectorAll(sel).forEach((el) => el.remove());
  }
});
await sleep(300);
await mobile.screenshot({ path: "shots/create-hub-390.png" });

await browser.close();
console.log("shots done");
