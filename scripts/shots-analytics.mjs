#!/usr/bin/env node
/** 数据分析页截图（本地 3630，交付目检） */
import puppeteer from "puppeteer-core";
import fs from "node:fs";
import { encode } from "next-auth/jwt";
import path from "node:path";

const BASE = "http://127.0.0.1:3630";
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function readEnv(key) {
  const file = path.join(process.cwd(), ".env");
  if (!fs.existsSync(file)) return "";
  const line = fs.readFileSync(file, "utf8").split(/\r?\n/).find((l) => l.startsWith(`${key}=`));
  return line ? line.slice(key.length + 1).trim().replace(/^["']|["']$/g, "") : "";
}

const secret = readEnv("AUTH_SECRET") || "dev-only-secret-change-me";
const adminId = process.env.ADMIN_ID ?? "cmxa43bqm0000mlbs9vqzii60";
const demoId = process.env.DEMO_ID ?? "user-demo";

async function tokenFor(uid, email, name) {
  return encode({
    token: { uid, sub: uid, name, email },
    secret,
    salt: "authjs.session-token",
    maxAge: 60 * 60 * 24 * 7,
  });
}

fs.mkdirSync("shots", { recursive: true });

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ["--no-sandbox", "--hide-scrollbars"],
});

async function shoot(label, url, token) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 1.5 });
  await page.setCookie({ name: "authjs.session-token", value: token, domain: "127.0.0.1", path: "/" });
  await page.goto(url, { waitUntil: "networkidle2", timeout: 60000 });
  await sleep(1800);
  await page.evaluate(() => {
    for (const sel of ["[data-pet]", ".pet-fab", "[aria-label*='宠物']", "[aria-label*='星宠']"]) {
      document.querySelectorAll(sel).forEach((el) => el.remove());
    }
  });
  await sleep(300);
  await page.screenshot({ path: `shots/${label}.png` });
  await page.screenshot({ path: `shots/${label}-full.png`, fullPage: true });
  await page.close();
  console.log("shot", label);
}

const adminToken = await tokenFor(adminId, "admin@cet.local", "管理员");
const demoToken = await tokenFor(demoId, "demo@cet.local", "小明");
const aliceToken = await tokenFor("user-alice", "alice@cet.local", "Alice");

await shoot("analytics-admin", `${BASE}/admin/analytics`, adminToken);
await shoot("ai-logs-admin", `${BASE}/admin/ai-logs`, adminToken);
await shoot("demo-profile", `${BASE}/profile`, demoToken);
await shoot("alice-profile", `${BASE}/profile`, aliceToken);
await shoot("demo-vocab-stats", `${BASE}/vocab/stats`, demoToken);

await browser.close();
console.log("done");
