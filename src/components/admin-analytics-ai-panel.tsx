"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  ChevronDown,
  Clock,
  Cpu,
  GitBranch,
  Info,
  Lightbulb,
  ListChecks,
  Loader2,
  LogOut,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Workflow,
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { finishProgress, markBooted, startProgress } from "@/lib/progress-client";
import { isPlatformBlock, withSharecode } from "@/lib/share-code";

/**
 * 数据分析 · AI 分析面板（客户端组件）。
 *
 * 跑的是平台级 Agent 的整条工作流（采集 → 聚合 → 信号 → 诊断 → 决策 →
 * 组装 → 校验 → 落库），不是一段流式文字。因此 UI 分三块：
 *   1. 结论横幅：一句话 + 2~3 段诊断（含「样本偏少」的诚实声明）。
 *   2. AI 决策 / AI 建议：决策带类型与预期影响，建议带负责人、优先级、验证指标。
 *   3. 工作流轨迹：每一步做了什么、耗时多少、是否走了降级 —— 让链路看得见。
 *
 * 运行时接口走 SSE（/api/admin/analytics?stream=1）：Agent 每完成一步推一条
 * 进度，界面把 8 步逐个点亮，而不是一个转圈干等 30~60 秒。最终报告仍从
 * done 事件里取；连接中断时如实报错，不假装成功。
 *
 * 数据由页面（服务端）先读到最近一份报告传进来；只有点按钮时才发起 POST。
 *
 * 另：暗色顶栏的「退出登录」也用这里的客户端组件（/api/logout 是 POST 接口，
 * 不是页面路由；服务端 <form action="/logout"> 会 404）。
 */

const ICON_STROKE = 1.7;

/** 暗色顶栏的退出按钮：复用与 LogoutButton 同一套 POST /api/logout 逻辑，只换皮 */
export function AnalyticsLogoutButton() {
  const [busy, setBusy] = useState(false);
  const onClick = async () => {
    if (busy) return;
    setBusy(true);
    // 与站内 LogoutButton 一致：退出期间亮统一的进度组件
    const token = startProgress("task", { label: "正在退出登录", expectedMs: 800 });
    let ok = false;
    try {
      await apiFetch<{ ok: true }>("/api/logout", { method: "POST" });
      ok = true;
      await finishProgress(token, true);
    } catch {
      /* 即使接口失败也照常回首页：会话 cookie 由服务端清，失败时首页会自己导向登录 */
    } finally {
      if (!ok) void finishProgress(token, false);
    }
    markBooted();
    const code = new URLSearchParams(window.location.search).get("sharecode");
    window.location.href = "/" + (code ? `?sharecode=${code}` : "");
  };
  return (
    <button type="button" className="an-chip asbtn" onClick={onClick} disabled={busy}>
      {busy ? <Loader2 size={13} strokeWidth={ICON_STROKE} className="an-spin-ic" aria-hidden="true" /> : <LogOut size={13} strokeWidth={ICON_STROKE} aria-hidden="true" />}
      {busy ? "退出中…" : "退出登录"}
    </button>
  );
}

export type StoredPlatformReport = {
  id: string;
  rangeDays: number;
  mode: string;
  model: string;
  createdAt: string;
  report: {
    headline: string;
    summary: string;
    decisions: { title: string; rationale: string; type: string; impact: string }[];
    actions: { title: string; detail: string; owner: string; priority: string; metric: string }[];
    followUp: string;
    signals?: { code: string; level: string; text: string }[];
  };
  trace: {
    seq: number;
    key: string;
    title: string;
    tool: string;
    status: string;
    summary: string;
    ms: number;
  }[];
};

type AgentStep = StoredPlatformReport["trace"][number];

type RunResult = {
  reportId: string;
  rangeDays: number;
  mode: string;
  model: string;
  createdAt: string;
  report: StoredPlatformReport["report"];
  trace: StoredPlatformReport["trace"];
};

/** 运行中先把 8 步的骨架画出来（与 platform-agent.ts 的 push 顺序一一对应） */
const STEPS: { key: string; title: string; tool: string }[] = [
  { key: "collect", title: "读取全站计数与数据窗口", tool: "platform.load" },
  { key: "aggregate", title: "聚合窗口内活跃、作答、题库与班级", tool: "platform.aggregate" },
  { key: "signals", title: "识别平台信号", tool: "rules.signals" },
  { key: "diagnose", title: "AI 诊断与方案生成", tool: "llm.analyze" },
  { key: "decide", title: "AI 决策与优先级排序", tool: "decision.rank" },
  { key: "compose", title: "组装结构化报告", tool: "report.compose" },
  { key: "verify", title: "校验数字与数据一致性", tool: "report.verify" },
  { key: "persist", title: "落库保存报告", tool: "report.save" },
];

