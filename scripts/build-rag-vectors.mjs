#!/usr/bin/env node
/**
 * 预计算真题知识库向量（RAG 混合检索的向量路）。
 *
 * 读库内 68 套卷全部题目解析卡片 → 拼检索文本 → 调上游 /embeddings
 * → 写入 data/rag-vectors.json（供 src/lib/rag.ts 向量召回）。
 *
 * 用法：
 *   node scripts/build-rag-vectors.mjs
 * 可选环境变量：
 *   AI_EMBEDDING_MODEL  默认 embedding-2（智谱 1024 维）
 *   BATCH               每批条数，默认 16
 *   FORCE=1             忽略已有向量强制重算
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");
const OUT = path.join(ROOT, "data", "rag-vectors.json");

const MODEL = (process.env.AI_EMBEDDING_MODEL || "embedding-2").trim();
const BATCH = Math.max(1, Math.min(Number(process.env.BATCH) || 16, 32));
const FORCE = process.env.FORCE === "1";

function loadEnv() {
  const envPath = path.join(ROOT, ".env");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"\n]*)"?\s*$/);
    if (!m) continue;
    if (!(m[1] in process.env)) process.env[m[1]] = m[2];
  }
}
loadEnv();

const BASE = (process.env.AI_BASE_URL || "https://open.bigmodel.cn/api/paas/v4").replace(/\/+$/, "");
const KEY = process.env.AI_API_KEY || "";

function docText(row) {
  const type = row.type?.trim() || "未分类";
  const evidence = (row.evidenceText || "").trim();
  const analysis = (row.analysis || "").replace(/\s+/g, " ").trim().slice(0, 220);
  return `${row.passage.paper.title} | ${type} | Q${row.number} ${row.stem} | 依据 ${evidence} | 解析 ${analysis}`;
}

async function embedBatch(inputs, retries = 4) {
  let lastErr;
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      const res = await fetch(`${BASE}/embeddings`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${KEY}` },
        body: JSON.stringify({ model: MODEL, input: inputs }),
      });
      if (!res.ok) {
        const text = await res.text();
        lastErr = new Error(`embeddings HTTP ${res.status}: ${text.slice(0, 160)}`);
        // 5xx / 429 退避重试
        await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
        continue;
      }
      const json = await res.json();
      const rows = json.data ?? [];
      if (rows.length !== inputs.length) {
        lastErr = new Error(`embeddings 返回 ${rows.length}/${inputs.length} 条`);
        await new Promise((r) => setTimeout(r, 500));
        continue;
      }
      return [...rows]
        .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
        .map((r) => r.embedding);
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
    }
  }
  throw lastErr ?? new Error("embeddings 失败");
}

async function main() {
  if (!KEY) {
    console.error("缺少 AI_API_KEY，无法调用 embeddings");
    process.exit(1);
  }

  let existing = { model: MODEL, dim: 0, docs: {} };
  if (!FORCE && fs.existsSync(OUT)) {
    try {
      existing = JSON.parse(fs.readFileSync(OUT, "utf8"));
    } catch {
      existing = { model: MODEL, dim: 0, docs: {} };
    }
  }
  const docs = existing.model === MODEL && !FORCE ? existing.docs : {};

  const prisma = new PrismaClient();
  const rows = await prisma.question.findMany({
    select: {
      id: true,
      number: true,
      stem: true,
      analysis: true,
      evidenceText: true,
      type: true,
      passage: {
        select: {
          title: true,
          paper: { select: { title: true } },
        },
      },
    },
    take: 5000,
  });
  await prisma.$disconnect();

  const pending = rows.filter((r) => (r.stem?.trim() || r.analysis?.trim()) && !docs[r.id]);
  console.log(`语料 ${rows.length} 题 · 已有向量 ${Object.keys(docs).length} · 待算 ${pending.length} · 模型 ${MODEL}`);

  let dim = existing.model === MODEL ? existing.dim || 0 : 0;
  let done = 0;
  let failedBatches = 0;
  for (let i = 0; i < pending.length; i += BATCH) {
    const batch = pending.slice(i, i + BATCH);
    const texts = batch.map(docText);
    try {
      const vecs = await embedBatch(texts);
      batch.forEach((row, j) => {
        docs[row.id] = vecs[j];
        dim = vecs[j].length;
      });
    } catch (e) {
      failedBatches++;
      console.warn(`  批次失败（跳过 ${batch.length} 题）：${e.message?.slice?.(0, 120) ?? e}`);
      if (failedBatches >= 8) {
        console.error("失败批次过多，先落盘退出；重跑脚本会续算缺失向量");
        break;
      }
    }
    done += batch.length;
    if (done % 64 === 0 || done === pending.length) {
      // 每 64 题落盘一次，中断也不全丢
      fs.mkdirSync(path.dirname(OUT), { recursive: true });
      fs.writeFileSync(
        OUT,
        JSON.stringify({ version: 1, model: MODEL, dim, builtAt: Date.now(), docs }),
      );
      console.log(`  写入 ${done}/${pending.length}（累计 ${Object.keys(docs).length}）`);
    }
    await new Promise((r) => setTimeout(r, 250));
  }

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(
    OUT,
    JSON.stringify({ version: 1, model: MODEL, dim, builtAt: Date.now(), docs }),
  );
  const sizeMb = (fs.statSync(OUT).size / 1024 / 1024).toFixed(2);
  console.log(`完成：${Object.keys(docs).length} 向量 · ${dim} 维 · ${OUT} (${sizeMb} MB)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
