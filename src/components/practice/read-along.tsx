"use client";

/**
 * 跟读评测小组件：点一下 → 听示范 → 开麦识别 → 逐词打分。
 *
 * 分层：
 *   评分   src/lib/pronounce-score.ts（纯函数，含 ASR 近词回收）
 *   识别   src/lib/asr.ts（Web Speech API 封装，含不支持/拒权/超时降级）
 *   示范   src/lib/pronounce.ts（音频文件 → speechSynthesis 双通道）
 *
 * 跟读目标是英文词/句，界面反馈用中文 —— 与产品其余部分一致。
 * 最佳分只存 localStorage（本机、按目标文本），不进后端、不跨设备。
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, RotateCcw, Volume2 } from "lucide-react";
import { isAsrSupported, recognizeOnce } from "@/lib/asr";
import { speakText, stopSpeaking, VOCAB_RATE } from "@/lib/pronounce";
import { scoreReading, type ReadingScore } from "@/lib/pronounce-score";

type Phase = "idle" | "demo" | "listening" | "scoring" | "done" | "unsupported";

function bestKey(text: string): string {
  return `cet-readalong-best:${text.trim().toLowerCase().slice(0, 80)}`;
}

function readBest(text: string): number {
  if (typeof window === "undefined") return 0;
  try {
    const raw = window.localStorage.getItem(bestKey(text));
    const n = raw ? Number.parseInt(raw, 10) : 0;
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

function writeBest(text: string, score: number): number {
  const prev = readBest(text);
  if (score <= prev) return prev;
  try {
    window.localStorage.setItem(bestKey(text), String(score));
  } catch {
    /* 隐私模式写失败不影响评分展示 */
  }
  return score;
}

