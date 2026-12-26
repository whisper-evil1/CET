"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { postJson } from "@/lib/api-client";
import { canPronounce, speakText, stopSpeaking } from "@/lib/pronounce";
import type { VocabItem } from "@/lib/types";
import { WordStoryPlayer } from "./word-story-player";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { Button } from "@/components/ui/button";
import { BookOpen, Headphones } from "lucide-react";
type Props = {
  words: VocabItem[];
  onExit: () => void;
};

type Mode = "both" | "en" | "zh";
type PlayState = "idle" | "playing" | "paused";
type Panel = "words" | "story";

const PAUSE_OPTIONS = [3, 5, 8, 12] as const;
const RATE_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5] as const;

/**
 * 随身听模式：自动连播
 * - 发音走 lib/pronounce：先播音频文件、再退回语音合成，
 *   所以没有语音引擎的安卓内置浏览器（百度 / 迅雷）也能出声
 * - 三种模式：英+中 / 仅英 / 仅中
 * - 语速 0.5-1.5x 可调
 * - 回忆停顿 3/5/8/12 秒可调（读完释义后等多久再切下一个）
 * - 暂停/继续/上一个/下一个/进度条
 * - 两种发声方式都不可用时显示降级提示
 * - 底部"这个我认识"按钮计入 reviewCount
 *
 * 熄屏续听：不再在 visibilitychange 时自动暂停（那正是锁屏就断的原因）；
 * 「故事串联」面板走整篇 MP3，锁屏后系统媒体通道继续放。
 */
export function AudioPlayer({ words, onExit }: Props) {
  const [panel, setPanel] = useState<Panel>("words");

  if (panel === "story") {
    return (
      <div>
        <PanelTabs panel={panel} onChange={setPanel} />
        <WordStoryPlayer words={words} onExit={onExit} />
      </div>
    );
  }
  return (
    <div>
      <PanelTabs panel={panel} onChange={setPanel} />
      <WordLoopPlayer words={words} onExit={onExit} />
    </div>
  );
}

