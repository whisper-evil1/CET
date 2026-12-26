import { AdminHudHeader } from "@/components/admin-hud-header";
import { ANALYTICS_CSS, ANALYTICS_FONTS } from "@/components/admin-analytics-theme";
import { requireAdminPage } from "@/lib/admin";
import { aiCallStats, feedbackStats, recentAiCalls } from "@/lib/ai-audit";

export const dynamic = "force-dynamic";
export const metadata = { title: "AI 审计 · 阅栈 AI" };

/**
 * 管理后台 · AI 调用审计（模型 / 耗时 / token / 结果）。
 *
 * 服务端直出、零客户端 JS（与后台其他页一致）：
 *   - 上方 KPI：近 7 天调用次数、平均耗时、token 用量、错误数、安全命中；
 *   - 下方明细表：时间 / 入口 / 模型 / 模式 / 状态 / 耗时 / token / 工具次数 / 安全标记。
 * 数字全部来自 AiCallLog 真实落库，不画假数据。
 */

const fmtTime = (iso: string | Date) =>
  new Date(iso).toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

const STATUS_META: Record<string, { label: string; color: string }> = {
  ok: { label: "正常", color: "var(--an-green)" },
  error: { label: "失败", color: "var(--an-red)" },
  blocked: { label: "输入拦截", color: "var(--an-amber)" },
  moderated: { label: "输出审核", color: "var(--an-amber)" },
};

const MODE_META: Record<string, string> = {
  live: "真实模型",
  mock: "模拟流",
  local: "本地规则",
  fallback: "降级",
};

function parseFlags(raw: string | null): { code: string; severity?: string }[] {
  if (!raw || raw === "[]") return [];
  try {
    const arr = JSON.parse(raw) as { code: string; severity?: string }[];
    return Array.isArray(arr) ? arr.slice(0, 4) : [];
  } catch {
    return [];
  }
}