export function ReadAlong({
  text,
  lang = "en-US",
  compact = false,
}: {
  /** 跟读目标：单词或短句 */
  text: string;
  lang?: string;
  /** 紧凑模式（词卡浮层）：按钮一行，结果收成小字 */
  compact?: boolean;
}) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [partial, setPartial] = useState("");
  const [result, setResult] = useState<ReadingScore | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [supported, setSupported] = useState(true);
  const [best, setBest] = useState(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    // SSR 首帧后才能问浏览器能力
    setSupported(isAsrSupported());
    setBest(readBest(text));
    return () => abortRef.current?.abort();
  }, [text]);

  const playDemo = useCallback(async () => {
    stopSpeaking();
    setPhase("demo");
    try {
      await speakText(text, "en", VOCAB_RATE);
    } catch {
      /* 发音失败不阻断跟读 */
    } finally {
      setPhase((p) => (p === "demo" ? "idle" : p));
    }
  }, [text]);

  const start = useCallback(async () => {
    if (!text.trim()) return;
    stopSpeaking();
    setError(null);
    setResult(null);
    setPartial("");
    if (!isAsrSupported()) {
      setSupported(false);
      setPhase("unsupported");
      return;
    }
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setPhase("listening");
    const res = await recognizeOnce({
      lang,
      timeoutMs: 9000,
      onPartial: setPartial,
      signal: ctrl.signal,
    });
    if (ctrl.signal.aborted) {
      setPhase("idle");
      return;
    }
    if (!res.ok) {
      setError(res.message);
      setPhase("idle");
      return;
    }
    setPhase("scoring");
    // 评分是纯函数，同步算完再展示
    const scored = scoreReading(text, res.transcript);
    setResult(scored);
    setBest(writeBest(text, scored.score));
    setPhase("done");
  }, [text, lang]);

  const abort = useCallback(() => {
    abortRef.current?.abort();
    setPhase("idle");
    setPartial("");
  }, []);

  if (!supported && phase === "unsupported") {
    return (
      <p className="text-[11px] leading-snug text-ink-mute">
        当前浏览器不支持语音识别，请用 Chrome / Edge 桌面版体验跟读评测。
      </p>
    );
  }

  return (
    <div className={compact ? "" : "space-y-2"}>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={playDemo}
          disabled={phase === "listening" || phase === "scoring"}
          className="inline-flex items-center gap-1 rounded-[6px] border border-line bg-surface px-2 py-1 text-[11px] text-ink-soft transition-colors hover:border-accent hover:text-accent disabled:opacity-40"
          aria-label="播放示范发音"
        >
          <Volume2 size={12} strokeWidth={2} aria-hidden="true" />
          听示范
        </button>

        {phase === "listening" ? (
          <button
            type="button"
            onClick={abort}
            className="inline-flex items-center gap-1 rounded-[6px] bg-accent px-2.5 py-1 text-[11px] text-paper"
            aria-label="停止录音"
          >
            <Mic size={12} strokeWidth={2} className="animate-pulse" aria-hidden="true" />
            停止
          </button>
        ) : (
          <button
            type="button"
            onClick={start}
            disabled={phase === "scoring" || !text.trim()}
            className="inline-flex items-center gap-1 rounded-[6px] bg-ink px-2.5 py-1 text-[11px] text-paper transition-opacity hover:opacity-85 disabled:opacity-40"
            aria-label="开始跟读评测"
          >
            <Mic size={12} strokeWidth={2} aria-hidden="true" />
            {result ? "再读一遍" : "跟读评测"}
          </button>
        )}

        {phase === "listening" && (
          <span className="inline-flex items-center gap-1 text-[11px] text-accent">
            <i className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-accent" aria-hidden="true" />
            正在听…
          </span>
        )}
        {phase === "scoring" && <span className="text-[11px] text-ink-mute">评分中…</span>}
        {best > 0 && phase !== "listening" && (
          <span className="ml-auto text-[11px] text-ink-mute" title="本机保存的最佳成绩">
            最佳 <span className="font-num tabular-nums">{best}</span>
          </span>
        )}
      </div>

      {phase === "listening" && partial && (
        <p className="text-[11px] leading-snug text-ink-mute">
          听到：{partial}
        </p>
      )}

      {error && (
        <p role="alert" className="text-[11px] leading-snug text-wrong">
          {error}
        </p>
      )}

      {phase === "done" && result && (
        <div
          className="rounded-[8px] border border-line bg-paper-deep/40 px-2.5 py-2"
          role="status"
          aria-live="polite"
        >
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex h-5 min-w-[2rem] items-center justify-center rounded-full px-1.5 text-[11px] font-semibold ${
                result.grade === "A"
                  ? "bg-correct-soft text-correct"
                  : result.grade === "B"
                    ? "bg-tint-jade text-jade-ink"
                    : result.grade === "C"
                      ? "bg-tint-amber text-amber-ink"
                      : "bg-wrong-soft text-wrong"
              }`}
            >
              {result.grade}
            </span>
            <span className="font-num text-[13px] tabular-nums text-ink">{result.score}</span>
            <span className="text-[11px] text-ink-mute">
              命中 {result.hitCount}/{result.targetCount} 词
            </span>
            <button
              type="button"
              onClick={start}
              className="ml-auto inline-flex items-center gap-0.5 text-[11px] text-ink-mute hover:text-accent"
              aria-label="重新跟读"
            >
              <RotateCcw size={10} strokeWidth={2} aria-hidden="true" />
              重读
            </button>
          </div>
          <p className="mt-1 text-[11px] leading-snug text-ink-soft">{result.feedback}</p>
          {result.words.some((w) => w.verdict !== "ok" || w.soft) && (
            <p className="mt-1 text-[11px] leading-snug text-ink-mute">
              {result.words
                .filter((w) => w.verdict !== "ok" || w.soft)
                .map((w) =>
                  w.verdict === "missed"
                    ? `${w.word}（漏读）`
                    : w.verdict === "extra"
                      ? `${w.word}（多读）`
                      : `${w.word}（近似）`,
                )
                .join(" · ")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
