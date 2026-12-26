"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api-client";

import { Button } from "@/components/ui/button";

/**
 * 班级学情 Agent 面板。
 *
 * 与个人版 /insights 的 AI 面板不同：这里跑的是**整条工作流**（采集 → 聚合 →
 * 信号 → 诊断 → 组装 → 校验 → 落库），不是一段流式文字。
 * 因此 UI 也分成两块：
 *   1. 诊断报告：结论 / 三条优先级 / 行动项清单（可执行、带负责人与验证指标）。
 *   2. 工作流轨迹：每一步做了什么、耗时多少、是否走了降级 —— 让「这是一条
 *      完整链路」看得见，而不是一个黑盒吐字。
 */

export type StoredReport = {
  id: string;
  rangeDays: number;
  mode: string;
  model: string;
  createdAt: string;
  report: {
    headline: string;
    summary: string;
    priorities: { title: string; why: string; evidence: string }[];
    actions: { title: string; detail: string; owner: string; priority: string; metric: string }[];
    followUp: string;
    focus?: { email: string; name: string | null; reason: string }[];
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

const LEVEL_STYLE: Record<string, string> = {
  critical: "border-wrong/40 bg-wrong-soft text-wrong",
  warn: "border-accent/30 bg-accent-soft text-accent",
  info: "border-line bg-paper-deep text-ink-soft",
};

const STATUS_LABEL: Record<string, string> = {
  done: "完成",
  fallback: "降级",
  warn: "提示",
};

export function ClassAgentPanel({
  classId,
  initial,
  rangeDays,
}: {
  classId: string;
  initial: StoredReport | null;
  rangeDays: number;
}) {
  const router = useRouter();
  const [current, setCurrent] = useState<StoredReport | null>(initial);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showTrace, setShowTrace] = useState(false);

  const run = async () => {
    if (running) return;
    setRunning(true);
    setError(null);
    try {
      // POST 返回的是 Agent 执行结果（reportId），面板统一用 StoredReport（id）渲染
      const data = await apiFetch<{
        reportId: string;
        rangeDays: number;
        mode: string;
        model: string;
        createdAt: string;
        report: StoredReport["report"];
        trace: StoredReport["trace"];
      }>("/api/admin/classes/" + classId + "/analyze", {
        method: "POST",
        body: JSON.stringify({ rangeDays }),
      });
      setCurrent({
        id: data.reportId,
        rangeDays: data.rangeDays,
        mode: data.mode,
        model: data.model,
        createdAt: data.createdAt,
        report: data.report,
        trace: data.trace,
      });
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "分析失败，请稍后再试");
    } finally {
      setRunning(false);
    }
  };

  const report = current?.report ?? null;
  const isAgent = current?.mode === "agent";

  return (
    <section className="rounded-[10px] border border-line bg-surface px-5 py-5">
      {/* 头部 */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="font-serif text-[17px] text-ink">AI 学情分析与教学方案</h2>
            {current && (
              <span
                className={`rounded-full border px-2 py-0.5 text-[10px] ${
                  isAgent
                    ? "border-correct/40 bg-correct-soft text-correct"
                    : "border-line bg-paper-deep text-ink-mute"
                }`}
                title={
                  isAgent
                    ? `由大模型 ${current.model} 生成，数字取自班级真实快照`
                    : "本次由本地规则引擎归纳（模型不可用时自动降级）"
                }
              >
                {isAgent ? "AI 诊断" : "规则引擎"}
              </span>
            )}
          </div>
          <p className="mt-1 text-[11.5px] leading-relaxed text-ink-mute">
            Agent 工作流：采集成员 → 聚合 {rangeDays} 天学情 → 识别信号 → 生成诊断与方案 → 校验数字 → 落库
          </p>
        </div>
        <Button
          variant="bare"
          size="auto"
          type="button"
          onClick={run}
          disabled={running}
          className="shrink-0 rounded-full bg-accent px-4 py-1.5 text-[12px] text-white transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {running ? "运行中…" : current ? "重新运行 Agent" : "运行 Agent 分析"}
        </Button>
      </div>

      {error && (
        <p className="mt-3 rounded-[8px] bg-wrong-soft/70 px-3 py-2 text-[12px] text-wrong">{error}</p>
      )}

      {running && (
        <div className="mt-4 space-y-2">
          {[
            "正在读取班级与成员名单",
            `正在聚合近 ${rangeDays} 天作答、词库与活跃`,
            "正在识别学情信号",
            "正在生成诊断与教学方案",
            "正在校验数字一致性并落库",
          ].map((step, i) => (
            <div key={step} className="flex items-center gap-2 text-[12px] text-ink-soft">
              <span
                className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-accent"
                style={{ animationDelay: `${i * 160}ms` }}
              />
              {step}
            </div>
          ))}
        </div>
      )}

      {!current && !running && !error && (
        <p className="mt-4 text-[12px] leading-relaxed text-ink-mute">
          点击「运行 Agent 分析」，会按当前统计窗口汇总全班真实数据（作答、正确率、题型、活跃、词库），
          先识别出确定的学情信号，再交给大模型写诊断与可执行的教学方案，最后核对报告里的数字与数据是否一致。
          模型不可用时会自动改用本地规则引擎，并如实标注。
        </p>
      )}

      {current && report && !running && (
        <div className="mt-5">
          {/* 报告头部 */}
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-3">
            <p className="font-serif text-[16px] leading-snug text-ink">{report.headline}</p>
            <span className="font-mono text-[10.5px] text-ink-mute">
              {new Date(current.createdAt).toLocaleString("zh-CN", {
                month: "2-digit",
                day: "2-digit",
                hour: "2-digit",
                minute: "2-digit",
              })}{" "}
              · {current.rangeDays} 天窗口
            </span>
          </div>

          {/* 信号标签 */}
          {report.signals && report.signals.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {report.signals.map((s) => (
                <span
                  key={s.code}
                  className={`rounded-full border px-2 py-0.5 text-[10.5px] ${LEVEL_STYLE[s.level] ?? LEVEL_STYLE.info}`}
                  title={s.text}
                >
                  {s.text}
                </span>
              ))}
            </div>
          )}

          {/* 总结 */}
          <div className="mt-4 space-y-3">
            {report.summary.split(/\n{2,}/).map((para, i) => (
              <p key={i} className="text-[12.5px] leading-[1.9] text-ink-soft">
                {para}
              </p>
            ))}
          </div>

          {/* 优先级 */}
          {report.priorities.length > 0 && (
            <div className="mt-5">
              <h3 className="text-[11px] tracking-[0.12em] text-ink-mute">问题优先级</h3>
              <ol className="mt-2 space-y-2.5">
                {report.priorities.map((p, i) => (
                  <li key={i} className="flex gap-3 rounded-[8px] border border-line-soft bg-paper px-3 py-2.5">
                    <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-ink font-mono text-[10.5px] text-paper">
                      {i + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-[12.5px] text-ink">
                        {p.title}
                        <span className="ml-2 rounded-full border border-line px-1.5 py-px font-mono text-[10px] text-ink-mute">
                          {p.evidence}
                        </span>
                      </p>
                      <p className="mt-1 text-[11.5px] leading-relaxed text-ink-mute">{p.why}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {/* 行动项 */}
          {report.actions.length > 0 && (
            <div className="mt-5">
              <h3 className="text-[11px] tracking-[0.12em] text-ink-mute">行动方案</h3>
              <div className="mt-2 overflow-x-auto border-t border-line">
                <table className="w-full text-left text-[12px]">
                  <thead className="text-[10.5px] tracking-wider text-ink-mute">
                    <tr className="border-b border-line">
                      <th className="py-2 pr-3 font-normal">行动</th>
                      <th className="py-2 pr-3 font-normal">怎么做</th>
                      <th className="py-2 pr-3 font-normal">负责</th>
                      <th className="py-2 pr-3 font-normal">验证指标</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.actions.map((a, i) => (
                      <tr key={i} className="border-b border-line/60 align-top">
                        <td className="py-2.5 pr-3">
                          <span className="text-ink">{a.title}</span>
                          {a.priority === "high" && (
                            <span className="ml-1.5 rounded-full border border-accent/30 bg-accent-soft px-1.5 py-px text-[10px] text-accent">
                              高
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 text-[11.5px] leading-relaxed text-ink-soft">{a.detail}</td>
                        <td className="whitespace-nowrap py-2.5 pr-3 text-[11px] text-ink-mute">{a.owner}</td>
                        <td className="py-2.5 pr-3 text-[11px] leading-relaxed text-ink-mute">{a.metric}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {report.followUp && (
                <p className="mt-3 rounded-[8px] bg-paper-deep/60 px-3 py-2 text-[11.5px] leading-relaxed text-ink-soft">
                  复查建议：{report.followUp}
                </p>
              )}
            </div>
          )}

          {/* 重点关注学生 */}
          {report.focus && report.focus.length > 0 && (
            <div className="mt-5">
              <h3 className="text-[11px] tracking-[0.12em] text-ink-mute">
                需要重点关注的学生（{report.focus.length}）
              </h3>
              <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
                {report.focus.map((f) => (
                  <li
                    key={f.email}
                    className="flex items-baseline justify-between gap-2 rounded-[8px] border border-line-soft px-3 py-1.5 text-[11.5px]"
                  >
                    <span className="min-w-0 truncate font-mono text-ink">
                      {f.name ? `${f.name} · ` : ""}
                      {f.email}
                    </span>
                    <span className="shrink-0 text-ink-mute">{f.reason}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* 工作流轨迹 */}
          {current.trace.length > 0 && (
            <div className="mt-5 border-t border-line pt-3">
              <button
                type="button"
                onClick={() => setShowTrace((v) => !v)}
                className="flex items-center gap-1.5 text-[11.5px] text-ink-soft hover:text-ink"
              >
                <span className="font-mono text-[10px] text-ink-mute">{showTrace ? "▾" : "▸"}</span>
                工作流轨迹（{current.trace.length} 步）
                <span className="text-[10.5px] text-ink-mute">· 点击{showTrace ? "收起" : "展开"}</span>
              </button>
              {showTrace && (
                <ol className="mt-2.5 space-y-1.5">
                  {current.trace.map((s) => (
                    <li
                      key={s.seq}
                      className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 rounded-[8px] border border-line-soft px-3 py-2 text-[11.5px]"
                    >
                      <span className="font-mono text-[10px] text-ink-mute">
                        {String(s.seq).padStart(2, "0")}
                      </span>
                      <span className="text-ink">{s.title}</span>
                      <span className="rounded-full border border-line px-1.5 py-px font-mono text-[9.5px] text-ink-mute">
                        {s.tool}
                      </span>
                      <span
                        className={`rounded-full px-1.5 py-px text-[9.5px] ${
                          s.status === "fallback"
                            ? "bg-accent-soft text-accent"
                            : s.status === "warn"
                              ? "bg-mark text-ink-soft"
                              : "bg-paper-deep text-ink-mute"
                        }`}
                      >
                        {STATUS_LABEL[s.status] ?? s.status}
                      </span>
                      <span className="ml-auto font-mono text-[10px] text-ink-mute">{s.ms} ms</span>
                      <span className="w-full text-[11px] leading-relaxed text-ink-mute">{s.summary}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
