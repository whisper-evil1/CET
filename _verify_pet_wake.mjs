/**
 * 宠物图片「久置后变成裂图」修复验收（本地）。
 *
 * 线上复现（2026-12-26）：页面开着 75 秒不操作 → 宠物到点切睡姿 → 换 sleep 帧图时
 * 请求正好撞上容器冷启动，server.cjs 未就绪阶段对所有非 RSC 请求回 200 HTML 引导页，
 * 浏览器按图片解码失败 → <img> 裂图（naturalWidth=0），重试与回退也都拿到 HTML，
 * 用户看到的就是「不操作一段时间，宠物变成一张裂图」。
 *
 * 本脚本两段：
 *   S. 服务端冷启动分流：真起一个 server.cjs，在未就绪阶段并发打 图片 / 文档 / RSC，
 *      断言图片与 RSC 绝不再拿到 200 HTML（等就绪后转发真图，或 503 + retry-after），
 *      文档导航仍拿引导页。
 *   B. 浏览器端宠物图容错（本地 3210 服务）：拦截宠物图请求，前几次回 503 模拟
 *      「冷启动未就绪」；断言宠物 <img> 全程不出现裂图（有 src 且 complete 但 naturalWidth=0），
 *      退避重试后正常显示；75 秒切睡姿时同样先失败两次，期间保持待机图、最终切到睡姿图；
 *      面板头像/消息头像也不再裂。
 *
 * 用法：node _verify_pet_wake.mjs   （先起本地 3210 服务；BASE 可覆盖）
 */
import puppeteer from "puppeteer-core";
import http from "node:http";
import path from "node:path";
import fs from "node:fs";
import { spawn } from "node:child_process";

