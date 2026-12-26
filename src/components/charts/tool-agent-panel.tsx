"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Loader2, Play, Sparkles, Wrench } from "lucide-react";
import { isPlatformBlock, withSharecode } from "@/lib/share-code";

/**
 * 学生端「工具调用助手」（客户端组件 · Function Calling + RAG）。
 *
 * 走 /api/ai/assistant 的 SSE：模型自己决定调用哪些工具（学习概览 / 薄弱题型 /
 * 错题统计 / 到期词 / 学习计划 / 知识库检索 / 查词），左侧列出每次调用的
 * 工具名、入参摘要、返回摘要与耗时；右侧是流式回答，[R#] / [K#] 对应引用卡片。
 * 样式沿用 .sd-*（student-data-css.ts），与其它数据面板同一套纸上仪表皮肤。
 */

const ICON_STROKE = 1.7;

type TraceItem = {
  callId: string;
  name: string;
  args: Record<string, unknown>;
  status: "run" | "ok" | "fail";
  ms?: number;
  summary?: string;
};

type RagRefLite = {
  ref: string;
  id: string;
  title: string;
  snippet: string;
  score: number;
  href: string;
};

type ExternalSourceLite = {
  ref: string;
  source: string;
  title: string;
  url: string;
  snippet: string;
};

type Meta = {
  mode: string;
  model: string;
  chars: number;
  toolCalls: number;
  rounds: number;
  refs: number;
  elapsedMs: number;
  fallbackReason?: string;
};

const PRESETS = [
  "我现在最该补什么？结合我的数据说",
  "找两道推断题的原文依据，讲讲怎么定位",
  "2026 年 12 月四六级考试时间是什么时候？",
  "去 GitHub 找四六级真题或词库开源项目",
];

const SCOPE_PROPS: Record<string, string> = {
  insights: "study",
  "vocab-stats": "vocab",
  mistakes: "mistakes",
};