export default async function AdminAiLogsPage() {
  const admin = await requireAdminPage();
  const [logs, stats, fb] = await Promise.all([
    recentAiCalls(100),
    aiCallStats(7),
    feedbackStats(7),
  ]);

  const totals = stats.bySurface.reduce(
    (acc, s) => ({
      count: acc.count + s.count,
      tokens: acc.tokens + s.tokens,
      errors: acc.errors + s.errors,
      safety: acc.safety + s.safetyHits,
    }),
    { count: 0, tokens: 0, errors: 0, safety: 0 },
  );
  const avgMs = stats.bySurface.length
    ? Math.round(
        stats.bySurface.reduce((s, x) => s + x.avgMs * x.count, 0) /
          Math.max(1, totals.count),
      )
    : 0;

  return (
    <div className="hud-root">
      <style dangerouslySetInnerHTML={{ __html: ANALYTICS_FONTS + ANALYTICS_CSS }} />

      <div className="an-shell">
        <AdminHudHeader active="ailogs" />

        <section className="an-head">
          <div className="left">
            <div className="an-eyebrow">AI Call Audit</div>
            <h1>AI 调用审计</h1>
            <p>
              每次模型调用（含降级）都会落一条记录：模型 / 耗时 / token / 结果 / 安全标记。
              token 优先取上游 usage，缺失时按字符估算；审计失败不阻断答疑。
            </p>
          </div>
          <div className="right">
            <span className="an-chip on">近 7 天 · {totals.count} 次</span>
            <span className="an-chip">操作人 {admin.userId ?? admin.email ?? "admin"}</span>
          </div>
        </section>

        {/* KPI */}
        <section className="an-kpi-grid" style={{ marginTop: 14 }}>
          <div className="an-kpi-card">
            <div className="an-eyebrow">Calls · 7d</div>
            <div style={{ fontSize: 28, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{totals.count}</div>
            <div style={{ color: "var(--an-mute)", fontSize: 11.5 }}>调用总次数（含 mock / 降级）</div>
          </div>
          <div className="an-kpi-card">
            <div className="an-eyebrow">Avg Latency</div>
            <div style={{ fontSize: 28, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{avgMs}<span style={{ fontSize: 13, color: "var(--an-mute)", marginLeft: 4 }}>ms</span></div>
            <div style={{ color: "var(--an-mute)", fontSize: 11.5 }}>按次数加权平均耗时</div>
          </div>
          <div className="an-kpi-card">
            <div className="an-eyebrow">Tokens · 7d</div>
            <div style={{ fontSize: 28, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{totals.tokens.toLocaleString()}</div>
            <div style={{ color: "var(--an-mute)", fontSize: 11.5 }}>prompt + completion 合计</div>
          </div>
          <div className="an-kpi-card">
            <div className="an-eyebrow">Error / Safety</div>
            <div style={{ fontSize: 28, fontWeight: 700, fontVariantNumeric: "tabular-nums", color: totals.errors + totals.safety > 0 ? "var(--an-amber)" : "var(--an-ink)" }}>
              {totals.errors}<span style={{ color: "var(--an-mute)", margin: "0 6px" }}>/</span>{totals.safety}
            </div>
            <div style={{ color: "var(--an-mute)", fontSize: 11.5 }}>失败次数 / 安全标记命中</div>
          </div>
          <div className="an-kpi-card">
            <div className="an-eyebrow">Feedback · 7d</div>
            <div style={{ fontSize: 28, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
              {fb.helpful}
              <span style={{ color: "var(--an-mute)", margin: "0 6px" }}>/</span>
              <span style={{ color: fb.problem > 0 ? "var(--an-amber)" : "inherit" }}>{fb.problem}</span>
            </div>
            <div style={{ color: "var(--an-mute)", fontSize: 11.5 }}>
              有用 / 举报（举报率 {fb.problemRate}）
            </div>
          </div>
        </section>

        {/* 反馈闭环：举报分布 */}
        {fb.total > 0 && (
          <section className="an-panel" style={{ marginTop: 14, padding: "14px 18px" }}>
            <div className="an-eyebrow" style={{ marginBottom: 10 }}>
              反馈闭环 · 7d（举报用于回炉提示词与安全规则）
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
              {fb.bySurface.map((s) => (
                <div
                  key={s.surface}
                  style={{
                    border: "1px solid var(--an-line)",
                    borderRadius: 8,
                    padding: "10px 14px",
                    minWidth: 150,
                    background: "var(--an-panel2)",
                  }}
                >
                  <div style={{ fontSize: 12, color: "var(--an-cyan)" }}>{s.surface}</div>
                  <div style={{ fontSize: 18, fontWeight: 700, fontVariantNumeric: "tabular-nums", marginTop: 2 }}>
                    {s.helpful} <span style={{ color: "var(--an-mute)", fontSize: 12 }}>有用</span>
                    {" · "}
                    <span style={{ color: s.problem > 0 ? "var(--an-amber)" : "inherit" }}>{s.problem}</span>
                    <span style={{ color: "var(--an-mute)", fontSize: 12 }}> 举报</span>
                  </div>
                </div>
              ))}
              {fb.byReason.map((r) => (
                <div
                  key={r.reason}
                  style={{
                    border: "1px solid var(--an-line)",
                    borderRadius: 8,
                    padding: "10px 14px",
                    minWidth: 120,
                    background: "var(--an-panel2)",
                  }}
                >
                  <div style={{ fontSize: 12, color: "var(--an-mute)" }}>
                    {{ wrong: "答案错", unsafe: "不当内容", irrelevant: "答非所问", other: "其它" }[r.reason] ?? r.reason}
                  </div>
                  <div style={{ fontSize: 18, fontWeight: 700, fontVariantNumeric: "tabular-nums", marginTop: 2 }}>{r.n}</div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 分入口统计 */}
        {stats.bySurface.length > 0 && (
          <section className="an-panel" style={{ marginTop: 14, padding: "14px 18px" }}>
            <div className="an-eyebrow" style={{ marginBottom: 10 }}>By Surface · 7d</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
              {stats.bySurface.map((s) => (
                <div
                  key={s.surface}
                  style={{
                    border: "1px solid var(--an-line)",
                    borderRadius: 8,
                    padding: "10px 14px",
                    minWidth: 150,
                    background: "var(--an-panel2)",
                  }}
                >
                  <div style={{ fontSize: 12, color: "var(--an-cyan)" }}>{s.surface}</div>
                  <div style={{ fontSize: 20, fontWeight: 700, fontVariantNumeric: "tabular-nums", marginTop: 2 }}>
                    {s.count}
                    <span style={{ fontSize: 11, color: "var(--an-mute)", fontWeight: 400, marginLeft: 6 }}>
                      {s.avgMs}ms · {s.tokens.toLocaleString()} tok
                    </span>
                  </div>
                  {(s.errors > 0 || s.safetyHits > 0) && (
                    <div style={{ fontSize: 11, color: "var(--an-amber)", marginTop: 2 }}>
                      err {s.errors} · safety {s.safetyHits}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 明细表 */}
        <section className="an-panel" style={{ marginTop: 14, padding: "14px 0 6px" }}>
          <div className="an-eyebrow" style={{ padding: "0 18px 10px" }}>Recent Calls</div>
          {logs.length === 0 ? (
            <div className="an-empty" style={{ padding: "28px 18px", color: "var(--an-mute)", fontSize: 12.5 }}>
              还没有 AI 调用记录。去答疑或工具调用助手里问一句，这里就会出现真实审计行。
            </div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  fontSize: 11.5,
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                <thead>
                  <tr style={{ color: "var(--an-mute)", textAlign: "left" }}>
                    {["时间", "入口", "模型", "模式", "结果", "耗时", "token", "工具", "安全标记", "错误"].map((h) => (
                      <th
                        key={h}
                        style={{
                          padding: "8px 12px",
                          borderBottom: "1px solid var(--an-line)",
                          fontWeight: 500,
                          whiteSpace: "nowrap",
                        }}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {logs.map((r) => {
                    const st = STATUS_META[r.status] ?? { label: r.status, color: "var(--an-mute)" };
                    const flags = parseFlags(r.safetyFlags);
                    return (
                      <tr key={r.id}>
                        <td style={{ padding: "7px 12px", borderBottom: "1px solid var(--an-line2)", color: "var(--an-mute)", whiteSpace: "nowrap" }}>
                          {fmtTime(r.createdAt)}
                        </td>
                        <td style={{ padding: "7px 12px", borderBottom: "1px solid var(--an-line2)", whiteSpace: "nowrap" }}>{r.surface}</td>
                        <td style={{ padding: "7px 12px", borderBottom: "1px solid var(--an-line2)", whiteSpace: "nowrap" }}>{r.model}</td>
                        <td style={{ padding: "7px 12px", borderBottom: "1px solid var(--an-line2)", color: "var(--an-mute)", whiteSpace: "nowrap" }}>
                          {MODE_META[r.mode] ?? r.mode}
                        </td>
                        <td style={{ padding: "7px 12px", borderBottom: "1px solid var(--an-line2)", whiteSpace: "nowrap" }}>
                          <span style={{ color: st.color }}>{st.label}</span>
                        </td>
                        <td style={{ padding: "7px 12px", borderBottom: "1px solid var(--an-line2)", textAlign: "right", whiteSpace: "nowrap" }}>
                          {r.durationMs}ms
                        </td>
                        <td style={{ padding: "7px 12px", borderBottom: "1px solid var(--an-line2)", textAlign: "right", whiteSpace: "nowrap" }}>
                          {r.promptTokens}+{r.completionTokens}
                        </td>
                        <td style={{ padding: "7px 12px", borderBottom: "1px solid var(--an-line2)", textAlign: "right" }}>{r.toolCalls}</td>
                        <td style={{ padding: "7px 12px", borderBottom: "1px solid var(--an-line2)" }}>
                          {flags.length === 0 ? (
                            <span style={{ color: "var(--an-mute)" }}>—</span>
                          ) : (
                            <span style={{ display: "inline-flex", flexWrap: "wrap", gap: 4 }}>
                              {flags.map((f, i) => (
                                <span
                                  key={`${r.id}-f${i}`}
                                  style={{
                                    border: `1px solid ${f.severity === "high" ? "var(--an-red)" : "var(--an-amber)"}`,
                                    color: f.severity === "high" ? "var(--an-red)" : "var(--an-amber)",
                                    borderRadius: 4,
                                    padding: "1px 6px",
                                    fontSize: 10,
                                    whiteSpace: "nowrap",
                                  }}
                                  title={f.severity ?? ""}
                                >
                                  {f.code}
                                </span>
                              ))}
                            </span>
                          )}
                        </td>
                        <td
                          style={{
                            padding: "7px 12px",
                            borderBottom: "1px solid var(--an-line2)",
                            color: r.errorMsg ? "var(--an-red)" : "var(--an-mute)",
                            maxWidth: 180,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                          title={r.errorMsg ?? ""}
                        >
                          {r.errorCode ? `${r.errorCode}` : r.errorMsg ? r.errorMsg.slice(0, 40) : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <p style={{ marginTop: 16, paddingTop: 14, borderTop: "1px solid var(--an-line)", color: "var(--an-mute)", fontSize: 10.5, lineHeight: 1.7 }}>
          口径：token 优先取上游 SSE <code>usage</code>（prompt_tokens / completion_tokens），上游未返回时按
          1 token ≈ 2.5 字符估算并在量级上标注用途；「输出审核」表示流内安全审核截断并替换为审核文案，
          「输入拦截」表示入站注入模式被中和。接口：<code>GET /api/admin/ai-logs?limit=&days=</code>
        </p>
      </div>
    </div>
  );
}
