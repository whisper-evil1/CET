"use client";

import { useCallback, useRef, useState } from "react";
import { withSharecode, isPlatformBlock } from "@/lib/share-code";

/**
 * 数据看板的 AI 诊断面板。
 *
 * 比错题页那个面板简单一档：不直连云模型，统一走 /api/insights/analyze。
 * 理由是这个接口内部已经做了三重降级（真实模型 → 规则引擎 → 规则引擎兜底），
 * 客户端再叠一层云直连只会让失败路径变得难以推理，而收益仅是首字快几百毫秒。
 *
 * 流式渲染保留：诊断文字是给人读的段落，一次性弹出不如逐字出现来得有「正在分析」的实感。
 */
export function InsightAiPanel({ days }: { days: number }) {
  const [text, setText] = useState("");
  const [running, setRunning] = useState(false);
  const [mode, setMode] = useState<"live" | "local" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const run = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setRunning(true);
    setError(null);
    setText("");
    setMode(null);

    try {
      const res = await fetch(withSharecode("/api/insights/analyze"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ days }),
      });

      if (isPlatformBlock(res, res.headers.get("content-type"))) {
        throw new Error("分享链接不完整，请从群里的分享链接重新进入本页");
      }
      if (!res.ok) {
        const payload = (await res.json().catch(() => null)) as { message?: string } | null;
        throw new Error(payload?.message ?? `请求失败（HTTP ${res.status}）`);
      }
      if (!res.body) throw new Error("当前浏览器不支持流式响应");

      setMode(res.headers.get("X-AI-Mode") === "live" ? "live" : "local");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let acc = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += decoder.decode(value, { stream: true });
        setText(acc);
      }
      if (!acc.trim()) throw new Error("没有得到分析内容，请重试");
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      setError((e as Error).message || "分析失败");
    } finally {
      setRunning(false);
    }
  }, [days]);

  return (
    <section className="glass-card px-5 py-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-serif text-[16px] text-ink">AI 备考诊断</h2>
          <p className="mt-1 text-[11px] leading-relaxed text-ink-mute">
            基于你的真实作答与词库数据，不套用通用建议
          </p>
        </div>
        <button
          type="button"
          onClick={run}
          disabled={running}
          className="shrink-0 rounded-full bg-accent px-3.5 py-1.5 text-[12px] text-white transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {running ? "分析中…" : text ? "重新分析" : "开始分析"}
        </button>
      </div>

      {mode && (
        <p className="mt-3 text-[10.5px] text-ink-mute">
          {mode === "live"
            ? "由 AI 模型生成"
            : "当前未配置 AI 模型，以下结论由本地规则引擎根据你的真实数据归纳"}
        </p>
      )}

      {error && (
        <p className="mt-3 rounded-[8px] bg-wrong-soft/70 px-3 py-2 text-[12px] text-wrong">{error}</p>
      )}

      {text && (
        <div className="mt-3 whitespace-pre-wrap text-[12.5px] leading-[1.9] text-ink-soft">
          {text}
        </div>
      )}

      {!text && !error && !running && (
        <p className="mt-3 text-[12px] leading-relaxed text-ink-mute">
          点击「开始分析」，会读取你的作答记录、题型正确率、词库进度与到期情况，
          给出当前最该补的地方和每天的量。
        </p>
      )}
    </section>
  );
}