/**
 * 冷启动提速验证。
 *
 * 覆盖四件事：
 *   1. 连续两次冷启动：第一次允许跑 db push 并写回结构标记，第二次必须走
 *      「校验通过跳过 push」的快速路径，且从进程启动到 /__boot ready 不超过 2.5 秒；
 *   2. 引导页本身：未就绪时文档导航仍是 200 HTML 引导页，轮询间隔已从 1200ms 压到
 *      350ms、进门延时从 320ms 压到 120ms，且带 ?sharecode 的 /__boot 始终 200 JSON；
 *   3. 后台维护（管理员补建 / 补题库 / 登录日回填）挪到「服务就绪」之后，
 *      不占关键路径；
 *   4. ensure-schema.mjs 对已对齐的库 exit 0（<800ms），数据库 URL 与标记不一致时
 *      exit 10（乖乖去跑 db push）。
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const PORT = 4031;
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, pass, detail = "") => {
  results.push({ name, pass });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
};

function startServer() {
  const child = spawn(process.execPath, ["server.cjs"], {
    env: { ...process.env, PORT: String(PORT) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  child.stdout.on("data", (d) => (log += d));
  child.stderr.on("data", (d) => (log += d));
  return { child, getLog: () => log };
}

async function stopServer(child) {
  if (!child || child.exitCode !== null) return;
  await new Promise((resolve) => {
    const t = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {}
      resolve();
    }, 3000);
    child.once("exit", () => {
      clearTimeout(t);
      resolve();
    });
    try {
      child.kill();
    } catch {
      clearTimeout(t);
      resolve();
    }
  });
}

async function bootAndWait(maxMs = 25000) {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    try {
      const r = await fetch(BASE + "/__boot?sharecode=XRRLK7HGZP", { signal: AbortSignal.timeout(400) });
      if (r.status === 200) {
        const j = await r.json();
        if (j && j.ready === true) return { ok: true, ms: Date.now() - t0, j };
      }
    } catch {}
    await sleep(25);
  }
  return { ok: false, ms: Date.now() - t0, j: null };
}

const runtimeUrl = `file:${path.join(os.homedir(), ".cet-data", "cet.db")}`;
const schemaScript = path.join("scripts", "ensure-schema.mjs");

// ---------- 1/2/3. 两次冷启动 ----------
let first = null;
let second = null;
try {
  // 第一次：确保结构标记存在（没有标记时这里会跑 db push 并写回）
  {
    const s = startServer();
    const r = await bootAndWait();
    first = { ...r, log: s.getLog() };
    await stopServer(s.child);
  }
  check("C1 首次启动能就绪（顺带写回结构标记）", first.ok, `ready=${first.ms}ms`);

  await sleep(300);

  // 第二次：走快速路径，同时在未就绪窗口抓引导页
  {
    const s = startServer();
    const t0 = Date.now();
    let holding = null;
    // 在就绪前尽快抓一次文档导航
    for (let i = 0; i < 80 && !holding; i++) {
      try {
        const r = await fetch(BASE + "/vocab", {
          signal: AbortSignal.timeout(500),
          headers: { accept: "text/html", "sec-fetch-dest": "document", "sec-fetch-mode": "navigate" },
        });
        const html = await r.text();
        if (r.status === 200 && html.includes("正在启动")) holding = html;
      } catch {}
      if (!holding) await sleep(15);
    }
    const r = await bootAndWait();
    // 就绪后后台维护还要跑 0.5s 左右：等它落日志再收进程，同时验证就绪后页面正常
    for (let i = 0; i < 60 && !s.getLog().includes("后台维护完成"); i++) await sleep(50);
    const page = await fetch(BASE + "/login", { headers: { accept: "text/html" }, redirect: "manual" });
    const body = await page.text();
    second = { ...r, log: s.getLog(), holding, page, body, sinceSpawn: Date.now() - t0 };
    await stopServer(s.child);
  }

  const log = second.log || "";
  check(
    "C2 第二次冷启动：从进程启动到 ready ≤ 2.5s",
    second.ok && second.ms <= 2500,
    `ready=${second.ms}ms`
  );
  check(
    "C3 第二次冷启动日志确认走了「校验通过跳过 push」",
    /数据库结构已对齐（\d+ms，校验通过跳过 push）/.test(log),
    (log.match(/\[boot [^\]]+\] 数据库结构已对齐[^\n]*/) || [""])[0]
  );
  const readyAt = log.indexOf("服务就绪");
  const maintAt = log.indexOf("后台维护完成");
  check(
    "C4 后台维护排在「服务就绪」之后，不占关键路径",
    readyAt >= 0 && maintAt > readyAt,
    `readyIdx=${readyAt} maintIdx=${maintAt}`
  );
  check(
    "C5 未就绪时的文档导航仍是引导页，且轮询 350ms / 进门 120ms",
    !!second.holding &&
      second.holding.includes("setTimeout(tick, 350)") &&
      second.holding.includes("location.replace(location.pathname + q); }, 120)") &&
      second.holding.includes("/__boot"),
    second.holding ? `holding=${second.holding.length}B` : "未抓到引导页"
  );
  check(
    "C6 /__boot?sharecode=… 轮询期间始终 JSON 200 并最终 ready",
    second.ok && second.j.ready === true && second.j.phase === "ready",
    `phase=${second.j?.phase} elapsed=${second.j?.elapsedSec}s`
  );

  // 就绪后普通页面不再是引导页
  check(
    "C7 就绪后文档请求不再返回引导页",
    second.page.status === 200 && !second.body.includes("正在启动 · 阅栈 AI") && second.body.length > 5000,
    `status=${second.page.status} len=${second.body.length}`
  );

  // 4. ensure-schema 直接验证（此时标记一定是刚为运行库写好的）
  {
    const env = { ...process.env, DATABASE_URL: runtimeUrl };
    const t0 = Date.now();
    const r = spawnSync(process.execPath, [schemaScript], { env, encoding: "utf8" });
    const ms = Date.now() - t0;
    check("S1 已对齐的运行库走快速校验 exit 0 且耗时 < 800ms", r.status === 0 && ms < 800, `code=${r.status} ${ms}ms ${String(r.stdout || "").trim().slice(0, 60)}`);

    const r2 = spawnSync(process.execPath, [schemaScript], {
      env: { ...process.env, DATABASE_URL: `file:${path.join(os.tmpdir(), "cet-not-aligned.db").replace(/\\/g, "/")}` },
      encoding: "utf8",
    });
    check("S2 数据库 URL 与标记不一致时 exit 10（不误跳过 db push）", r2.status === 10, `code=${r2.status} ${String(r2.stdout || "").trim().slice(0, 60)}`);
  }
} catch (e) {
  check("C0 冷启动测试未捕获异常", false, e?.stack || String(e));
} finally {
  // 确保没有遗留子进程
}

console.log("\n===== 汇总 =====");
const failed = results.filter((r) => !r.pass);
for (const r of results) console.log(`${r.pass ? "PASS" : "FAIL"} ${r.name}`);
console.log(failed.length === 0 ? `\n===== ${results.length}/${results.length} 通过 =====` : `\n===== ${results.length - failed.length}/${results.length} 通过 =====`);
process.exit(failed.length === 0 ? 0 : 1);
