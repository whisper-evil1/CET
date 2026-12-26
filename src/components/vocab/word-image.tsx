"use client";

/**
 * 词卡 AI 配图小组件：挂载先探缓存 → 秒显已有图；没有再点按钮生成。
 *
 * 同词同义项命中磁盘缓存后秒开、不扣当日配额、不吃限流；
 * 「重新生成」显式 force 重画；超配额时把服务端文案原样显示。
 * 风格见 src/lib/word-image.ts 的 buildWordImagePrompt（教学卡片插画，无文字）。
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { ImagePlus, Loader2 } from "lucide-react";
import { apiFetch, postJson } from "@/lib/api-client";

type GenResponse = {
  imageId: string;
  imageUrl: string;
  cached: boolean;
};

type ProbeResponse = {
  imageId: string;
  cached: boolean;
  imageUrl: string | null;
};

type Phase = "idle" | "loading" | "done" | "error";

export function WordImage({
  word,
  sense,
  compact = false,
}: {
  word: string;
  /** 中文义项（可选）：参与提示词构图，帮助画出「这个意思」 */
  sense?: string;
  compact?: boolean;
}) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [url, setUrl] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 切词后丢弃上一张的异步结果，避免错图配错词
  const genKeyRef = useRef(0);

  useEffect(() => {
    const key = ++genKeyRef.current;
    setUrl(null);
    setError(null);
    setFromCache(false);
    setPhase("idle");
    if (!word.trim()) return;

    const params = new URLSearchParams({ word });
    if (sense?.trim()) params.set("sense", sense.trim());
    apiFetch<ProbeResponse>(`/api/ai/word-image?${params.toString()}`)
      .then((data) => {
        if (genKeyRef.current !== key) return;
        if (data.cached && data.imageUrl) {
          setUrl(data.imageUrl);
          setFromCache(true);
          setPhase("done");
        }
      })
      .catch(() => {
        /* 探测失败静默：等用户手点生成即可 */
      });
  }, [word, sense]);

  const generate = useCallback(
    async (force = false) => {
      const key = ++genKeyRef.current;
      setPhase("loading");
      setError(null);
      try {
        const data = await postJson<GenResponse>(
          "/api/ai/word-image",
          { word, sense, ...(force ? { force: true } : {}) },
          // CogView 生成 5–15s，默认 20s 会误杀慢请求
          { timeoutMs: 60_000 },
        );
        if (genKeyRef.current !== key) return;
        setUrl(data.imageUrl);
        setFromCache(Boolean(data.cached));
        setPhase("done");
      } catch (e) {
        if (genKeyRef.current !== key) return;
        const msg = e instanceof Error ? e.message : "配图失败，请重试";
        setError(msg);
        setPhase("error");
      }
    },
    [word, sense],
  );

  return (
    <div className={compact ? "" : "space-y-2"}>
      <div className="flex items-center gap-2">
        {phase !== "done" && (
          <button
            type="button"
            onClick={() => generate(false)}
            disabled={phase === "loading" || !word.trim()}
            className="inline-flex items-center gap-1 rounded-[6px] border border-line bg-surface px-2 py-1 text-[11px] text-ink-soft transition-colors hover:border-accent hover:text-accent disabled:opacity-40"
            aria-label="生成词卡配图"
          >
            {phase === "loading" ? (
              <Loader2 size={12} strokeWidth={2} className="animate-spin" aria-hidden="true" />
            ) : (
              <ImagePlus size={12} strokeWidth={2} aria-hidden="true" />
            )}
            {phase === "loading" ? "生成中…" : "AI 配图"}
          </button>
        )}
        {phase === "done" && url && (
          <>
            {fromCache && (
              <span className="text-[10px] text-ink-mute" title="命中本地缓存，未扣额度">
                缓存
              </span>
            )}
            <button
              type="button"
              onClick={() => generate(true)}
              className="text-[11px] text-ink-mute underline-offset-2 hover:text-accent hover:underline"
              aria-label="重新生成配图"
            >
              重新生成
            </button>
          </>
        )}
      </div>

      {phase === "loading" && (
        <div
          className="mt-1 animate-pulse rounded-[8px] border border-line-soft bg-line-soft"
          style={{ aspectRatio: "1 / 1", maxWidth: compact ? 160 : 220 }}
          aria-busy="true"
          aria-label="配图生成中"
        />
      )}

      {/* 重新生成时保留旧图，避免整块闪没 */}
      {url && phase !== "error" && (
        <img
          src={url}
          alt={`${word} 的配图示意`}
          loading="lazy"
          className={`mt-1 rounded-[8px] border border-line object-cover ${phase === "loading" ? "opacity-50" : ""}`}
          style={{ width: compact ? 140 : 200, aspectRatio: "1 / 1" }}
        />
      )}

      {phase === "error" && error && (
        <p role="alert" className="mt-1 text-[11px] leading-snug text-wrong">
          {error}
        </p>
      )}
    </div>
  );
}