function AnswerText({ text }: { text: string }) {
  const parts = text.split(/(\[(?:R|K|W|G)\d+\])/g);
  return (
    <>
      {parts.map((p, i) =>
        /^\[(?:R|K|W|G)\d+\]$/.test(p) ? (
          <span key={i} className="sd-ref-tag">
            {p.slice(1, -1)}
          </span>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

function argTextOf(args: Record<string, unknown>): string {
  try {
    const s = JSON.stringify(args ?? {});
    return s.length > 58 ? `${s.slice(0, 55)}…` : s;
  } catch {
    return "{}";
  }
}

function modeLabel(meta: Meta): string {
  if (meta.mode === "live-tools") return `AI · ${meta.model}`;
  if (meta.mode === "live-text") return `AI 文本降级 · ${meta.model}`;
  return "本地工具兜底";
}

export function ToolAgentPanel({ scope = "insights" }: { scope?: string }) {
  const apiScope = SCOPE_PROPS[scope] ?? "study";
  const [input, setInput] = useState("");
  const [running, setRunning] = useState(false);
  const [trace, setTrace] = useState<TraceItem[]>([]);
  const [refs, setRefs] = useState<RagRefLite[]>([]);
  const [sources, setSources] = useState<ExternalSourceLite[]>([]);
  const [answer, setAnswer] = useState("");
  const [meta, setMeta] = useState<Meta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const abortRef = useRef<AbortController | null>(null);
  const askRef = useRef("");
  const startedRef = useRef(0);
  const endRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setElapsed((Date.now() - startedRef.current) / 1000);
    }, 200);
    return () => window.clearInterval(id);
  }, [running]);

  useEffect(() => {
    if (!running || !answer) return;
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [answer, running]);

  const runAsk = useCallback(
    async (raw: string) => {
      const question = raw.trim();
      if (!question || running) return;
      askRef.current = question;
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      startedRef.current = Date.now();
      setRunning(true);
      setError(null);
      setTrace([]);
      setRefs([]);
      setSources([]);
      setAnswer("");
      setMeta(null);
      setElapsed(0);
      setInput(question);

      try {
        const res = await fetch(withSharecode("/api/ai/assistant"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ scope: apiScope, messages: [{ role: "user", content: question }] }),
          signal: ctrl.signal,
        });
        const ct = res.headers.get("content-type") ?? "";
        if (isPlatformBlock(res, ct)) {
          throw new Error("分享链接凭证已失效，请从原分享链接重新进入");
        }
        if (!res.ok || !ct.includes("text/event-stream") || !res.body) {
          let msg = `请求失败（HTTP ${res.status}）`;
          try {
            const j = (await res.json()) as { message?: string };
            if (j?.message) msg = j.message;
          } catch {
            /* 非 JSON，保留默认文案 */
          }
          throw new Error(msg);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        let acc = "";

        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          let cut = buf.indexOf("\n\n");
          while (cut >= 0) {
            const frame = buf.slice(0, cut);
            buf = buf.slice(cut + 2);
            cut = buf.indexOf("\n\n");
            for (const line of frame.split("\n")) {
              if (!line.startsWith("data:")) continue;
              const payload = JSON.parse(line.slice(5).trim()) as
                | { type: "refs"; refs: RagRefLite[] }
                | { type: "tool_call"; callId: string; name: string; args: Record<string, unknown> }
                | {
                    type: "tool_result";
                    callId: string;
                    name: string;
                    ok: boolean;
                    ms: number;
                    summary: string;
                    sources?: ExternalSourceLite[];
                  }
                | { type: "delta"; text: string }
                | { type: "done"; data: Meta }
                | { type: "error"; message?: string };
              if (payload.type === "refs") {
                setRefs(Array.isArray(payload.refs) ? payload.refs : []);
              } else if (payload.type === "tool_call") {
                setTrace((prev) => [
                  ...prev,
                  {
                    callId: payload.callId,
                    name: payload.name,
                    args: payload.args ?? {},
                    status: "run",
                  },
                ]);
              } else if (payload.type === "tool_result") {
                setTrace((prev) =>
                  prev.map((t) =>
                    t.callId === payload.callId
                      ? {
                          ...t,
                          status: payload.ok ? "ok" : "fail",
                          ms: payload.ms,
                          summary: payload.summary,
                        }
                      : t,
                  ),
                );
                const incoming = Array.isArray(payload.sources) ? payload.sources : [];
                if (incoming.length > 0) {
                  setSources((prev) => {
                    const seen = new Set(prev.map((s) => `${s.source}:${s.ref}`));
                    const add = incoming.filter((s) => !seen.has(`${s.source}:${s.ref}`));
                    return add.length ? [...prev, ...add] : prev;
                  });
                }
              } else if (payload.type === "delta") {
                acc += payload.text;
                setAnswer(acc);
              } else if (payload.type === "done") {
                setMeta(payload.data);
              } else if (payload.type === "error") {
                throw new Error(payload.message || "助手运行出错，请稍后重试");
              }
            }
          }
        }
        if (!acc.trim()) throw new Error("没有收到回答内容，请重试");
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
        setError((e as Error).message || "助手运行出错，请稍后重试");
      } finally {
        setRunning(false);
      }
    },
    [apiScope, running],
  );

  const elapsedSec = meta ? meta.elapsedMs / 1000 : elapsed;

  return (
    <section className="sd-panel sd-panel--glow sd-rise" aria-label="工具调用助手">
      <div className="sd-agent-bar">
        <div className="min-w-0">
          <div className="sd-ph-l" style={{ flexWrap: "wrap", rowGap: 6 }}>
            <span className="sd-code">MCP</span>
            <span className="sd-ic sd-tone-cyan" aria-hidden="true">
              <Wrench size={14} strokeWidth={ICON_STROKE} />
            </span>
            <h2 className="sd-htitle">工具调用助手</h2>
            <span
              className={`sd-badge ${
                running ? "sd-badge--run" : meta ? "sd-badge--done" : ""
              }`}
            >
              <i aria-hidden="true" />
              {running ? "TOOLS RUNNING" : meta ? "TOOLS DONE" : "TOOLS READY"}
            </span>
          </div>
          <p className="sd-sub" style={{ maxWidth: "74ch" }}>
            模型按问题自主决定调用工具：站内学习数据与真题知识库（RAG），必要时联网搜索（Bing / Tavily / Brave）
            或去 GitHub 找开源真题、词库与项目。每个数字都能追到真实记录，外部来源可点击核对。
          </p>
        </div>
      </div>

      <form
        className="sd-tool-bar"
        onSubmit={(e) => {
          e.preventDefault();
          void runAsk(input);
        }}
      >
        <input
          className="sd-tool-input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="问点什么，例如：帮我找两道推断题的原文依据，并说明我为什么老错"
          aria-label="向工具调用助手提问"
          maxLength={300}
          disabled={running}
        />
        <button type="submit" className="sd-run" disabled={running || !input.trim()}>
          {running ? (
            <Loader2 size={13} strokeWidth={2} className="animate-spin" aria-hidden="true" />
          ) : (
            <Play size={13} strokeWidth={ICON_STROKE} aria-hidden="true" />
          )}
          {running ? `调用中 ${elapsedSec.toFixed(0)}s` : "提问"}
        </button>
      </form>

      <div className="sd-tool-presets">
        {PRESETS.map((p) => (
          <button
            key={p}
            type="button"
            className="sd-tool-chip"
            disabled={running}
            onClick={() => {
              setInput(p);
              void runAsk(p);
            }}
          >
            {p}
          </button>
        ))}
      </div>

      {error && (
        <div role="alert" className="sd-agent-msg">
          <AlertTriangle size={14} strokeWidth={ICON_STROKE} aria-hidden="true" />
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void runAsk(askRef.current)}
            disabled={running || !askRef.current}
          >
            重试
          </button>
        </div>
      )}

      <div className="sd-tool-grid">
        {/* 左：工具调用轨迹 + RAG 引用 */}
        <div className="sd-tool-side">
          <div className="sd-flow-head">
            <span className="t">
              <Wrench size={12} strokeWidth={ICON_STROKE} aria-hidden="true" />
              TOOL TRACE
            </span>
            <span className="m">{trace.length} 次调用</span>
          </div>
          {trace.length === 0 ? (
            <p className="sd-tool-hint">
              还没有调用工具。提问后这里会按顺序列出工具名、入参与返回摘要，模型会先查数据再回答。
            </p>
          ) : (
            <ul className="sd-tool-list">
              {trace.map((t) => (
                <li
                  key={t.callId}
                  className={`sd-tool-item ${t.status === "run" ? "run" : t.status === "fail" ? "fail" : ""}`}
                >
                  <div className="sd-tool-item-top">
                    <span className="sd-tool-name">{t.name}</span>
                    <span className="sd-tool-args" title={argTextOf(t.args)}>
                      {argTextOf(t.args)}
                    </span>
                    {t.status === "run" ? (
                      <Loader2
                        size={10}
                        strokeWidth={2}
                        className="animate-spin"
                        style={{ color: "var(--sd-teal)" }}
                        aria-hidden="true"
                      />
                    ) : (
                      <span className="sd-ms">
                        {t.ms && t.ms > 0 ? `${t.ms}ms` : "<1ms"}
                      </span>
                    )}
                  </div>
                  {t.summary && <p className="sd-tool-item-sum">{t.summary}</p>}
                </li>
              ))}
            </ul>
          )}

          {sources.length > 0 && (
            <div className="sd-tool-refs">
              <div className="sd-flow-head">
                <span className="t">WEB · GITHUB</span>
                <span className="m">{sources.length} 条外部来源</span>
              </div>
              <ul>
                {sources.map((s) => (
                  <li key={`${s.source}:${s.ref}`}>
                    <span className="sd-ref-tag">{s.ref}</span>
                    <a
                      className="sd-tool-link"
                      href={s.url}
                      target="_blank"
                      rel="noreferrer"
                      title="打开来源核对"
                    >
                      {s.title}
                    </a>
                    <span className="snip">{s.snippet}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {refs.length > 0 && (
            <div className="sd-tool-refs">
              <div className="sd-flow-head">
                <span className="t">RAG REFS</span>
                <span className="m">{refs.length} 条引用</span>
              </div>
              <ul>
                {refs.map((r) => (
                  <li key={r.id}>
                    <span className="sd-ref-tag">{r.ref}</span>
                    {r.title}
                    <span className="snip">{r.snippet}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* 右：流式回答 */}
        <div className="sd-term">
          <div className="sd-term-head">
            <span className="sd-term-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <Sparkles size={11} strokeWidth={ICON_STROKE} style={{ color: "var(--sd-teal)" }} aria-hidden="true" />
            AGENT ANSWER
            <span className="sd-term-meta">
              {meta
                ? `${modeLabel(meta)} · ${meta.chars} 字 · ${(meta.elapsedMs / 1000).toFixed(1)}s · ${meta.toolCalls} 次工具`
                : running
                  ? "thinking…"
                  : "idle"}
            </span>
          </div>
          {answer ? (
            <div className="sd-term-body" aria-live="polite">
              <AnswerText text={answer} />
              {running && <span className="sd-caret" aria-hidden="true" />}
              <span ref={endRef} />
            </div>
          ) : (
            <div className="sd-term-empty">
              {running
                ? "模型正在判断要查哪些数据，工具调用会依次出现在左侧…"
                : meta?.fallbackReason
                  ? `本次降级：${meta.fallbackReason}。`
                  : "点上面的示例，或输入你的问题。回答里的 [R1] / [K1] 对应真题知识库引用，[W1] / [G1] 对应联网与 GitHub 来源。"}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
