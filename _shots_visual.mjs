/**
 * 合并后各板块视觉抽查截图（本地 3210，验证四族皮肤落地且无脚本异常）。
 * 用法：node _shots_visual.mjs
 */
import puppeteer from "puppeteer-core";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { PrismaClient } from "@prisma/client";
import { encode } from "next-auth/jwt";
import bcrypt from "bcryptjs";

const BASE = process.env.BASE ?? "http://127.0.0.1:3210";
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const OUT = path.join(process.cwd(), "_shots", "visual");
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const env = {};
for (const line of fs.readFileSync(path.join(process.cwd(), ".env"), "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
}
const SECRET = env.AUTH_SECRET ?? "dev-only-secret-change-me";
const DB_URL = `file:${path.join(os.homedir(), ".cet-data", "cet.db").replace(/\\/g, "/")}`;
const prisma = new PrismaClient({ datasources: { db: { url: DB_URL } } });
const EMAIL = "visual-check@cet.local";
const hash = await bcrypt.hash("visual-fqev-931", 10);
const user = await prisma.user.upsert({
  where: { email: EMAIL },
  update: { password: hash, name: "视觉抽查" },
  create: { email: EMAIL, password: hash, name: "视觉抽查" },
});
const COOKIE_NAME = "__Secure-authjs.session-token";
const token = await encode({
  token: { sub: user.id, uid: user.id, id: user.id, email: user.email, name: user.name },
  secret: SECRET,
  salt: COOKIE_NAME,
});

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--window-size=1440,900"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
await page.setExtraHTTPHeaders({ cookie: `${COOKIE_NAME}=${token}` });
// 预置已选宠物，避免「星宠小店」首次选择弹层挡住整页截图
await page.evaluateOnNewDocument(() => {
  try {
    localStorage.setItem("pet:id", "tuantuan");
  } catch {}
});
const errs = [];
page.on("pageerror", (e) => errs.push("pageerror: " + e.message));
page.on("console", (m) => {
  if (m.type() === "error" && !/400|Failed to load resource/.test(m.text())) errs.push("console: " + m.text().slice(0, 120));
});

const routes = [
  ["home", "/"],
  ["arcade", "/arcade"],
  ["create", "/create"],
  ["vocab", "/vocab"],
  ["papers", "/papers"],
  ["leaderboard", "/leaderboard"],
  ["mistakes", "/mistakes"],
  ["favorites", "/favorites"],
  ["profile", "/profile"],
  ["solve-photo", "/solve/photo"],
];
const report = [];
for (const [name, p] of routes) {
  errs.length = 0;
  await page.goto(BASE + p, { waitUntil: "networkidle2", timeout: 45000 });
  await sleep(1200);
  const info = await page.evaluate(() => {
    const skin = [...document.querySelectorAll(".arcade-skin,.create-skin,.vocab-skin,.ds-skin")]
      .map((e) => e.className.split(/\s+/).find((c) => /-skin$/.test(c)))
      .filter(Boolean);
    return {
      url: location.pathname,
      title: document.title,
      h1: (document.querySelector("h1")?.textContent || "").replace(/\s+/g, " ").trim().slice(0, 40),
      skin: [...new Set(skin)],
      textLen: document.body.innerText.replace(/\s+/g, "").length,
      cover: !!document.querySelector("[data-pixel-progress]"),
    };
  });
  await page.screenshot({ path: path.join(OUT, name + ".png") });
  report.push({ name, ...info, errs: [...errs] });
}
console.log(JSON.stringify(report, null, 1));
await browser.close();
await prisma.$disconnect();
