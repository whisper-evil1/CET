#!/usr/bin/env node
/**
 * RAG 检索评测（golden set）。
 *
 * 用 13 条自然语言问题（学生对真题考点的真实问法）测 /api/ai/knowledge：
 * 看期望的真题解析是否进 top4 / 排第几 / MRR，以及平均耗时。
 * 另有 4 条负样本：共享词汇但不该命中的卷子，验证 cross-encoder 重排
 * 不把无关卷硬拉进 top2（重排精排误伤的回归闸）。
 * 用法：先起本地服务，然后 node scripts/eval-rag.mjs
 *   BASE_URL 默认 http://127.0.0.1:3630；TOKEN 可用 dev-session 生成（默认 user-demo）
 */
import { execFileSync } from "node:child_process";

const BASE = (process.env.BASE_URL || "http://127.0.0.1:3630").replace(/\/+$/, "");
const token =
  process.env.TOKEN ||
  execFileSync("node", ["scripts/dev-session.mjs", "user-demo"], { encoding: "utf8" }).trim();

const GOLDEN = [
  { q: "富裕家庭能买辅导 批评者认为这把尺子量的是什么", expect: "cet4-2021-06-s1-q-43-2" },
  { q: "领养宣传为什么效果有限 特定品种和小型幼犬的需求", expect: "cet4-2021-06-s2-q-52-4" },
  { q: "低分会被顾客看到 厂商为什么重新设计电池", expect: "cet4-2021-06-s3-q-39-2" },
  { q: "不同州规则 a patchwork of rules 厂商为什么反对", expect: "cet4-2021-06-s3-q-41-2" },
  { q: "咖啡渣又湿又重 处理厂为什么靠近供应方", expect: "cet4-2021-12-s1-q-30-1" },
  { q: "日间照料中心关闭 转介给园艺俱乐部 掩盖了削减", expect: "cet4-2021-12-s1-q-54-4" },
  { q: "远程问诊为什么增加了医生总工作量", expect: "cet4-2021-12-s3-q-41-2" },
  { q: "为什么保护区网络比单一孤立保护区表现更好", expect: "cet4-2021-12-s3-q-48-3" },
  { q: "信用容易赚却难花出去 开口求助比帮助别人更难", expect: "cet4-2021-12-s3-q-54-4" },
  { q: "为什么低价退货商品会被销毁", expect: "cet4-2022-06-s1-q-47-3" },
  { q: "再生农业头两三年为什么更差", expect: "cet4-2022-06-s2-q-48-3" },
  { q: "资深巡护员被授予决定权 为什么比政策文件更重要", expect: "cet4-2022-06-s3-q-44-2" },
  { q: "低碳钢市场 消费者是否愿意多付车款 仍不确定", expect: "cet4-2022-06-s3-q-49-3" },
];

/**
 * 负样本：查询与某卷共享词汇，但语义无关。断言该卷不进 top2 ——
 * cross-encoder 重排若把「词对上了、意思对不上」的卷拉上来，这里会拦住。
 */
const NEGATIVE = [
  { q: "电池评分 顾客看到 重新设计", notExpect: "cet4-2021-12-s1-q-30-1" }, // 咖啡渣那篇
  { q: "咖啡渣 湿 重 供应方", notExpect: "cet4-2021-06-s3-q-39-2" }, // 电池那篇
  { q: "领养 幼犬 宣传 需求", notExpect: "cet4-2022-06-s2-q-48-3" }, // 再生农业那篇
  { q: "再生农业 头两三年 更差", notExpect: "cet4-2021-06-s2-q-52-4" }, // 领养那篇
];

async function query(q) {
  const url = `${BASE}/api/ai/knowledge?q=${encodeURIComponent(q)}&topK=4`;
  const started = Date.now();
  const res = await fetch(url, {
    headers: { Cookie: `authjs.session-token=${token}` },
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json || json.code !== 0) {
    throw new Error(`HTTP ${res.status}: ${json?.message ?? "bad response"}`);
  }
  return { refs: json.data.refs, rag: json.data.rag, ms: Date.now() - started, serverMs: json.data.ms };
}

let hits1 = 0;
let hits3 = 0;
let mrrSum = 0;
let totalMs = 0;
let quoteHits = 0;
let ragInfo = null;
let failed = 0;

for (const c of GOLDEN) {
  try {
    const { refs, rag, ms } = await query(c.q);
    ragInfo = rag;
    totalMs += ms;
    const rank = refs.findIndex((r) => r.id === c.expect);
    if (rank === 0) hits1++;
    if (rank >= 0 && rank < 3) hits3++;
    if (rank >= 0) {
      mrrSum += 1 / (rank + 1);
      const hit = refs[rank];
      if (hit.quote && hit.quote.length >= 8) quoteHits++;
    }
    const top = refs[0];
    console.log(
      `${rank === 0 ? "PASS" : rank > 0 ? "WARN" : "FAIL"}  rank=${rank >= 0 ? rank + 1 : "-"}  ${ms}ms  「${c.q}」  → ${
        top ? `${top.title} (${top.score})` : "(无命中)"
      }${rank >= 0 && refs[rank]?.quote ? "  有原文" : ""}`,
    );
    if (rank < 0) failed++;
  } catch (e) {
    failed++;
    console.log(`ERROR 「${c.q}」: ${e.message}`);
  }
}

/* ---- 负样本：无关卷不得进 top2（重排精排回归闸） ---- */
let negPass = 0;
for (const c of NEGATIVE) {
  try {
    const { refs } = await query(c.q);
    const badRank = refs.findIndex((r) => r.id === c.notExpect);
    const ok = badRank < 0 || badRank >= 2;
    if (ok) negPass++;
    console.log(
      `${ok ? "PASS" : "FAIL"}  neg  「${c.q}」  无关卷排 ${badRank < 0 ? "未进榜" : `第${badRank + 1}`}（要求不进 top2）`,
    );
    if (!ok) failed++;
  } catch (e) {
    failed++;
    console.log(`ERROR neg 「${c.q}」: ${e.message}`);
  }
}

const n = GOLDEN.length;
const mrr = mrrSum / n;
const quoteRate = quoteHits / n;
console.log("");
console.log(
  `语料：${ragInfo?.docs ?? "?"} 题 / ${ragInfo?.papers ?? "?"} 套 · 模式 ${ragInfo?.mode ?? "?"} · 向量 ${ragInfo?.vectors ?? 0} · 平均耗时 ${(totalMs / n).toFixed(0)}ms`,
);
console.log(`Recall@1   = ${hits1}/${n} (${((hits1 / n) * 100).toFixed(1)}%)`);
console.log(`Recall@3   = ${hits3}/${n} (${((hits3 / n) * 100).toFixed(1)}%)`);
console.log(`MRR        = ${mrr.toFixed(3)}`);
console.log(`原文引用率 = ${quoteHits}/${n} (${(quoteRate * 100).toFixed(1)}%)`);
console.log(`负样本拒误拉 = ${negPass}/${NEGATIVE.length}`);
const ok =
  hits3 / n >= 0.9 &&
  hits1 / n >= 0.7 &&
  mrr >= 0.8 &&
  quoteRate >= 0.8 &&
  negPass === NEGATIVE.length &&
  failed === 0;
console.log(ok ? "\n==== RAG 评测 PASS ====" : "\n==== RAG 评测未达标 ====");
process.exit(ok ? 0 : 1);
