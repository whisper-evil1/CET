/**
 * 冷启动窗口内 RSC 请求的真实行为验证。
 *
 * 上一个版本失败在测序：先起服务、再另起进程轮询，等第二个进程连上时
 * phase 已经 ready —— 冷启动分支一次都没被走到，测到的是「正常转发」，
 * 拿这个结果去证明「修复有效」是假的。
 *
 * 这里把两件事放进同一个进程：先 spawn server.cjs，再**立刻**开轮询。
 * 只要抓到 phase !== "ready" 就马上发 RSC 请求，并记录它最终落在哪个分支。
 */
import { spawn } from "node:child_process";
import fs from "node:fs";

const PORT = 4020;
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 让这次启动一定重建：清掉随包指纹与 BUILD_ID，restoreBundle 解出来的
// 包里那份指纹也会被 needsBuild 重新比对，至少能拖出数秒窗口。
fs.writeFileSync("prod-artifacts/BUILD_STAMP", "");
try {
  fs.rmSync("prod-artifacts/BUILD_ID", { force: true });
} catch {}

const child = spawn(process.execPath, ["server.cjs"], {
  env: { ...process.env, PORT: String(PORT) },
  stdio: ["ignore", "pipe", "pipe"],
});
let log = "";
child.stdout.on("data", (d) => (log += d));
child.stderr.on("data", (d) => (log += d));

// 立刻轮询，间隔压到 25ms，尽量抓早期状态
let hitPhase = null;
for (let i = 0; i < 600; i++) {
  try {
    const r = await fetch(BASE + "/__boot", { signal: AbortSignal.timeout(300) });
    const j = await r.json();
    if (j.phase !== "ready") {
      hitPhase = j.phase;
      console.log(`抓到未就绪窗口：phase=${j.phase} elapsed=${j.elapsedSec}s`);
      break;
    }
    // 已经 ready 说明这次没窗口，不用再等
    console.log(`服务已 ready（elapsed=${j.elapsedSec}s），本次未能构造窗口`);
    break;
  } catch {}
  await sleep(25);
}

if (!hitPhase) {
  child.kill();
  console.log("\n结论：没抓到窗口，本次不构成有效验证（不能算通过）");
  process.exit(2);
}

// 窗口内发真 RSC 请求
const t0 = Date.now();
const res = await fetch(BASE + "/vocab", {
  headers: { rsc: "1", accept: "text/x-component" },
  signal: AbortSignal.timeout(30000),
});
const body = await res.text();
const ms = Date.now() - t0;
const ct = res.headers.get("content-type") || "";

console.log(`\nRSC 请求：status=${res.status}  耗时 ${ms}ms（跨过了冷启动）`);
console.log(`  content-type = ${ct}`);
console.log(`  x-boot-state = ${res.headers.get("x-boot-state")}`);
console.log(`  retry-after  = ${res.headers.get("retry-after")}`);
console.log(`  body 前 70 字 = ${JSON.stringify(body.slice(0, 70))}`);

const isHtml = ct.includes("text/html");
const isComponent = ct.includes("text/x-component");
console.log("\n判定：");
if (isHtml) {
  console.log("  ✗ 返回了 HTML —— 客户端会退化成整页导航，正是截图里那一屏");
} else if (res.status === 200 && isComponent) {
  console.log(`  ✓ 未返回 HTML，且在等待 ${ms}ms 后拿到了真正的 RSC 分片载荷`);
  console.log("    → 用户点一下只会稍慢，落点仍是目标页，不会看到引导页");
} else if (res.status === 503) {
  console.log("  ✓ 未返回 HTML，超时兜底给 503 + x-boot-state，前端可识别");
} else {
  console.log(`  ? 非预期：status=${res.status} ct=${ct}`);
}

try {
  child.kill();
} catch {}
console.log("\n--- 服务日志 ---");
console.log(log.trim());