const STATUS_LABEL: Record<string, string> = { done: "完成", fallback: "降级", warn: "提示" };

function StatusIcon({ status, size = 11 }: { status: string; size?: number }) {
  if (status === "fallback") return <AlertTriangle size={size} strokeWidth={ICON_STROKE} aria-hidden="true" />;
  if (status === "warn") return <Info size={size} strokeWidth={ICON_STROKE} aria-hidden="true" />;
  return <CheckCircle2 size={size} strokeWidth={ICON_STROKE} aria-hidden="true" />;
}

function ago(iso: string): string {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "—";
  const diff = Date.now() - t;
  const min = Math.floor(diff / 60000);
  if (min < 1) return "刚刚";
  if (min < 60) return `${min} 分钟前`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} 小时前`;
  const d = Math.floor(h / 24);
  return `${d} 天前`;
}

function fmtTime(iso: string): string {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return "—";
  return `${t.getMonth() + 1}/${t.getDate()} ${String(t.getHours()).padStart(2, "0")}:${String(
    t.getMinutes(),
  ).padStart(2, "0")}`;
}

/**
 * 走 SSE 跑一次 Agent。返回 done 事件的 data；错误按「客户端能看懂的话」抛出。
 * 不用 apiFetch：它会把响应体当 JSON 一次读完，用不了流式。
 */
async function runAgentStreaming(
  rangeDays: number,
  onStep: (step: AgentStep) => void,
  signal: AbortSignal,
): Promise<RunResult> {
  const res = await fetch(withSharecode("/api/admin/analytics?stream=1"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rangeDays }),
    signal,
  });
  const ct = res.headers.get("content-type") ?? "";

  if (isPlatformBlock(res, ct)) throw new Error("访问分享链接的凭证已失效，请刷新页面后重试");
  if (!res.ok || !ct.includes("text/event-stream") || !res.body) {
    // 限流（429）等错误仍然是 JSON 信封，把 message 取出来给用户看
    let msg = `请求失败（HTTP ${res.status}）`;
    try {
      const j = (await res.json()) as { message?: string };
      if (j?.message) msg = j.message;
    } catch {
      /* 非 JSON 响应，保留默认文案 */
    }
    throw new Error(msg);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let result: RunResult | null = null;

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
          | { type: "step"; step: AgentStep }
          | { type: "done"; data: RunResult }
          | { type: "error"; message?: string };
        if (payload.type === "step") onStep(payload.step);
        else if (payload.type === "done") result = payload.data;
        else throw new Error(payload.message || "分析失败，请稍后重试");
      }
    }
  }

  if (!result) throw new Error("连接中断，未收到完整结果，请重试");
  return result;
}

export function AdminAnalyticsAiPanel({
  initial,
  rangeDays,
}: {
  initial: StoredPlatformReport | null;
  rangeDays: number;
}) {
  const [current, setCurrent] = useState<StoredPlatformReport | null>(initial);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);
  /** 本轮运行中已到达的步骤（SSE 逐条追加） */
  const [liveSteps, setLiveSteps] = useState<AgentStep[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const [traceOpen, setTraceOpen] = useState(true);

  const abortRef = useRef<AbortController | null>(null);
  const startedRef = useRef(0);
  const traceRef = useRef<HTMLDivElement | null>(null);

  // 运行中计时：每 200ms 刷新一次「已用 X s」，让等待有刻度
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setElapsed((Date.now() - startedRef.current) / 1000);
    }, 200);
    return () => window.clearInterval(id);
  }, [running]);

  // 卸载时中止进行中的请求
  useEffect(() => () => abortRef.current?.abort(), []);

  const run = useCallback(async () => {
    if (running) return;
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    startedRef.current = Date.now();
    setRunning(true);
    setError(null);
    setDoneMsg(null);
    setLiveSteps([]);
    setElapsed(0);
    setTraceOpen(true);
    try {
      const data = await runAgentStreaming(
        rangeDays,
        (step) => setLiveSteps((prev) => (prev.some((s) => s.key === step.key) ? prev : [...prev, step])),
        ctrl.signal,
      );
      setCurrent({
        id: data.reportId,
        rangeDays: data.rangeDays,
        mode: data.mode,
        model: data.model,
        createdAt: data.createdAt,
        report: data.report,
        trace: data.trace,
      });
      setDoneMsg(
        `${data.mode === "agent" ? "AI 诊断" : "规则引擎"}完成 · 用时 ${((Date.now() - startedRef.current) / 1000).toFixed(1)}s · ${data.trace.length} 步`,
      );
    } catch (err) {
      if (ctrl.signal.aborted) return;
      setError(err instanceof Error && err.message ? err.message : "分析失败，请稍后重试");
    } finally {
      setRunning(false);
    }
  }, [rangeDays, running]);

  const r = current?.report;
  const isAgent = current?.mode === "agent";
  const doneKeys = new Set(liveSteps.map((s) => s.key));
  const activeStep = running ? STEPS.find((s) => !doneKeys.has(s.key)) : undefined;

  return (
    <section className="an-panel an-in" style={{ marginTop: 12 }} id="ai-panel">
      <div className="an-ai-head">
        <h3 className="an-ptitle an-ai-title" style={{ margin: 0 }}>
          <Brain size={17} strokeWidth={ICON_STROKE} className="an-hic" aria-hidden="true" />
          AI 分析 · 决策 · 建议
        </h3>
        {current && (
          <span className={`an-badge ${isAgent ? "agent" : "local"}`} title={isAgent ? `由 ${current.model} 生成并通过校验` : "模型不可用时的规则引擎兜底"}>
            <span className="pulse" aria-hidden="true" />
            {isAgent ? `AI 诊断 · ${current.model}` : "规则引擎兜底"}
          </span>
        )}
        {current && (
          <span className="an-ai-meta">
            <Clock size={11} strokeWidth={ICON_STROKE} aria-hidden="true" />
            {fmtTime(current.createdAt)} · {ago(current.createdAt)} · {current.rangeDays} 天窗口
          </span>
        )}
        <span style={{ flex: 1 }} />
        <button
          type="button"
          className="an-run"
          onClick={run}
          disabled={running}
          aria-busy={running}
          title={running ? "Agent 正在运行，完成后会逐条点亮步骤" : "运行平台 Agent：采集 → 聚合 → 信号 → 诊断 → 决策 → 组装 → 校验 → 落库"}
        >
          {running ? (
            <Loader2 size={14} strokeWidth={ICON_STROKE} className="an-spin-ic" aria-hidden="true" />
          ) : current ? (
            <RefreshCw size={14} strokeWidth={ICON_STROKE} aria-hidden="true" />
          ) : (
            <Play size={14} strokeWidth={ICON_STROKE} aria-hidden="true" />
          )}
          {running ? `调度 Agent 中… ${elapsed.toFixed(0)}s` : current ? "重新运行分析" : "运行 AI 分析"}
        </button>
      </div>

      {error && (
        <div className="an-msg err" role="alert">
          <AlertTriangle size={14} strokeWidth={ICON_STROKE} aria-hidden="true" />
          <span>{error}</span>
          <button type="button" className="an-retry" onClick={run} disabled={running}>
            <RefreshCw size={11} strokeWidth={ICON_STROKE} aria-hidden="true" />
            重试
          </button>
        </div>
      )}
      {doneMsg && (
        <div className="an-msg ok" role="status">
          <CheckCircle2 size={14} strokeWidth={ICON_STROKE} aria-hidden="true" />
          {doneMsg}
        </div>
      )}

      {!r && !running && (
        <div className="an-empty" style={{ padding: "26px 10px" }}>
          <b>还没有分析报告</b>
          点击右上角「运行 AI 分析」，Agent 会依次读取全站数据 → 识别信号 → 生成诊断 → 形成决策与建议 →
          校验数字一致性 → 落库，报告刷新后仍可回看。
        </div>
      )}

      {running && (
        <div aria-live="polite">
          <div className="an-prog" role="progressbar" aria-valuemin={0} aria-valuemax={STEPS.length} aria-valuenow={liveSteps.length}
            aria-label={`Agent 进度：${liveSteps.length}/${STEPS.length} 步`}>
            <i style={{ width: `${(liveSteps.length / STEPS.length) * 100}%` }} />
          </div>
          <div className="an-trace an-trace-live">
            {STEPS.map((s, i) => {
              const done = liveSteps.find((x) => x.key === s.key);
              const isActive = activeStep?.key === s.key;
              return (
                <div className={`an-step${isActive ? " is-active" : ""}${done ? " is-done" : ""}`} key={s.key}>
                  <span className={`dot ${done ? done.status : isActive ? "run" : "idle"}`} aria-hidden="true">
                    {done ? <StatusIcon status={done.status} size={10} /> : isActive ? <Loader2 size={10} strokeWidth={2} className="an-spin-ic" /> : i + 1}
                  </span>
                  <div className="body">
                    <div className="t">
                      {done?.title ?? s.title}
                      {done && <span className="ms">{done.ms}ms</span>}
                      {isActive && <span className="ms an-live-ms">已用时 {elapsed.toFixed(1)}s</span>}
                      <span className="tool">{done?.tool ?? s.tool}</span>
                    </div>
                    {done?.summary && <div className="s">{done.summary}</div>}
                  </div>
                </div>
              );
            })}
            <div className="an-msg" style={{ color: "var(--an-mute)" }}>
              <Cpu size={13} strokeWidth={ICON_STROKE} aria-hidden="true" />
              <span>已收到 {liveSteps.length}/{STEPS.length} 步回执；模型诊断通常需要 30~60 秒，期间可以先看上面的图表。</span>
            </div>
          </div>
        </div>
      )}

      {r && !running && (
        <>
          <div className="an-ai-banner">
            <div className="k">
              <Lightbulb size={12} strokeWidth={ICON_STROKE} aria-hidden="true" />
              结论
            </div>
            <div style={{ minWidth: 0 }}>
              <div className="h">{r.headline}</div>
              <div className="s">{r.summary}</div>
            </div>
          </div>

          {r.decisions.length > 0 && (
            <div className="an-ai-grid">
              <div>
                <div className="an-ptitle">
                  <h3>
                    <GitBranch size={14} strokeWidth={ICON_STROKE} className="an-hic" aria-hidden="true" />
                    AI 决策
                  </h3>
                  <span className="sub">做什么 · 为什么现在做 · 预期影响</span>
                </div>
                {r.decisions.map((d, i) => (
                  <div className="an-decision" key={i}>
                    <div className="idx">{String(i + 1).padStart(2, "0")}</div>
                    <div className="body">
                      <div className="t">
                        {d.title}
                        <span className="type">{d.type}</span>
                      </div>
                      <div className="r">{d.rationale}</div>
                      {d.impact && <div className="i">{d.impact}</div>}
                    </div>
                  </div>
                ))}
              </div>
              <div>
                <div className="an-ptitle">
                  <h3>
                    <ListChecks size={14} strokeWidth={ICON_STROKE} className="an-hic" aria-hidden="true" />
                    AI 建议
                  </h3>
                  <span className="sub">谁来做 · 做什么 · 怎么验证</span>
                </div>
                <table className="an-act">
                  <thead>
                    <tr>
                      <th>建议</th>
                      <th>负责</th>
                      <th>优先级</th>
                      <th>验证指标</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.actions.map((a, i) => (
                      <tr key={i}>
                        <td className="t">
                          {a.title}
                          <div style={{ fontWeight: 400, fontSize: 10.5, color: "var(--an-soft)", marginTop: 2 }}>
                            {a.detail}
                          </div>
                        </td>
                        <td>
                          <span className="own">{a.owner}</span>
                        </td>
                        <td>
                          <span className={`pri ${a.priority === "high" ? "high" : "norm"}`}>
                            {a.priority === "high" ? "高" : "常规"}
                          </span>
                        </td>
                        <td className="m">{a.metric}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {r.followUp && (
            <div className="an-follow">
              <b>
                <Clock size={11} strokeWidth={ICON_STROKE} aria-hidden="true" />
                复查
              </b>
              {r.followUp}
            </div>
          )}

          {current && current.trace.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <div className="an-ptitle an-trace-head" style={{ marginBottom: 6 }}>
                <h3>
                  <Workflow size={14} strokeWidth={ICON_STROKE} className="an-hic" aria-hidden="true" />
                  工作流轨迹
                </h3>
                <span className="sub">
                  共 {current.trace.length} 步 · 每步耗时与状态
                </span>
                <span className="tail an-trace-sub">
                  <span title="数字与快照一致校验"><ShieldCheck size={11} strokeWidth={ICON_STROKE} aria-hidden="true" /> 校验通过</span>
                </span>
                <button
                  type="button"
                  className="an-fold"
                  onClick={() => setTraceOpen((v) => !v)}
                  aria-expanded={traceOpen}
                  aria-controls="an-trace-list"
                >
                  <ChevronDown size={13} strokeWidth={ICON_STROKE} aria-hidden="true" className={traceOpen ? "rot" : ""} />
                  {traceOpen ? "收起" : "展开"}
                </button>
              </div>
              {traceOpen && (
                <div className="an-trace" id="an-trace-list" ref={traceRef}>
                  {current.trace.map((s, i) => (
                    <div className="an-step is-done" key={s.seq} style={{ animationDelay: `${Math.min(i * 40, 240)}ms` }}>
                      <span className={`dot ${s.status}`} aria-hidden="true">
                        {s.seq}
                      </span>
                      <div className="body">
                        <div className="t">
                          {s.title}
                          <span className="ms">{s.ms}ms</span>
                          <span className="tool">{s.tool}</span>
                          <span className={`st ${s.status}`}>
                            <StatusIcon status={s.status} size={10} />
                            {STATUS_LABEL[s.status] ?? s.status}
                          </span>
                        </div>
                        <div className="s">{s.summary}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
