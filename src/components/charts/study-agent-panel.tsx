"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  BrainCircuit,
  CheckCircle2,
  Clock,
  Loader2,
  Play,
  RefreshCw,
  Sparkles,
  Workflow,
} from "lucide-react";
import { isPlatformBlock, withSharecode } from "@/lib/share-code";
import type { AgentAction } from "@/lib/agent-actions";
import { AiFeedbackButtons } from "@/components/ai/feedback-buttons";

/**
 * 学生端「学习 Agent」控制台（客户端组件 · 纸上工作流 + 深墨终端）。
 *
 * 走 /api/insights/agent 的 SSE 工作流：
 *   insights：读取作答与词库 → 汇总统计 → 定位薄弱点 → 排学习计划 → 生成诊断
 *   vocab   ：读取词库快照 → 汇总复习流水 → 预测到期 → 找易忘词 → 生成建议
 *   mistakes：读取错题本 → 汇总分布与易误选选项 → 定位失分题型 → 排攻坚计划 → 生成错因诊断
 *
 * 布局拆成左右两栏，像一份带示波器窗的实验报告：
 *   左：工作流时间线（每步状态、工具名、耗时、真实摘要）；
 *   右：终端式输出区（流式诊断文字 + 光标 + 模式/字数/用时）。
 *
 * 全部样式走 .sd-*（student-data-css.ts）；左侧工作流在暖纸上，右侧终端输出是深墨块；
 * 不引入任何第三方库。
 */

const ICON_STROKE = 1.7;

type StepDef = { key: string; title: string; tool: string };

type LiveStep = {
  seq: number;
  key: string;
  title: string;
  tool: string;
  status: string;
  summary: string;
  ms: number;
};

type DoneMeta = {
  scope: string;
  days: number;
  mode: "live" | "local";
  model: string;
  elapsedMs: number;
  chars: number;
};

const INSIGHTS_STEPS: StepDef[] = [
  { key: "read", title: "读取作答流水与词库快照", tool: "answers.load" },
  { key: "aggregate", title: "汇总正确率、题型与到期压力", tool: "stats.profile" },
  { key: "diagnose", title: "定位薄弱题型与错选陷阱", tool: "rules.diagnose" },
  { key: "plan", title: "生成学习计划", tool: "plan.build" },
  { key: "advise", title: "生成 AI 诊断结论", tool: "llm.diagnose" },
];

const VOCAB_STEPS: StepDef[] = [
  { key: "read", title: "读取词库快照与复习流水", tool: "vocab.snapshot" },
  { key: "logs", title: "汇总复习正确率与连续天数", tool: "vocab.logs" },
  { key: "forecast", title: "预测未来 7 天到期压力", tool: "vocab.forecast" },
  { key: "hardest", title: "找出最易遗忘的词", tool: "vocab.hardest" },
  { key: "advise", title: "生成复习建议", tool: "llm.coach" },
];

const MISTAKE_STEPS: StepDef[] = [
  { key: "read", title: "读取错题本与作答流水", tool: "mistakes.load" },
  { key: "aggregate", title: "汇总错题分布与易误选选项", tool: "mistakes.stats" },
  { key: "diagnose", title: "定位薄弱题型与失分原因", tool: "rules.mistake" },
  { key: "plan", title: "生成错题攻坚计划", tool: "plan.mistake" },
  { key: "advise", title: "生成错因诊断与改进计划", tool: "llm.mistakes" },
];

const isSettled = (s: LiveStep | undefined) =>
  Boolean(s && (s.status === "done" || s.status === "fallback" || s.status === "warn"));

