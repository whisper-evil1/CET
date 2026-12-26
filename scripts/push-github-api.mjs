/**
 * 通过 GitHub Git Data API 把本地 HEAD 树推到远端 main。
 * 背景：本机 git push 被 HTTPS 代理掐断（CONNECT 502 / schannel abrupt close），
 * 但 api.github.com 可用，故走 blob/tree/commit/refs 四步补差量。
 *
 * 用法：TOKEN=... node scripts/push-github-api.mjs
 * 只依赖 node + git CLI，不引入新依赖。
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const OWNER = "whisper-evil1";
const REPO = "CET";
const BRANCH = "main";
const API = "https://api.github.com";
const ROOT = process.cwd();

const TOKEN = process.env.TOKEN?.trim();
if (!TOKEN) {
  console.error("missing TOKEN env");
  process.exit(1);
}

function gh(url, init = {}) {
  return fetch(`${API}${url}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(init.headers || {}),
    },
  });
}

async function ghJson(url, init) {
  const res = await gh(url, init);
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = { raw: text.slice(0, 200) };
  }
  if (!res.ok) {
    const msg = body.message || res.statusText;
    const err = new Error(`API ${res.status} ${init?.method || "GET"} ${url}: ${msg}`);
    err.status = res.status;
    err.body = body;
    throw err;
  }
  return body;
}

function git(...args) {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

/** 还原 git ls-tree 的 C 风格引号路径："a\344\270\255b" → a中b */
function unquoteGitPath(raw) {
  if (!raw.startsWith('"')) return raw;
  const inner = raw.slice(1, -1);
  let out = "";
  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i];
    if (ch !== "\\") {
      out += ch;
      continue;
    }
    const next = inner[i + 1];
    if (next >= "0" && next <= "7") {
      // 八进制转义（git 默认对非 ASCII 用 3 位八进制）
      const oct = inner.slice(i + 1, i + 4);
      out += String.fromCharCode(parseInt(oct, 8));
      i += 3;
    } else {
      // \" \\ \n \t 等
      const map = { n: "\n", t: "\t", r: "\r", '"': '"', "\\": "\\" };
      out += map[next] ?? next;
      i += 1;
    }
  }
  return out;
}

/** 本地 HEAD 全量 path → blob sha */
function localTree() {
  // core.quotepath=false：直接吐 UTF-8 路径，避免 octal 转义
  const out = git("-c", "core.quotepath=false", "ls-tree", "-r", "HEAD");
  const map = new Map();
  for (const line of out.split("\n")) {
    if (!line.trim()) continue;
    // "100644 blob <sha>\t<path>"
    const m = /^(\d+) blob ([0-9a-f]{40})\t(.+)$/.exec(line);
    if (m) map.set(unquoteGitPath(m[3]), { mode: m[1], sha: m[2] });
  }
  return map;
}

function isBinaryPath(p) {
  return /\.(png|jpe?g|gif|webp|woff2?|ttf|otf|mp4|webm|mp3|wav|pdf|zip|gz|tar|db|ico|bin)$/i.test(p);
}

async function remoteTreeMap(treeSha) {
  const map = new Map();
  let page = 1;
  // recursive 一次拉全；若 truncated 再按目录补
  const data = await ghJson(`/repos/${OWNER}/${REPO}/git/trees/${treeSha}?recursive=1`);
  for (const t of data.tree || []) {
    if (t.type === "blob") map.set(t.path, { sha: t.sha, mode: t.mode });
  }
  if (data.truncated) {
    console.warn(`remote tree truncated, entries=${map.size}`);
  }
  return map;
}

