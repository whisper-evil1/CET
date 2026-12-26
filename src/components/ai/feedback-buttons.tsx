/**
 * AI 输出一键反馈（有用 / 有问题）。
 *
 * 举报闭环的用户端入口：点「有问题」展开问题类型（答案错 / 不当内容 /
 * 答非所问 / 其它），提交进 /api/ai/feedback → AiFeedback 表 →
 * 管理端 /admin/ai-logs 聚合。轻量、无路由跳转、失败不打扰用户。
 *
 * 放在任意 AI 输出卡片底部：<AiFeedbackButtons surface="assistant" callId={id} />
 */

"use client";

import { useState } from "react";
import { ThumbsDown, ThumbsUp } from "lucide-react";

type Phase = "idle" | "helpful" | "problem" | "submitted" | "failed";

const REASONS: { value: string; label: string }[] = [
  { value: "wrong", label: "答案错" },
  { value: "unsafe", label: "不当内容" },
  { value: "irrelevant", label: "答非所问" },
  { value: "other", label: "其它" },
];

export function AiFeedbackButtons({
  surface,
  callId,
  compact = false,
}: {
  /** 反馈来自哪个入口：assistant / chat / grade / word-image / agent */
  surface: string;
  /** 关联的 AiCallLog.id，可空 */
  callId?: string | null;
  compact?: boolean;
}) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [reason, setReason] = useState<string | null>(null);
  const [pendingRating, setPendingRating] = useState<"helpful" | "problem" | null>(null);

  async function submit(rating: "helpful" | "problem", r?: string) {
    setPhase("submitted");
    try {
      const res = await fetch("/api/ai/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          surface,
          rating,
          ...(r ? { reason: r } : {}),
          ...(callId ? { callId } : {}),
        }),
      });
      const json = (await res.json().catch(() => null)) as { code?: number } | null;
      if (res.ok && json && json.code === 0) {
        setPhase(rating === "helpful" ? "helpful" : "problem");
      } else {
        setPhase("failed");
      }
    } catch {
      setPhase("failed");
    }
  }

  if (phase === "submitted") {
    return <p className="text-[10px] text-ink-mute">提交中…</p>;
  }
  if (phase === "helpful") {
    return (
      <p className="text-[10px] text-jade-ink" role="status">
        谢谢反馈
      </p>
    );
  }
  if (phase === "problem") {
    return (
      <p className="text-[10px] text-ink-mute" role="status">
        已收到，我们会核查这条回答
      </p>
    );
  }
  if (phase === "failed") {
    return (
      <p className="text-[10px] text-ink-mute" role="status">
        提交失败，下次再说也行
      </p>
    );
  }

  // 展开问题类型选择
  if (pendingRating === "problem") {
    return (
      <div className="flex flex-wrap items-center gap-1" role="group" aria-label="选择问题类型">
        <span className="text-[10px] text-ink-mute">哪类问题？</span>
        {REASONS.map((r) => (
          <button
            key={r.value}
            type="button"
            onClick={() => {
              setReason(r.value);
              submit("problem", r.value);
            }}
            className={`rounded-[4px] border px-1.5 py-0.5 text-[10px] transition-colors ${
              reason === r.value
                ? "border-wrong bg-wrong-soft text-wrong"
                : "border-line text-ink-mute hover:border-wrong hover:text-wrong"
            }`}
            aria-label={`反馈问题类型：${r.label}`}
          >
            {r.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setPendingRating(null)}
          className="ml-0.5 text-[10px] text-ink-mute underline-offset-2 hover:text-ink-soft hover:underline"
        >
          取消
        </button>
      </div>
    );
  }

  return (
    <div className={`flex items-center ${compact ? "gap-1" : "gap-1.5"}`} role="group" aria-label="AI 回答反馈">
      <button
        type="button"
        onClick={() => submit("helpful")}
        className="inline-flex items-center gap-0.5 rounded-[4px] px-1 py-0.5 text-[10px] text-ink-mute transition-colors hover:bg-tint-jade hover:text-jade-ink"
        aria-label="这条回答有帮助"
      >
        <ThumbsUp size={10} strokeWidth={2} aria-hidden="true" />
        有用
      </button>
      <button
        type="button"
        onClick={() => setPendingRating("problem")}
        className="inline-flex items-center gap-0.5 rounded-[4px] px-1 py-0.5 text-[10px] text-ink-mute transition-colors hover:bg-wrong-soft hover:text-wrong"
        aria-label="举报这条回答有问题"
      >
        <ThumbsDown size={10} strokeWidth={2} aria-hidden="true" />
        有问题
      </button>
    </div>
  );
}
