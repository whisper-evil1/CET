/**
 * 验证：server.cjs 在未就绪时，对「RSC 数据请求」也会返回引导页 HTML。
 * 这是 Next 客户端导航退化成整页加载的直接原因。
 */
const BASE = "http://127.0.0.1:4000";

// 1) 普通文档请求
const doc = await fetch(BASE + "/vocab", { headers: { accept: "text/html" } });
const docText = await doc.text();
console.log("文档请求:", doc.status, "content-type:", doc.headers.get("content-type"));
console.log("  命中引导页:", docText.includes("正在把台灯拧亮") || docText.includes("left:") && docText.includes("pct"));

// 2) RSC 数据请求（Next 客户端导航实际发的）
const rsc = await fetch(BASE + "/vocab", {
  headers: {
    RSC: "1",
    "Next-Router-State-Tree": "%5B%22%22%2C%7B%7D%2Cnull%2Cnull%2Ctrue%5D",
    accept: "text/x-component",
  },
});
const rscText = await rsc.text();
console.log("RSC 请求:", rsc.status, "content-type:", rsc.headers.get("content-type"));
console.log("  是否 HTML 引导页:", rscText.trimStart().startsWith("<!DOCTYPE") || rscText.includes("正在把台灯拧亮"));
console.log("  首 80 字:", JSON.stringify(rscText.slice(0, 80)));

// 3) 预取请求
const pref = await fetch(BASE + "/vocab", {
  headers: { RSC: "1", "Next-Router-Prefetch": "1", accept: "text/x-component" },
});
const prefText = await pref.text();
console.log("预取请求:", pref.status, "是否 HTML:", prefText.trimStart().startsWith("<!DOCTYPE"));