async function createBlobFromGit(sha) {
  // 直接从本地 git 对象读字节，避免工作区脏状态干扰
  const buf = execFileSync("git", ["cat-file", "-p", sha], { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 });
  const content = Buffer.from(buf).toString("base64");
  const body = await ghJson(`/repos/${OWNER}/${REPO}/git/blobs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content, encoding: "base64" }),
  });
  return body.sha;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const ref = await ghJson(`/repos/${OWNER}/${REPO}/git/ref/heads/${BRANCH}`);
  const remoteCommitSha = ref.object.sha;
  const remoteCommit = await ghJson(`/repos/${OWNER}/${REPO}/git/commits/${remoteCommitSha}`);
  const remoteTreeSha = remoteCommit.tree.sha;
  console.log(`remote tip ${remoteCommitSha.slice(0, 12)} tree ${remoteTreeSha.slice(0, 12)}`);

  const local = localTree();
  const remote = await remoteTreeMap(remoteTreeSha);
  console.log(`local blobs ${local.size}, remote blobs ${remote.size}`);

  const toCreate = [];
  for (const [p, meta] of local) {
    const r = remote.get(p);
    if (!r || r.sha !== meta.sha) toCreate.push({ path: p, mode: meta.mode, sha: meta.sha, action: r ? "update" : "add" });
  }
  const toDelete = [];
  for (const p of remote.keys()) {
    if (!local.has(p)) toDelete.push(p);
  }
  console.log(`delta +${toCreate.length} ~update/add, -${toDelete.length} delete`);

  // 小文件先推（快速铺开差量），大文件后置且带重试
  toCreate.sort((a, b) => {
    const sa = Number(git("cat-file", "-s", a.sha) || 0);
    const sb = Number(git("cat-file", "-s", b.sha) || 0);
    return sa - sb;
  });

  const treeEntries = [];
  const failures = [];
  let done = 0;
  const blobCache = new Map(); // local sha → remote sha
  for (const item of toCreate) {
    const size = Number(git("cat-file", "-s", item.sha) || 0);
    if (size > 90 * 1024 * 1024) {
      console.warn(`skip too-large ${item.path} (${size} bytes)`);
      failures.push({ path: item.path, reason: `too-large ${size}` });
      continue;
    }
    if (blobCache.has(item.sha)) {
      treeEntries.push({
        path: item.path,
        mode: item.mode,
        type: "blob",
        sha: blobCache.get(item.sha),
      });
      done += 1;
      continue;
    }
    let blobSha = null;
    const maxTry = size > 512 * 1024 ? 4 : 2;
    for (let attempt = 1; attempt <= maxTry; attempt += 1) {
      try {
        blobSha = await createBlobFromGit(item.sha);
        break;
      } catch (e) {
        const retriable =
          e.status === 502 ||
          e.status === 503 ||
          e.status === 429 ||
          /fetch failed|network|ECONNRESET|aborted|socket/i.test(String(e.message));
        if (!retriable && e.status !== 409 && !/already exists/i.test(String(e.message))) {
          console.error(`blob fail ${item.path}: ${e.message}`);
          failures.push({ path: item.path, reason: e.message });
          break;
        }
        if (/already exists/i.test(String(e.message))) {
          blobSha = item.sha;
          break;
        }
        if (attempt === maxTry) {
          console.error(`blob fail ${item.path} after ${maxTry}: ${e.message}`);
          failures.push({ path: item.path, reason: e.message });
        } else {
          console.warn(`blob retry ${item.path} (${attempt}/${maxTry}): ${e.message}`);
          await sleep(400 * attempt);
        }
      }
    }
    if (!blobSha) continue;
    blobCache.set(item.sha, blobSha);
    treeEntries.push({
      path: item.path,
      mode: item.mode,
      type: "blob",
      sha: blobSha,
    });
    done += 1;
    if (done % 20 === 0 || size > 1_000_000) {
      console.log(`  blob ${done}/${toCreate.length} last=${item.path} (${size}B)`);
    }
    // 轻微限速，避免 secondary rate limit
    if (done % 30 === 0) await sleep(250);
  }

  for (const p of toDelete) {
    treeEntries.push({ path: p, mode: "100644", type: "blob", sha: null });
  }

  if (failures.length) {
    console.warn(`blob failures: ${failures.length}`);
    for (const f of failures.slice(0, 15)) console.warn(`  - ${f.path}: ${f.reason}`);
  }

  if (treeEntries.length === 0) {
    console.log("nothing to push, remote already matches local tree");
    return;
  }

  // 用 base_tree 做增量树
  const tree = await ghJson(`/repos/${OWNER}/${REPO}/git/trees`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ base_tree: remoteTreeSha, tree: treeEntries }),
  });
  console.log(`new tree ${tree.sha.slice(0, 12)} truncated=${tree.truncated}`);

  const message =
    "P0-P2 全量补齐与 0.1.0 上线交付（API 快照）\n\n" +
    "RAG 混合检索 / AI 安全评估 / 效果与商业闭环 / 前端加分项 / 多模态跟读与词卡配图 / Agent 一键执行\n" +
    "交付验收 delivery/cet-reader-0.1.0，线上 cet-reading-02555.app.workbuddy.host（指纹 2fbbea45fe4813c2）\n" +
    "data/rag-vectors.json 与交付包内 tar 副本不入库（可再生/重复），见 .gitignore";

  const commit = await ghJson(`/repos/${OWNER}/${REPO}/git/commits`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message,
      tree: tree.sha,
      parents: [remoteCommitSha],
    }),
  });
  console.log(`new commit ${commit.sha.slice(0, 12)}`);

  await ghJson(`/repos/${OWNER}/${REPO}/git/refs/heads/${BRANCH}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sha: commit.sha, force: false }),
  });
  console.log(`PUSHED origin/${BRANCH} -> ${commit.sha}`);
}

main().catch((e) => {
  console.error("FATAL", e.message);
  if (e.body) console.error(JSON.stringify(e.body).slice(0, 500));
  process.exit(1);
});