export function StudyAgentPanel({
  scope,
  days = 30,
}: {
  scope: "insights" | "vocab" | "mistakes";
  days?: number;
}) {
  const steps = scope === "insights" ? INSIGHTS_STEPS : scope === "vocab" ? VOCAB_STEPS : MISTAKE_STEPS;
  const agentTitle = scope === "insights" ? "学习诊断 Agent" : scope === "vocab" ? "单词复习 Agent" : "错题诊断 Agent";
  const [live, setLive] = useState<Record<string, LiveStep>>({});
  const [running, setRunning] = useState(false);
  const [text, setText] = useState("");
  const [actions, setActions] = useState<AgentAction[]>([]);
  const [execMsg, setExecMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [meta, setMeta] = useState<DoneMeta | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const abortRef = useRef<AbortController | null>(null);
  const startedRef = useRef(0);
  const textEndRef = useRef<HTMLDivElement | null>(null);

  // 运行中计时：每 200ms 刷新一次已用秒数，让等待有刻度
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setElapsed((Date.now() - startedRef.current) / 1000);
    }, 200);
    return () => window.clearInterval(id);
  }, [running]);

  // 卸载时中止进行中的请求
  useEffect(() => () => abortRef.current?.abort(), []);

  // 流式文本增长时，把输出区滚进视野（只滚最近一次，不做全局 scrollIntoView 抢页面）
  useEffect(() => {
    if (!running || !text) return;
    textEndRef.current?.scrollIntoView({ block: "nearest" });
  }, [text, running]);

  const run = useCallback(async () => {
    if (running) return;
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    startedRef.current = Date.now();
    setRunning(true);
    setError(null);
    setText("");
    setMeta(null);
    setLive({});
    setActions([]);
    setExecMsg(null);
    setElapsed(0);

    try {
      const res = await fetch(withSharecode("/api/insights/agent"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope, days }),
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
              | { type: "step"; step: LiveStep }
              | { type: "delta"; text: string }
              | { type: "actions"; actions: AgentAction[] }
              | { type: "done"; data: DoneMeta }
              | { type: "error"; message?: string };
            if (payload.type === "step") {
              const s = payload.step;
              setLive((prev) => ({ ...prev, [s.key]: s }));
            } else if (payload.type === "delta") {
              acc += payload.text;
              setText(acc);
            } else if (payload.type === "actions") {
              setActions(payload.actions ?? []);
            } else if (payload.type === "done") {
              setMeta(payload.data);
            } else if (payload.type === "error") {
              throw new Error(payload.message || "Agent 运行出错，请稍后重试");
            }
          }
        }
      }
      if (!acc.trim()) throw new Error("没有收到诊断内容，请重试");
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      setError((e as Error).message || "Agent 运行出错，请稍后重试");
    } finally {
      setRunning(false);
    }
  }, [days, running, scope]);

  /** 一键执行（本地）：导出全文 / 复制全文 —— 不再打一次后端 */
  const runExec = useCallback(
    (kind: "export-report" | "copy-report") => {
      if (!text.trim()) return;
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
      if (kind === "export-report") {
        const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `agent-${scope}-${stamp}.txt`;
        a.click();
        URL.revokeObjectURL(url);
        setExecMsg("已下载诊断全文");
      } else {
        navigator.clipboard
          .writeText(text)
          .then(() => setExecMsg("已复制到剪贴板"))
          .catch(() => setExecMsg("复制失败，请手动全选正文复制"));
      }
      window.setTimeout(() => setExecMsg(null), 2400);
    },
    [scope, text],
  );

  const doneCount = steps.filter((s) => isSettled(live[s.key])).length;
  const firstPending = steps.find((s) => !isSettled(live[s.key]));
  const activeKey = running ? firstPending?.key : undefined;
  const pct = Math.round((doneCount / steps.length) * 100);

  return (
    <section
      className="sd-panel sd-panel--glow sd-rise"
      aria-label={agentTitle}
    >
      <div className="sd-agent-bar">
        <div className="min-w-0">
          <div className="sd-ph-l" style={{ flexWrap: "wrap", rowGap: 6 }}>
            <span className="sd-code">AGENT</span>
            <span className="sd-ic sd-tone-cyan" aria-hidden="true">
              <BrainCircuit size={14} strokeWidth={ICON_STROKE} />
            </span>
            <h2 className="sd-htitle">{agentTitle}</h2>
            <span
              className={`sd-badge ${
                running ? "sd-badge--run" : meta ? "sd-badge--done" : "sd-badge--warn"
              }`}
            >
              <i aria-hidden="true" />
              {running ? "AGENT RUNNING" : meta ? "AGENT DONE" : "AGENT STANDBY"}
            </span>
          </div>
          <p className="sd-sub" style={{ maxWidth: "68ch" }}>
            {scope === "insights"
              ? "自动跑完「读取 → 汇总 → 诊断 → 排计划 → 写建议」五步工作流，结论只引用你的真实记录"
              : scope === "vocab"
                ? "自动跑完「读快照 → 理流水 → 测到期 → 找难词 → 给建议」五步工作流，只针对你的词库说话"
                : "自动跑完「读错题 → 汇总分布 → 定位失分 → 排攻坚计划 → 写诊断」五步工作流，结论只引用你错题本里的真实记录"}
          </p>
        </div>
        <button
          type="button"
          onClick={run}
          disabled={running}
          aria-busy={running}
          className="sd-run"
        >
          {running ? (
            <Loader2 size={13} strokeWidth={2} className="animate-spin" aria-hidden="true" />
          ) : meta ? (
            <RefreshCw size={13} strokeWidth={ICON_STROKE} aria-hidden="true" />
          ) : (
            <Play size={13} strokeWidth={ICON_STROKE} aria-hidden="true" />
          )}
          {running ? `Agent 运行中 ${elapsed.toFixed(0)}s` : meta ? "重新运行" : "启动 Agent"}
        </button>
      </div>

      {error && (
        <div role="alert" className="sd-agent-msg">
          <AlertTriangle size={14} strokeWidth={ICON_STROKE} aria-hidden="true" />
          <span>{error}</span>
          <button type="button" onClick={run} disabled={running}>
            重试
          </button>
        </div>
      )}

      <div className="sd-agent-grid">
        {/* ---------- 左：工作流时间线 ---------- */}
        <div className="sd-flow">
          <div className="sd-flow-head">
            <span className="t">
              <Workflow size={12} strokeWidth={ICON_STROKE} aria-hidden="true" />
              AGENT WORKFLOW
            </span>
            <span className="m">
              {doneCount}/{steps.length} 步
              {meta ? ` · ${meta.elapsedMs}ms` : running ? ` · ${elapsed.toFixed(1)}s` : ""}
            </span>
          </div>
          <div
            className="sd-flow-bar"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={steps.length}
            aria-valuenow={doneCount}
            aria-label={`Agent 工作流进度 ${doneCount}/${steps.length}`}
          >
            <i style={{ width: `${pct}%` }} />
          </div>

          <ol className="sd-steps">
            {steps.map((s, i) => {
              const got = live[s.key];
              const done = isSettled(got);
              const warn = done && got?.status === "warn";
              const active = activeKey === s.key;
              return (
                <li key={s.key} className="sd-step">
                  {i < steps.length - 1 && (
                    <span aria-hidden="true" className={`sd-step-line${done ? " on" : ""}`} />
                  )}
                  <span
                    aria-hidden="true"
                    className={`sd-step-dot${done ? (warn ? " warn" : " done") : active ? " run" : ""}`}
                  >
                    {done ? (
                      warn ? (
                        <AlertTriangle size={10} strokeWidth={2} />
                      ) : (
                        <CheckCircle2 size={12} strokeWidth={2} />
                      )
                    ) : active ? (
                      <Loader2 size={11} strokeWidth={2} className="animate-spin" />
                    ) : (
                      i + 1
                    )}
                  </span>
                  <div className="sd-step-body">
                    <div className="sd-step-top">
                      <span className={`sd-step-title${done || active ? " on" : ""}`}>
                        {got?.title ?? s.title}
                      </span>
                      <code className="sd-tool">{got?.tool ?? s.tool}</code>
                      {got && isSettled(got) ? (
                        <span className="sd-ms">
                          <Clock size={9} strokeWidth={ICON_STROKE} aria-hidden="true" />
                          {got.ms > 0 ? `${got.ms}ms` : "<1ms"}
                        </span>
                      ) : active ? (
                        <span className="sd-ms run">running…</span>
                      ) : null}
                    </div>
                    {got?.summary && <p className="sd-step-sum">{got.summary}</p>}
                  </div>
                </li>
              );
            })}
          </ol>
        </div>

        {/* ---------- 右：终端式输出 ---------- */}
        <div className="sd-term">
          <div className="sd-term-head">
            <span className="sd-term-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <Sparkles size={11} strokeWidth={ICON_STROKE} style={{ color: "var(--sd-teal)" }} aria-hidden="true" />
            AGENT OUTPUT · {scope === "mistakes" ? "错因诊断 · 改进计划" : "诊断"}
            <span className="sd-term-meta">
              {meta
                ? `${meta.mode === "live" ? `AI · ${meta.model}` : "规则引擎兜底"} · ${meta.chars} 字 · ${(meta.elapsedMs / 1000).toFixed(1)}s`
                : running
                  ? "streaming…"
                  : "idle"}
            </span>
          </div>
          {text ? (
            <div className="sd-term-body" aria-live="polite">
              {text}
              {running && <span className="sd-caret" aria-hidden="true" />}
              <span ref={textEndRef} />
            </div>
          ) : (
            <div className="sd-term-empty">
              {running
                ? "Agent 正在依次核对你的记录并生成诊断，结果会逐字出现在这里…"
                : meta
                  ? "本次没有拿到诊断正文，请点「重新运行」。"
                  : scope === "mistakes"
                    ? "点击「启动 Agent」，它会先跑完左侧五步工作流，再给出错因诊断与接下来几天的错题攻坚计划。"
                    : "点击「启动 Agent」，它会先跑完左侧五步工作流，再用文字告诉你当前最该补什么、今天先做哪件事。"}
            </div>
          )}
        </div>
      </div>

      {/* ---------- 一键执行：确定性动作芯片（链接直达 / 本地导出复制） ---------- */}
      {actions.length > 0 && !running && (
        <div className="sd-actions" role="group" aria-label="Agent 建议一键执行">
          <span className="sd-actions-label">一键执行</span>
          {actions.map((a) =>
            a.kind === "link" && a.href ? (
              <a
                key={a.id}
                href={a.href}
                className="sd-action-chip"
                title={a.hint}
              >
                {a.label}
              </a>
            ) : a.kind === "exec" && a.exec ? (
              <button
                key={a.id}
                type="button"
                className="sd-action-chip sd-action-chip--exec"
                title={a.hint}
                onClick={() => runExec(a.exec!)}
              >
                {a.label}
              </button>
            ) : null,
          )}
          {execMsg && (
            <span className="sd-actions-msg" role="status">
              {execMsg}
            </span>
          )}
        </div>
      )}

      {/* ---------- AI 输出反馈（举报闭环）：有用 / 有问题 → AiFeedback → 管理端 ---------- */}
      {!running && (text || actions.length > 0) && (
        <div className="mt-1.5">
          <AiFeedbackButtons surface="agent" />
        </div>
      )}
    </section>
  );
}