function PanelTabs({ panel, onChange }: { panel: Panel; onChange: (p: Panel) => void }) {
  return (
    <div className="vocab-skin mx-auto flex max-w-[720px] items-center gap-1 px-5 pt-4">
      {(
        [
          {
            key: "words" as const,
            label: (
              <>
                <Headphones className="inline size-3.5" aria-hidden /> 单词连播
              </>
            ),
          },
          {
            key: "story" as const,
            label: (
              <>
                <BookOpen className="inline size-3.5" aria-hidden /> 故事串联
              </>
            ),
          },
        ]
      ).map((tab) => (
        <button
          key={tab.key}
          type="button"
          onClick={() => onChange(tab.key)}
          className={`rounded-full px-3.5 py-1.5 text-[12.5px] transition-colors ${
            panel === tab.key
              ? "bg-ink text-paper"
              : "text-ink-mute hover:bg-paper-deep"
          }`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

function WordLoopPlayer({ words, onExit }: { words: VocabItem[]; onExit: () => void }) {
  // 乐观按「可用」渲染，挂载后再按真实能力校正，避免 SSR 与客户端首屏不一致
  const [supported, setSupported] = useState(true);
  useEffect(() => {
    setSupported(canPronounce());
  }, []);

  const [index, setIndex] = useState(0);
  const [mode, setMode] = useState<Mode>("both");
  const [rate, setRate] = useState<number>(1);
  const [pauseSec, setPauseSec] = useState<number>(5);
  const [playState, setPlayState] = useState<PlayState>("idle");
  const [knownCount, setKnownCount] = useState(0);

  // refs 保存最新值，供 speak 回调读取（避免闭包陷阱）
  const stateRef = useRef({ mode, rate, pauseSec, playState, index, wordsLen: words.length });
  stateRef.current = { mode, rate, pauseSec, playState, index, wordsLen: words.length };

  const pauseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** 朗读代次：切词/暂停时 +1，让上一次还没走完的异步朗读链作废，避免新旧两段声音叠在一起 */
  const speakSeqRef = useRef(0);
  const currentWord = words[index];

  /** 打断当前朗读（手动切词/暂停/「这个我认识」共用），并让进行中的朗读链失效 */
  const cancelSpeak = useCallback(() => {
    speakSeqRef.current += 1;
    stopSpeaking();
    if (pauseTimerRef.current) {
      clearTimeout(pauseTimerRef.current);
      pauseTimerRef.current = null;
    }
  }, []);

  /* ---------- 核心：朗读一个词的英文 + 中文，读完再驱动下一步 ---------- */
  const playOne = useCallback((word: VocabItem | undefined, onComplete: () => void, seq: number) => {
    if (!word) {
      onComplete();
      return;
    }
    stopSpeaking();

    const { mode: m, rate: r } = stateRef.current;
    // 中文只读纯释义，不读「n. / vt.」这类词性缩写，否则语音里会蹦出英文缩写
    const zhText = word.definitions.map((d) => d.zh).filter(Boolean).join("；") || "";

    // 每一步前后都检查：不是当前代次、或已暂停，就立刻停手
    const active = () => speakSeqRef.current === seq && stateRef.current.playState === "playing";

    void (async () => {
      if (m !== "zh") {
        if (!active()) return;
        await speakText(word.word, "en", r);
      }
      if (m !== "en" && zhText) {
        if (!active()) return;
        await speakText(zhText, "zh", r * 0.95);
      }
      if (!active()) return;
      onComplete();
    })();
  }, []);

  /* ---------- 朗读当前词 → 停顿 → 切下一个 ---------- */
  const playCurrent = useCallback(() => {
    if (stateRef.current.playState !== "playing") return;
    const word = words[stateRef.current.index];
    if (!word) return;
    const seq = ++speakSeqRef.current;

    playOne(
      word,
      () => {
        // 朗读完成，等回忆停顿后切下一个（代次变了就作废，防陈旧定时器串台）
        if (speakSeqRef.current !== seq || stateRef.current.playState !== "playing") return;
        pauseTimerRef.current = setTimeout(() => {
          if (speakSeqRef.current !== seq || stateRef.current.playState !== "playing") return;
          if (stateRef.current.index < stateRef.current.wordsLen - 1) {
            setIndex((prev) => prev + 1);
          } else {
            // 播完了
            setPlayState("idle");
          }
        }, stateRef.current.pauseSec * 1000);
      },
      seq,
    );
  }, [words, playOne]);

  /* ---------- index 变化时自动朗读 ---------- */
  useEffect(() => {
    if (playState === "playing") {
      playCurrent();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  /* ---------- 开始/暂停/继续 ---------- */
  const startPlaying = () => {
    setPlayState("playing");
    // 触发 playCurrent（通过 useEffect index 依赖不会变，需手动调）
    setTimeout(() => playCurrent(), 50);
  };

  const togglePause = () => {
    if (playState === "playing") {
      setPlayState("paused");
      cancelSpeak();
    } else if (playState === "paused") {
      setPlayState("playing");
      setTimeout(() => playCurrent(), 50);
    }
  };

  const goPrev = () => {
    cancelSpeak();
    setIndex((prev) => Math.max(0, prev - 1));
    if (playState === "playing") {
      // 延迟一点让 index 更新后再播
      setTimeout(() => playCurrent(), 100);
    }
  };

  const goNext = () => {
    cancelSpeak();
    setIndex((prev) => Math.min(words.length - 1, prev + 1));
    if (playState === "playing") {
      setTimeout(() => playCurrent(), 100);
    }
  };

  /* ---------- 清理 ---------- */
  useEffect(() => {
    return () => {
      cancelSpeak();
    };
  }, [cancelSpeak]);

  /* ---------- "这个我认识" ---------- */
  const markKnown = async () => {
    if (!currentWord) return;
    // 先打断当前朗读再切下一个：否则「提交认识」的请求回来后，旧朗读链还在走，
    // 会和下一张卡的新朗读叠成一片（听力很乱）。
    cancelSpeak();
    setKnownCount((prev) => prev + 1);
    try {
      await postJson(`/api/vocab/${currentWord.id}/review`, { result: "known" });
    } catch {
      // 静默：本地计数已经乐观 +1，服务端失败不打断体验
    }
    // 提交期间音频已经停住，这里直接前进，不再重复 cancel（幂等）
    setIndex((prev) => Math.min(words.length - 1, prev + 1));
    if (playState === "playing") {
      setTimeout(() => playCurrent(), 100);
    }
  };

  if (!supported) {
    return (
      <div className="mx-auto max-w-[640px] px-5 py-16 text-center">
        <button
          type="button"
          onClick={onExit}
          className="mb-8 text-[13px] text-ink-mute hover:text-ink"
        >
          ← 返回词表
        </button>
        <p className="font-serif text-[20px] text-ink">这个浏览器放不出声音</p>
        <p className="mt-3 text-[13px] text-ink-mute">
          随身听需要能播放音频文件或使用语音合成，当前浏览器两种都不可用。
          <br />
          换 Chrome / Safari / 微信打开即可。
        </p>
      </div>
    );
  }

  if (words.length === 0) {
    return (
      <div className="mx-auto max-w-[640px] px-5 py-16 text-center">
        <button onClick={onExit} className="mb-8 text-[13px] text-ink-mute hover:text-ink">
          ← 返回词表
        </button>
        <p className="text-[13.5px] text-ink-soft">生词本是空的</p>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-[calc(100vh-60px)] max-w-[640px] flex-col px-5 pb-8">
      {/* 顶栏 */}
      <div className="flex items-center justify-between border-b border-line py-4">
        <button onClick={onExit} className="text-[13px] text-ink-mute hover:text-ink">
          ← 返回词表
        </button>
        <span className="font-mono text-[12px] text-ink-mute">
          {index + 1} / {words.length}
        </span>
        <span className="text-[12px] text-correct">本次认识 {knownCount}</span>
      </div>

      {/* 进度条 */}
      <div className="mt-3 h-[3px] w-full bg-line-soft">
        <div
          className="h-full bg-accent transition-all duration-300"
          style={{ width: `${((index + 1) / words.length) * 100}%` }}
        />
      </div>

      {/* 当前词卡片 */}
      <div className="flex flex-1 flex-col justify-center">
        <div className="rounded-[14px] border border-line bg-surface px-8 py-10 text-center">
          <p className="font-serif text-[34px] leading-tight tracking-tight text-ink">
            {currentWord?.word}
          </p>
          {currentWord?.phonetic && (
            <p className="mt-2 font-mono text-[12px] text-ink-mute">{currentWord.phonetic}</p>
          )}
          {currentWord && currentWord.definitions.length > 0 && (
            <div className="mt-5 border-t border-line-soft pt-4">
              {currentWord.definitions.map((d, i) => (
                <p key={i} className="text-[13.5px] leading-[1.7] text-ink-soft">
                  {d.pos} {d.zh}
                </p>
              ))}
            </div>
          )}
          {currentWord?.definitions.length === 0 && (
            <p className="mt-5 text-[12.5px] italic text-ink-mute">释义待补</p>
          )}
        </div>
      </div>

      {/* 播放控制 */}
      <div className="space-y-4">
        {/* 模式 + 语速 + 停顿 */}
        <div className="flex flex-wrap items-center justify-center gap-4 text-[12px]">
          <div className="flex gap-1">
            {(
              [
                { key: "both" as const, label: "英+中" },
                { key: "en" as const, label: "仅英" },
                { key: "zh" as const, label: "仅中" },
              ]
            ).map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => setMode(m.key)}
                className={`rounded-full px-2.5 py-1 transition-colors ${
                  mode === m.key ? "bg-ink text-paper" : "text-ink-mute hover:bg-paper-deep"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <label className="flex items-center gap-1.5 text-ink-mute">
            语速
            <Select value={String(rate)} onValueChange={(v) => setRate(Number(v))}>
              <SelectTrigger
                size="sm"
                className="h-7 w-[68px] rounded-md border-line bg-surface px-2 text-[12px] text-ink"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {RATE_OPTIONS.map((r) => (
                  <SelectItem key={r} value={String(r)} className="text-[12px]">
                    {r}x
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>

          <label className="flex items-center gap-1.5 text-ink-mute">
            停顿
            <Select value={String(pauseSec)} onValueChange={(v) => setPauseSec(Number(v))}>
              <SelectTrigger
                size="sm"
                className="h-7 w-[68px] rounded-md border-line bg-surface px-2 text-[12px] text-ink"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAUSE_OPTIONS.map((s) => (
                  <SelectItem key={s} value={String(s)} className="text-[12px]">
                    {s}s
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
        </div>

        {/* 播放按钮组 */}
        <div className="flex items-center justify-center gap-4">
          <Button variant="bare" size="auto"
            type="button"
            onClick={goPrev}
            disabled={index === 0}
            className="h-10 w-10 rounded-full border border-line text-[16px] text-ink-soft transition-colors hover:border-ink-mute disabled:opacity-30"
            aria-label="上一个"
          >
            ⏮
          </Button>

          {playState === "idle" ? (
            <Button variant="bare" size="auto"
              type="button"
              onClick={startPlaying}
              className="h-14 w-14 rounded-full bg-ink text-[20px] text-paper transition-opacity hover:opacity-90"
              aria-label="开始播放"
            >
              ▶
            </Button>
          ) : (
            <Button variant="bare" size="auto"
              type="button"
              onClick={togglePause}
              className="h-14 w-14 rounded-full bg-ink text-[20px] text-paper transition-opacity hover:opacity-90"
              aria-label={playState === "playing" ? "暂停" : "继续"}
            >
              {playState === "playing" ? "⏸" : "▶"}
            </Button>
          )}

          <Button variant="bare" size="auto"
            type="button"
            onClick={goNext}
            disabled={index >= words.length - 1}
            className="h-10 w-10 rounded-full border border-line text-[16px] text-ink-soft transition-colors hover:border-ink-mute disabled:opacity-30"
            aria-label="下一个"
          >
            ⏭
          </Button>
        </div>

        {/* 这个我认识 */}
        <button
          type="button"
          onClick={markKnown}
          className="w-full rounded-[10px] border border-correct py-3 text-[13px] text-correct transition-colors hover:bg-correct-soft"
        >
          ✓ 这个我认识
        </button>

        {playState === "paused" && (
          <p className="text-center text-[11px] text-ink-mute">已暂停，点 ▶ 继续</p>
        )}
      </div>
    </div>
  );
}
