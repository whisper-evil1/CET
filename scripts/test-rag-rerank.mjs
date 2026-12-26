/**
 * RAG cross-encoder 特征重排纯函数单测（npm run test:rag-rerank）。
 * 不依赖索引 / 网络 / 模型 —— 直接打 crossEncoderScore 与 crossRerank。
 */
import { crossEncoderScore, crossRerank } from "../src/lib/rag.ts";

let failed = 0;
function check(name, cond, detail) {
  if (cond) {
    console.log(`PASS  ${name}`);
  } else {
    failed += 1;
    console.error(`FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

const idf = new Map([
  ["coffee", 3.2],
  ["grounds", 3.5],
  ["wet", 2.8],
  ["heavy", 2.4],
  ["plant", 1.1],
  ["close", 1.2],
  ["supplier", 2.9],
  ["distant", 2.6],
  ["battery", 2.7],
  ["redesign", 3.1],
  ["rating", 1.4],
  ["customer", 1.3],
]);

/** 打分用的文档骨架 */
function doc(over) {
  return {
    paperTitle: "2021年12月 大学英语四级考试（第一套）",
    type: "细节题",
    quote: "",
    hay: "",
    ...over,
  };
}

/* ---- 原文短语命中是最强信号 ---- */
const q = "咖啡渣又湿又重 处理厂为什么靠近供应方";
// 真实场景 hay 是中英混排：中文解析 + 英文原句
const hitDoc = doc({
  hay: "咖啡渣又湿又重，处理厂靠近供应方。coffee grounds are wet and heavy so the processing plant is built close to the supplier",
  quote: "coffee grounds are wet and heavy",
});
const missDoc = doc({
  hay: "电池重新设计是因为低评分被顾客看到。battery redesign was driven by low ratings visible to customers",
  quote: "low ratings",
});
const sHit = crossEncoderScore(q, hitDoc, idf);
const sMiss = crossEncoderScore(q, missDoc, idf);
check("phrase doc scores higher", sHit > sMiss, `hit=${sHit.toFixed(2)} miss=${sMiss.toFixed(2)}`);

/* ---- 稀有词覆盖：命中 supplier（IDF 2.9）比只命中 plant（1.1）值钱 ---- */
const rareDoc = doc({ hay: "the supplier delivers daily", quote: "" });
const commonDoc = doc({ hay: "the plant is a plant", quote: "" });
const sRare = crossEncoderScore("supplier cost", rareDoc, idf);
const sCommon = crossEncoderScore("supplier cost", commonDoc, idf);
check("rare term worth more", sRare > sCommon, `rare=${sRare.toFixed(2)} common=${sCommon.toFixed(2)}`);

/* ---- 词距窗口：查询词挨得近得分高 ---- */
const nearDoc = doc({
  hay: "aaa coffee grounds wet heavy bbb",
  quote: "",
});
const farDoc = doc({
  hay: `coffee ${"x".repeat(600)} grounds wet heavy`,
  quote: "",
});
const sNear = crossEncoderScore("coffee grounds wet heavy", nearDoc, idf);
const sFar = crossEncoderScore("coffee grounds wet heavy", farDoc, idf);
check("proximity matters", sNear > sFar, `near=${sNear.toFixed(2)} far=${sFar.toFixed(2)}`);

/* ---- 证据句命中加分 ---- */
const quoteDoc = doc({ hay: "zzz yyy xxx www", quote: "coffee grounds are wet and heavy" });
const noQuoteDoc = doc({ hay: "zzz yyy xxx www", quote: "unrelated text" });
const sQ = crossEncoderScore("coffee grounds", quoteDoc, idf);
const sNq = crossEncoderScore("coffee grounds", noQuoteDoc, idf);
check("quote hit boosts", sQ > sNq, `q=${sQ.toFixed(2)} nq=${sNq.toFixed(2)}`);

/* ---- 题型命中 ---- */
const typeDoc = doc({ hay: "anything", type: "推断题" });
const sType = crossEncoderScore("推断题 解题方法", typeDoc, idf);
const sNoType = crossEncoderScore("推断题 解题方法", doc({ hay: "anything", type: "细节题" }), idf);
check("type hit helps", sType > sNoType, `t=${sType.toFixed(2)} nt=${sNoType.toFixed(2)}`);

/* ---- 空查询 / 空文档不崩 ---- */
check("empty query scores 0", crossEncoderScore("", hitDoc, idf) === 0);
check("empty doc no crash", Number.isFinite(crossEncoderScore(q, doc({ hay: "" }), idf)));

/* ---- crossRerank 重排候选 ---- */
const mkScored = (id, hay, score) => ({
  doc: { id, paperTitle: "t", type: "细节题", quote: "", hay, number: 1, snippet: "", paperId: "p" },
  score,
  lexScore: score,
  vecScore: 0,
});
const pool = [
  // 召回分高但内容不相关的候选
  mkScored("wrong", "battery redesign low ratings customer", 50),
  // 召回分低但内容相关的候选
  mkScored("right", "coffee grounds wet heavy close to supplier", 10),
  mkScored("mid", "coffee is popular worldwide", 30),
];
const reranked = crossRerank("coffee grounds wet heavy supplier", pool, idf);
check("rerank promotes relevant", reranked[0].doc.id === "right", `top=${reranked[0].doc.id}`);
check("rerank keeps all", reranked.length === 3);
check(
  "rerank demotes irrelevant",
  reranked.findIndex((x) => x.doc.id === "wrong") > 0,
  `order=${reranked.map((x) => x.doc.id).join(">")}`,
);

/* ---- 单候选 / 空候选原样返回 ---- */
check("single passthrough", crossRerank("q", [pool[0]], idf).length === 1);
check("empty passthrough", crossRerank("q", [], idf).length === 0);

/* ---- 确定性：同输入同输出 ---- */
const again = crossRerank("coffee grounds wet heavy supplier", pool, idf);
check(
  "deterministic order",
  again.map((x) => x.doc.id).join(",") === reranked.map((x) => x.doc.id).join(","),
);
check(
  "deterministic scores",
  again.every((x, i) => Math.abs(x.score - reranked[i].score) < 1e-9),
);

console.log(failed === 0 ? "rag-rerank: all pass" : `rag-rerank: ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
