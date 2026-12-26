#!/usr/bin/env node
/**
 * 轻量 MCP stdio 桥：把 stdin 的 JSON-RPC 行转发到运行中的阅栈 AI 实例 /api/mcp。
 *
 * 适用：外部 MCP 客户端（Claude Desktop / Cursor / 自写客户端）通过 stdio 接入。
 * 环境变量：
 *   MCP_BASE_URL       默认 http://127.0.0.1:3630
 *   MCP_TOKEN          服务端环境变量 MCP_TOKEN（配合服务端 MCP_USER_EMAIL 指定执行账号）
 *   MCP_SESSION_TOKEN  或者直接给站内登录会话 token（authjs.session-token）
 *
 * 输出严格为每行一条 JSON-RPC 响应；通知（无 id）不回包。
 */
import readline from "node:readline";

const BASE = (process.env.MCP_BASE_URL || "http://127.0.0.1:3630").replace(/\/+$/, "");
const TOKEN = (process.env.MCP_TOKEN || "").trim();
const SESSION = (process.env.MCP_SESSION_TOKEN || "").trim();

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
let chain = Promise.resolve();

async function forward(line) {
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    process.stdout.write(
      `${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } })}\n`,
    );
    return;
  }
  const headers = { "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
  if (TOKEN) headers.Authorization = `Bearer ${TOKEN}`;
  if (SESSION) headers.Cookie = `authjs.session-token=${SESSION}`;
  try {
    const res = await fetch(`${BASE}/api/mcp`, { method: "POST", headers, body: JSON.stringify(msg) });
    if (res.status === 202) return; // 通知不需要回包
    const text = await res.text();
    if (text.trim()) process.stdout.write(`${text.trim()}\n`);
  } catch (err) {
    if (msg && msg.id != null) {
      process.stdout.write(
        `${JSON.stringify({
          jsonrpc: "2.0",
          id: msg.id,
          error: { code: -32000, message: `bridge error: ${err instanceof Error ? err.message : String(err)}` },
        })}\n`,
      );
    }
  }
}

rl.on("line", (line) => {
  const t = line.trim();
  if (!t) return;
  chain = chain.then(() => forward(t));
});
