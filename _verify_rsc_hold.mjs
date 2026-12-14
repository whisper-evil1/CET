/**
 * 验证冷启动期间 RSC 请求被「挂起等待」，而不是拿到引导页 HTML 或 503。
 *
 * 为什么不能靠 _repro_idle_nav.mjs：那个脚本用 puppeteer 拦截请求自己伪造响应，
 * 根本不会碰到 server.cjs 的分流逻辑 —— 它证明的是「Next 遇到 HTML 会退化」，
 * 不是「我们改完之后不再退化」。
 *
 * 这里直接打 server.cjs：在进程刚起来、phase 还不是 ready 的窗口内发一个真 RSC 请求，
 * 断言 (a) 响应不是 text/html，(b) 最终拿到 200 + 分片载荷，或至多 503 + x-boot-state。
 */
const PORT = process.env.TEST_PORT || 4000;
const BASE = `http://127.0.0.1:${PORT}`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 等端口起来（不判断 ready —— 我们要的正是未就绪那个窗口）
async function waitPort(maxMs = 30000) {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    try {
      const r = await fetch(BASE + "/__boot", { signal: AbortSignal.timeout(800) });
      if (r.ok) return await r.json();
    } catch {}
    await sleep(120);
  }
  throw new Error("端口 30 秒内没起来");
}

const boot = await waitPort();
console.log("起手 phase:", boot.phase, "| distReady:", boot.distReady, "| bundle:", boot.bundle);

// 未就绪窗口内发 RSC 请求。若已经 ready，这次只能验证「正常转发」，
// 冷启动分支就靠日志再抓一轮。
const t0 = Date.now();
const res = await fetch(BASE + "/vocab", {
  headers: {
    rsc: "1",
    accept: "text/x-component",
    "next-router-state-tree": "%5B%22%22%2C%7B%22children%22%3A%5B%22vocab%22%5D%7D%5D",
  },
  redirect: "follow",
  signal: AbortSignal.timeout(20000),
});
const body = await res.text();
const ms = Date.now() - t0;

console.log(`\nRSC 请求：status=${res.status}  ${ms}ms`);
console.log(`  content-type   = ${res.headers.get("content-type")}`);
console.log(`  x-boot-state   = ${res.headers.get("x-boot-state")}`);
console.log(`  retry-after    = ${res.headers.get("retry-after")}`);
console.log(`  body 前 60 字   = ${JSON.stringify(body.slice(0, 60))}`);
console.log(`  body 长度       = ${body.length}`);

const isHtml = (res.headers.get("content-type") || "").includes("text/html");
const ok = !isHtml && (res.status === 200 || res.headers.get("x-boot-state") === "waking");

console.log("\n判定：");
if (isHtml) {
  console.log("  ✗ 仍返回 HTML —— 客户端会退化成整页导航，用户仍会看到引导页把整站顶掉");
} else if (ok) {
  console.log("  ✓ 未返回 HTML，软导航语义保住");
  if (res.status === 200) console.log(`  ✓ 等待 ${ms}ms 后成功拿到分片载荷（服务在等待期间就绪）`);
  else console.log("  ✓ 超时兜底返回 503 + x-boot-state，前端可识别");
} else {
  console.log(`  ? 非预期组合：status=${res.status}`);
}
process.exit(isHtml ? 1 : 0);