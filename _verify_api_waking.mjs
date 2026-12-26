/**
 * 验证：服务未就绪时 /api/* 返回 JSON 503（而不是引导页 HTML）。
 * 做法：清掉 BUILD_ID / BUILD_STAMP 触发一次真实冷构建，在未就绪窗口打接口。
 */
import { spawn } from "node:child_process";
import fs from "node:fs";

const PORT = 4070;
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ID_FILE = "prod-artifacts/BUILD_ID";
const STAMP_FILE = "prod-artifacts/BUILD_STAMP";
const idBackup = fs.existsSync(ID_FILE) ? fs.readFileSync(ID_FILE) : null;
const stampBackup = fs.existsSync(STAMP_FILE) ? fs.readFileSync(STAMP_FILE) : null;

fs.rmSync(ID_FILE, { force: true });
fs.rmSync(STAMP_FILE, { force: true });

const child = spawn(process.execPath, ["server.cjs"], {
  env: { ...process.env, PORT: String(PORT) },
  stdio: ["ignore", "pipe", "pipe"],
});
let log = "";
child.stdout.on("data", (d) => (log += d));
child.stderr.on("data", (d) => (log += d));

let hit = null;
let results = [];
try {
  for (let i = 0; i < 3000; i++) {
    try {
      const r = await fetch(BASE + "/__boot", { signal: AbortSignal.timeout(400) });
      const j = await r.json();
      if (j.phase !== "ready") {
        hit = j;
        console.log(`抓到未就绪窗口：phase=${j.phase} elapsed=${j.elapsedSec}s`);
        break;
      }
      if (i > 20) break; // 已经 ready，没抓到窗口
    } catch {}
    await sleep(25);
  }

  if (!hit) {
    console.log("未抓到未就绪窗口（构建太快或没触发），不能算通过");
    results.push({ name: "抓窗口", pass: false });
  } else {
    // GET 接口
    const r1 = await fetch(BASE + "/api/papers");
    const t1 = r1.headers.get("content-type") || "";
    const b1 = await r1.text();
    let j1 = null;
    try { j1 = JSON.parse(b1); } catch {}
    const p1 = r1.status === 503 && /application\/json/.test(t1) && j1 && j1.code === 503;
    results.push({ name: "GET /api/papers → JSON 503", pass: !!p1 });
    console.log(`GET /api/papers -> ${r1.status} ${t1} x-boot=${r1.headers.get("x-boot-state")} body=${b1.slice(0, 80)}`);

    // POST 接口
    const r2 = await fetch(BASE + "/api/vocab", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    const t2 = r2.headers.get("content-type") || "";
    const b2 = await r2.text();
    let j2 = null;
    try { j2 = JSON.parse(b2); } catch {}
    const p2 = r2.status === 503 && /application\/json/.test(t2) && j2 && j2.code === 503;
    results.push({ name: "POST /api/vocab → JSON 503", pass: !!p2 });
    console.log(`POST /api/vocab -> ${r2.status} ${t2} body=${b2.slice(0, 80)}`);

    // 非 /api 文档请求在这期间仍应拿到引导页（200 HTML）
    // 这里要按真实浏览器文档导航发：带 Accept: text/html（或 sec-fetch-dest: document），
    // 否则未就绪分流会把它当普通 GET 挂起到就绪，测不到引导页分支
    const r3 = await fetch(BASE + "/", {
      headers: { accept: "text/html,application/xhtml+xml", "sec-fetch-dest": "document" },
    });
    const t3 = r3.headers.get("content-type") || "";
    const b3 = await r3.text();
    const p3 = r3.status === 200 && /text\/html/.test(t3) && /正在启动\s*·\s*阅栈 AI/.test(b3);
    results.push({ name: "文档请求 → 引导页 HTML", pass: !!p3 });
    console.log(`GET / -> ${r3.status} ${t3} bootPage=${p3}`);
  }

  // 等冷构建结束（验证重建后服务仍正常）
  for (let i = 0; i < 7200; i++) {
    try {
      const r = await fetch(BASE + "/__boot", { signal: AbortSignal.timeout(500) });
      const j = await r.json();
      if (j.ready) { console.log(`重-built 完成，elapsed=${j.elapsedSec}s`); break; }
      if (j.phase === "error") { console.log("冷构建失败:", j.error, j.detail?.slice(0, 300)); break; }
    } catch {}
    await sleep(100);
  }
  const r4 = await fetch(BASE + "/api/papers");
  const t4 = r4.headers.get("content-type") || "";
  console.log(`就绪后 GET /api/papers -> ${r4.status} ${t4}`);
  results.push({ name: "就绪后接口恢复", pass: r4.status !== 503 && /application\/json/.test(t4) });
} catch (e) {
  console.log("测试异常:", e?.message || e);
  results.push({ name: "未捕获异常", pass: false });
} finally {
  try { child.kill(); } catch {}
  // 若进程没能自己重建出 BUILD_ID，恢复原状
  if (!fs.existsSync(ID_FILE) && idBackup) fs.writeFileSync(ID_FILE, idBackup);
  if (!fs.existsSync(STAMP_FILE) && stampBackup) fs.writeFileSync(STAMP_FILE, stampBackup);
}

console.log("\n===== 结论 =====");
for (const r of results) console.log(r.pass ? "PASS" : "FAIL", r.name);
const ok = results.length > 0 && results.every((r) => r.pass);
console.log(ok ? "ALL PASS" : "HAS FAIL");
process.exit(ok ? 0 : 1);
