import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { currentUserId } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { AGENT_TOOLS, executeTool, getToolByName, mcpToolDefs } from "@/lib/ai-tools";

export const dynamic = "force-dynamic";

/**
 * /api/mcp —— MCP（Model Context Protocol）工具服务端，Streamable HTTP 传输。
 *
 * 把 ai-tools.ts 里的同一组只读工具（学习概览 / 薄弱题型 / 错题统计 / 到期词 /
 * 学习计划 / 知识库检索 / 查词）以 JSON-RPC 2.0 暴露给外部 MCP 客户端：
 *   POST /api/mcp  { jsonrpc:"2.0", id, method, params }
 *   支持：initialize、notifications/initialized、ping、tools/list、tools/call
 *
 * 鉴权两种方式：
 *   1. 登录会话 cookie（站内用户）；
 *   2. `Authorization: Bearer <MCP_TOKEN>` 或 `x-mcp-token`，并配合服务端环境变量
 *      MCP_USER_EMAIL 指定代表哪个账号执行（给本地 stdio 桥 scripts/mcp-server.mjs 用）。
 * 工具永远只读，且只能读该用户自己的数据。
 */

const SERVER_INFO = { name: "readstack-knowledge", version: "1.0.0" };
const PROTOCOL_VERSION = "2025-03-26";

type JsonRpcId = string | number | null;

type RpcRequest = {
  jsonrpc?: string;
  id?: JsonRpcId;
  method?: string;
  params?: Record<string, unknown>;
};

function rpcResult(id: JsonRpcId, result: unknown): Record<string, unknown> {
  return { jsonrpc: "2.0", id, result };
}

function rpcError(id: JsonRpcId, code: number, message: string, data?: unknown): Record<string, unknown> {
  return { jsonrpc: "2.0", id, error: data === undefined ? { code, message } : { code, message, data } };
}

async function resolveUserId(request: Request): Promise<string | null> {
  const sessionUser = await currentUserId();
  if (sessionUser) return sessionUser;

  const token = process.env.MCP_TOKEN?.trim();
  if (!token) return null;
  const header = request.headers.get("authorization") ?? "";
  const given = (
    header.toLowerCase().startsWith("bearer ") ? header.slice(7) : request.headers.get("x-mcp-token") ?? ""
  ).trim();
  if (!given) return null;
  const a = Buffer.from(given);
  const b = Buffer.from(token);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  const email = process.env.MCP_USER_EMAIL?.trim().toLowerCase();
  if (!email) return null;
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  return user?.id ?? null;
}

async function handleRpc(req: RpcRequest, userId: string | null): Promise<Record<string, unknown> | null> {
  const id: JsonRpcId = req.id ?? null;
  const method = req.method ?? "";
  const params = req.params ?? {};

  // 通知类消息没有 id，不需要回包（由调用方返回 202）
  if (!req.id && method.startsWith("notifications/")) return null;

  if (method === "initialize") {
    return rpcResult(id, {
      protocolVersion:
        typeof params.protocolVersion === "string" && params.protocolVersion ? params.protocolVersion : PROTOCOL_VERSION,
      capabilities: { tools: { listChanged: false } },
      serverInfo: SERVER_INFO,
    });
  }

  if (method === "ping") return rpcResult(id, {});

  if (method === "tools/list") {
    return rpcResult(id, { tools: mcpToolDefs() });
  }

  if (method === "tools/call") {
    if (!userId) return rpcError(id, -32001, "Unauthorized: 需要登录会话或有效的 MCP_TOKEN");
    const name = typeof params.name === "string" ? params.name : "";
    if (!name) return rpcError(id, -32602, "缺少 tools/call 参数 name");
    if (!getToolByName(name)) return rpcError(id, -32602, `未知工具：${name}`);
    const args = params.arguments;
    if (args !== undefined && (typeof args !== "object" || args === null || Array.isArray(args))) {
      return rpcError(id, -32602, "arguments 必须是对象");
    }
    const result = await executeTool(name, userId, args);
    return rpcResult(id, {
      content: [
        {
          type: "text",
          text: result.ok ? JSON.stringify(result.data ?? null) : JSON.stringify({ error: result.summary }),
        },
      ],
      isError: !result.ok,
      _meta: { summary: result.summary, ms: result.ms, tool: name },
    });
  }

  if (!userId) return rpcError(id, -32001, "Unauthorized: 需要登录会话或有效的 MCP_TOKEN");
  return rpcError(id, -32601, `Method not found: ${method}`);
}

export async function POST(request: Request) {
  const userId = await resolveUserId(request);

  let parsed: unknown;
  try {
    parsed = await request.json();
  } catch {
    return NextResponse.json(rpcError(null, -32700, "Parse error: 请求体不是合法 JSON"), { status: 400 });
  }
  if (!parsed || typeof parsed !== "object") {
    return NextResponse.json(rpcError(null, -32600, "Invalid Request"), { status: 400 });
  }

  // 支持 JSON-RPC 批量请求
  if (Array.isArray(parsed)) {
    const responses: Record<string, unknown>[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const res = await handleRpc(item as RpcRequest, userId);
      if (res) responses.push(res);
    }
    if (responses.length === 0) return new Response(null, { status: 202 });
    return NextResponse.json(responses);
  }

  const req = parsed as RpcRequest;
  if (req.jsonrpc !== "2.0" || typeof req.method !== "string") {
    return NextResponse.json(rpcError(req.id ?? null, -32600, "Invalid Request: 需要 jsonrpc=2.0 与 method"), {
      status: 400,
    });
  }
  const res = await handleRpc(req, userId);
  if (!res) return new Response(null, { status: 202 });
  const status = typeof res.error === "object" && res.error !== null && "code" in res.error &&
    (res.error as { code?: number }).code === -32001
    ? 401
    : 200;
  return NextResponse.json(res, { status });
}

export async function GET() {
  return NextResponse.json({
    name: SERVER_INFO.name,
    version: SERVER_INFO.version,
    protocolVersion: PROTOCOL_VERSION,
    transport: "Streamable HTTP（POST /api/mcp，JSON-RPC 2.0）",
    auth: "登录会话 cookie，或 Authorization: Bearer <MCP_TOKEN> + MCP_USER_EMAIL",
    tools: AGENT_TOOLS.map((t) => ({ name: t.name, description: t.description })),
  });
}