const BASE = process.env.BASE ?? "http://127.0.0.1:3210";
const CHROME = process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const OUT = path.join(process.cwd(), "_shots", "pet-check");
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const results = [];
const check = (name, pass, detail = "") => {
  results.push({ name, pass: !!pass });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail !== "" ? " — " + detail : ""}`);
};

/* ============================ S. 服务端冷启动分流 ============================ */

function rawGet(port, urlPath, headers) {
  return new Promise((resolve) => {
    const req = http.request(
      { host: "127.0.0.1", port, path: urlPath, method: "GET", headers, timeout: 15000 },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const body = Buffer.concat(chunks);
          resolve({
            status: res.statusCode,
            ct: String(res.headers["content-type"] || ""),
            bootState: String(res.headers["x-boot-state"] || ""),
            body,
          });
        });
      },
    );
    req.on("error", (e) => resolve({ error: e.message }));
    req.on("timeout", () => {
      req.destroy(new Error("timeout"));
    });
    req.end();
  });
}

async function testServerBoot() {
  const PORT = 3291;
  const child = spawn(process.execPath, ["server.cjs"], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(PORT) },
    stdio: "ignore",
  });
  try {
    const probes = [];
    let phase = "boot";
    const bootStart = Date.now();
    // 等端口起来（listen 在 bootstrap 之前，所以第一口气连上时 phase 多半还不是 ready）
    for (let i = 0; i < 100; i++) {
      const r = await rawGet(PORT, "/__boot", {});
      if (r && !r.error) break;
      await sleep(30);
    }
    let bootSeen = false;
    let firstDocBoot = null;
    // 在冷启动窗口里持续打四类请求，直到就绪
    while (Date.now() - bootStart < 30000) {
      const b = await rawGet(PORT, "/__boot", {});
      if (b && !b.error) {
        try {
          phase = JSON.parse(b.body.toString("utf8")).phase;
        } catch {
          /* ignore */
        }
      }
      if (phase === "ready") break;
      bootSeen = true;
      const jobs = [
        {
          kind: "img-modern",
          path: "/pet/tuantuan/sleep-0.webp",
          headers: { "sec-fetch-dest": "image", accept: "image/avif,image/webp,image/*,*/*;q=0.8" },
        },
        {
          kind: "img-legacy",
          path: "/pet/tuantuan/sleep-0.webp",
          headers: { accept: "image/webp,image/*,*/*;q=0.8" },
        },
        {
          kind: "doc",
          path: "/login",
          headers: { "sec-fetch-dest": "document", accept: "text/html,application/xhtml+xml" },
        },
        {
          kind: "rsc",
          path: "/login",
          headers: { rsc: "1", accept: "text/x-component" },
        },
      ];
      for (const j of jobs) {
        rawGet(PORT, j.path, j.headers).then((r) => {
          if (r && !r.error) probes.push({ ...j, ...r, phaseAtSend: phase });
        });
      }
      await sleep(50);
    }
    // 给最后一次收尾
    await sleep(1200);

    const imgProbes = probes.filter((p) => p.kind.startsWith("img"));
    const rscProbes = probes.filter((p) => p.kind === "rsc");
    const docProbes = probes.filter((p) => p.kind === "doc");
    const isHtml200 = (p) => p.status === 200 && p.ct.includes("text/html");
    const htmlText = (p) => p.body.toString("utf8").slice(0, 400);

    check(
      "S1 探测确实落在冷启动窗口（未就绪阶段有应答）",
      bootSeen && probes.some((p) => p.phaseAtSend !== "ready"),
      `bootSeen=${bootSeen} probes=${probes.length} notReady=${probes.filter((p) => p.phaseAtSend !== "ready").length}`,
    );
    const badImg = imgProbes.filter(isHtml200);
    check(
      "S2 冷启动时图片请求不再拿到 200 HTML（等就绪转发真图或 503 重试）",
      imgProbes.length > 0 && badImg.length === 0,
      `img=${imgProbes.length} bad=${badImg.length} ${imgProbes.slice(0, 3).map((p) => `${p.kind}:${p.status}:${p.ct.split(";")[0]}`).join(" | ")}`,
    );
    const imgOk = imgProbes.filter((p) => p.status === 200 && p.ct.includes("image/webp"));
    const img503 = imgProbes.filter((p) => p.status === 503 && p.bootState === "waking");
    check(
      "S3 图片请求结果是真图（200 image/webp）或 503 waking（可重试）",
      imgOk.length + img503.length === imgProbes.length && imgOk.length > 0,
      `webp=${imgOk.length} 503=${img503.length}`,
    );
    firstDocBoot = docProbes.find((p) => p.phaseAtSend !== "ready");
    check(
      "S4 文档导航在冷启动时仍收到引导页（不被挂起/不 503）",
      !!firstDocBoot && firstDocBoot.status === 200 && firstDocBoot.ct.includes("text/html") && /正在启动|启动/.test(htmlText(firstDocBoot)),
      firstDocBoot ? `${firstDocBoot.status} ${firstDocBoot.ct.split(";")[0]} body=${htmlText(firstDocBoot).replace(/\s+/g, " ").slice(0, 40)}` : "none",
    );
    const badRsc = rscProbes.filter((p) => isHtml200(p) && /正在启动/.test(htmlText(p)));
    check(
      "S5 RSC 请求在冷启动时不再拿到引导页 HTML",
      badRsc.length === 0,
      `rsc=${rscProbes.length} bad=${badRsc.length}`,
    );
  } finally {
    try {
      child.kill();
    } catch {
      /* ignore */
    }
    await sleep(300);
  }
}

await testServerBoot();

/* ============================ B. 浏览器端宠物图容错 ============================ */

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-background-timer-throttling"],
  defaultViewport: { width: 1280, height: 860 },
});

try {
  const page = await browser.newPage();
  await page.setRequestInterception(true);

  // 宠物图前几次请求强行回 503（模拟服务端冷启动未就绪）；之后放行
  let imgFailBudget = 4;
  let sleepFailBudget = 0;
  let failedImg = 0;
  page.on("request", (req) => {
    const u = req.url();
    if (!u.includes("/pet/")) {
      req.continue().catch(() => {});
      return;
    }
    const isSleep = u.includes("/sleep-0.webp");
    if (isSleep && sleepFailBudget > 0) {
      sleepFailBudget--;
      failedImg++;
      req.respond({ status: 503, contentType: "text/plain; charset=utf-8", headers: { "retry-after": "1" }, body: "warming" }).catch(() => {});
      return;
    }
    if (!isSleep && imgFailBudget > 0) {
      imgFailBudget--;
      failedImg++;
      req
        .respond({
          status: 200,
          contentType: "text/html; charset=utf-8",
          body: "<!DOCTYPE html><html><title>正在启动 · 阅栈 AI</title><body>boot</body></html>",
        })
        .catch(() => {});
      return;
    }
    req.continue().catch(() => {});
  });

  // 页面内装一个采样器：每 60ms 记录宠物图是否裂图（有 src、complete、naturalWidth=0）
  const installMonitor = () =>
    page.evaluate(() => {
      window.__petBroken = [];
      window.__petSamples = [];
      const tick = () => {
        const img = document.querySelector("img.pet-figure-img");
        const panelImgs = [...document.querySelectorAll(".pet-panel img")];
        const all = [img, ...panelImgs].filter(Boolean);
        for (const el of all) {
          const src = el.getAttribute("src") || "";
          if (src && el.complete && el.naturalWidth === 0) {
            window.__petBroken.push({ src, t: Date.now() });
          }
        }
        if (img) {
          window.__petSamples.push({
            src: img.getAttribute("src") || "",
            natural: img.naturalWidth,
            complete: img.complete,
          });
        }
      };
      window.__petTimer = setInterval(tick, 60);
    });

  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await installMonitor();
  // 关掉新访客的星宠小店（若弹了）
  await page.waitForSelector(".pet-shop, .pet-figure-img", { timeout: 15000 }).catch(() => {});
  if (await page.$(".pet-shop")) {
    await page.click(".pet-shop-close").catch(() => {});
    await sleep(300);
  }
  // 首次加载：前几次宠物图被故意打断，最终必须靠重试正常显示
  const loaded = await page
    .waitForFunction(
      () => {
        const img = document.querySelector("img.pet-figure-img");
        return !!img && img.getAttribute("src") && img.complete && img.naturalWidth > 0;
      },
      { timeout: 20000 },
    )
    .then(() => true)
    .catch(() => false);
  const st1 = await page.evaluate(() => {
    const img = document.querySelector("img.pet-figure-img");
    return {
      loaded: !!img && img.complete && img.naturalWidth > 0,
      natural: img ? `${img.naturalWidth}x${img.naturalHeight}` : "",
      src: img?.getAttribute("src") ?? "",
      broken: window.__petBroken.length,
      failed: 0,
    };
  });
  check("B1 宠物图遭遇 200 HTML/503 打断后，靠重试正常显示（非裂图）", loaded && st1.natural === "240x211", JSON.stringify({ ...st1, interceptedFail: failedImg }));
  check("B2 首次加载全程未出现裂图态（有 src 但 naturalWidth=0）", st1.broken === 0, `broken=${st1.broken}`);
  check("B3 测试确实打断了图片请求", failedImg >= 2, `failed=${failedImg}`);

  // 打开面板：头像图同样走 PetImg（期间再加一次失败预算，验证面板头像也能恢复）
  imgFailBudget = 0; // 头像图与主图同 URL，靠文档图片缓存命中；不额外打断，避免误伤
  await page.click(".pet-figure");
  await page.waitForSelector(".pet-panel", { timeout: 6000 }).catch(() => {});
  const avatarOk = await page
    .waitForFunction(
      () => {
        const imgs = [...document.querySelectorAll(".pet-panel img")];
        return imgs.length >= 2 && imgs.every((i) => i.getAttribute("src") && i.complete && i.naturalWidth > 0);
      },
      { timeout: 8000 },
    )
    .then(() => true)
    .catch(() => false);
  const av = await page.evaluate(() =>
    [...document.querySelectorAll(".pet-panel img")].map((i) => ({
      src: i.getAttribute("src"),
      natural: `${i.naturalWidth}x${i.naturalHeight}`,
      ok: !!i.getAttribute("src") && i.complete && i.naturalWidth > 0,
    })),
  );
  check("B4 面板头像图全部正常加载", avatarOk, JSON.stringify(av).slice(0, 200));

  // 收起面板，等 75s 闲置切睡姿：期间把 sleep 图的前两次请求打断，验证旧图保持 + 重试后切到睡姿
  await page.click(".pet-head-actions .pet-icon-btn:last-child").catch(() => {});
  await sleep(400);
  sleepFailBudget = 2;
  const beforeSleepFails = failedImg;
  const switched = await page
    .waitForFunction(
      () => {
        const img = document.querySelector("img.pet-figure-img");
        const cls = document.querySelector(".pet-figure")?.className || "";
        return !!img && /sleep-0\.webp/.test(img.getAttribute("src") || "") && img.complete && img.naturalWidth > 0 && /is-sleep/.test(cls);
      },
      { timeout: 95000 },
    )
    .then(() => true)
    .catch(() => false);
  const st2 = await page.evaluate(() => {
    const img = document.querySelector("img.pet-figure-img");
    const samples = window.__petSamples;
    const sleepIdx = samples.findIndex((s) => /sleep-0\.webp/.test(s.src));
    const before = sleepIdx > 0 ? samples.slice(0, sleepIdx) : samples;
    const lastBefore = before[before.length - 1] || null;
    return {
      src: img?.getAttribute("src") ?? "",
      natural: img ? `${img.naturalWidth}x${img.naturalHeight}` : "",
      cls: document.querySelector(".pet-figure")?.className ?? "",
      broken: window.__petBroken.length,
      sampleCount: samples.length,
      lastIdleSample: lastBefore,
    };
  });
  check("B5 闲置 75s 后切到睡姿图且加载成功", switched && st2.natural === "240x211", JSON.stringify({ src: st2.src, natural: st2.natural, cls: st2.cls }));
  check("B6 睡姿图请求被打断期间仍保持上一张待机图（未变裂图）", !!st2.lastIdleSample && st2.lastIdleSample.natural === 240, JSON.stringify(st2.lastIdleSample));
  check("B7 整个闲置切姿态过程未出现任何裂图态", st2.broken === 0, `broken=${st2.broken} samples=${st2.sampleCount}`);
  check("B8 睡姿图确实被打断后靠重试恢复", failedImg - beforeSleepFails >= 2, `sleepFailed=${failedImg - beforeSleepFails}`);

  await page.screenshot({ path: path.join(OUT, "wake-fix-sleep-1280.png") });
} finally {
  await browser.close();
}

const passed = results.filter((r) => r.pass).length;
console.log(`\n== ${passed}/${results.length} PASS ==`);
process.exit(passed === results.length ? 0 : 1);
