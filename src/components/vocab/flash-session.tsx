"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { postJson } from "@/lib/api-client";
import { ExamEvidence, prefetchExamEvidence } from "@/components/vocab/exam-evidence";
import { speakText, VOCAB_RATE, prefetchSpeech } from "@/lib/pronounce";
import { ReadAlong } from "@/components/practice/read-along";
import { WordImage } from "@/components/vocab/word-image";
import { praiseFor, PRAISE_LINES, type Praise } from "@/lib/praise";
import { createVoiceQueue, sleep } from "@/lib/voice-queue";
import type { VocabItem } from "@/lib/types";

import { Button } from "@/components/ui/button";
type Props = {
  words: VocabItem[];
  onExit: () => void;
};

type ReviewResponse = {
  id: string;
  reviewCount: number;
  status: string;
  justMastered: boolean;
  /** 调度结果，如「3 天后」——告诉用户什么时候会再见到这个词 */
  nextLabel?: string;
  intervalDays?: number;
};

type Flash = "none" | "known" | "unknown";

/**
 * 刷词模式：
 * - 卡片正面直接显示单词+音标+释义+例句（全部可见，不用翻面）
 * - 认识/不认识按钮常驻可点，一进来就能点
 * - 认识→闪绿色 + reviewCount+1 + 0.3s 后切下一个；3 次移入已掌握
 * - 不认识→闪红色 + 词进队尾重刷
 * - 可选"隐藏释义"开关（默认关闭）
 */
export function FlashSession({ words, onExit }: Props) {
  const [queue, setQueue] = useState<VocabItem[]>([]);
  const [index, setIndex] = useState(0);
  const [flash, setFlash] = useState<Flash>("none");
  const [busy, setBusy] = useState(false);
  const [hideDefs, setHideDefs] = useState(false);
  const [stats, setStats] = useState({ known: 0, unknown: 0, mastered: 0 });
  /** 连续答对次数（跨卡累计，答错清零）——鼓励语按它升档 */
  const [combo, setCombo] = useState(0);
  /** 本轮最高连对，结算时用 */
  const [peakCombo, setPeakCombo] = useState(0);
  /** 刚答对时的那句鼓励；答错或切卡后清空 */
  const [praise, setPraise] = useState<Praise | null>(null);
  /** 刚答完一个词时，调度结果给的「下次再见」提示 */
  const [nextLabel, setNextLabel] = useState("");

  /** 自动发声串行队列：鼓励语与下一个词的读音不会叠在一起 */
  const voice = useRef(createVoiceQueue()).current;
  /** 本轮词表是否已经播种；SWR 静默刷新不该把进度与读音重来一遍 */
  const seeded = useRef(false);

  /* 队列顺序由调用方给：VocabApp 传的是「按优先级排好的今日队列」，
     这里不能再打乱，否则前面算的优先级就白算了。 */
  useEffect(() => {
    /* 只播种一次。
     *
     * 原来依赖 words 的引用：SWR 每次 revalidate 都返回新数组，
     * 服务端算队列时并列优先级的顺序还会抖动，于是「背到一半」队列被重置、
     * index 归零、自动读音重新播一遍 —— 上一句还在响就被下一句打断，
     * 听感就是「鼓励语和单词音乱成一团，有时干脆没声」。
     * 这一轮用哪批词，进入时就定下来；想换词退出重进即可。 */
    if (seeded.current || words.length === 0) return;
    seeded.current = true;
    setQueue([...words]);
    setIndex(0);
    // 真题证据预取前 10 个词：闪卡切得快，别让卡片在等网络
    prefetchExamEvidence(words.slice(0, 10).map((w) => w.word));
    // 读音也预取前几个词：进卡就该出声，而不是等音频下载
    words.slice(0, 5).forEach((w) => prefetchSpeech(w.word, "en"));
  }, [words]);

  /*
   * 鼓励语音频一次预取好。
   * 「答对就要听见 Nice!/Great!」是这次的核心诉求，现场再取流会慢半秒，
   * 听感上就是「卡片变绿了但没声音」。
   */
  useEffect(() => {
    PRAISE_LINES.forEach((line) => prefetchSpeech(line, "en"));
  }, []);

  const current = queue[index];
  const finished = index >= queue.length;

  /*
   * 发音统一走 lib/pronounce：先真人音源、再退回 TTS，语速用背单词档 1.15。
   * 原来直接调 speechSynthesis 且 rate=0.9，安卓上既慢又常常没声。
   */
  const speak = useCallback(async (word: string) => {
    if (!word) return;
    await speakText(word, "en", VOCAB_RATE);
  }, []);

  // 进入新词时自动朗读（走队列，避免把还没说完的鼓励语掐断）
  useEffect(() => {
    if (!current) return;
    const word = current.word;
    voice.enqueue(() => speak(word), 3400);
  }, [current, speak, voice]);

  // 提前把后两个词的读音下载好：点「下一个」时开口延迟只剩几十毫秒
  useEffect(() => {
    queue.slice(index + 1, index + 3).forEach((item) => prefetchSpeech(item.word, "en"));
  }, [queue, index]);

  const judge = async (result: "known" | "unknown") => {
    if (!current || busy || flash !== "none") return;
    setBusy(true);
    setFlash(result);

    /*
     * 答对就给一句鼓励，并且随连对次数升档（Nice! → Great! → Great job! …）。
     * 画面文案与语音用 praise 的同一份数据，避免「写 Great、念 Nice」。
     * 语音排在队列里、晚 180ms 开口：先让卡片闪绿和文字出现，再出声。
     */
    if (result === "known") {
      const nextCombo = combo + 1;
      const nextPraise = praiseFor(nextCombo);
      setCombo(nextCombo);
      setPeakCombo((peak) => (nextCombo > peak ? nextCombo : peak));
      setPraise(nextPraise);
      if (nextPraise) {
        voice.enqueue(async () => {
          await sleep(100);
          await speakText(nextPraise.say, "en", 1.05);
        }, 2200);
      }
    } else {
      setCombo(0);
      setPraise(null);
    }

    try {
      // 两种结果都要落库：答错要记 lapses 并把词挪到 10 分钟后，
      // 否则「错了但没记录」会让优先级一直把它当新词，永远排在第一。
      const res = await postJson<ReviewResponse>(`/api/vocab/${current.id}/review`, { result });

      if (result === "known") {
        setStats((prev) => ({
          known: prev.known + 1,
          unknown: prev.unknown,
          mastered: prev.mastered + (res.justMastered ? 1 : 0),
        }));
        setNextLabel(res.nextLabel ?? "");
      } else {
        setStats((prev) => ({ ...prev, unknown: prev.unknown + 1 }));
        setNextLabel("");
        // 不认识：词进队尾重刷（同一轮里立刻再见一次）
        setQueue((prev) => [...prev, current]);
      }
      // 不自动划走：卡片（含真题例句）留给用户慢慢看，看完点「下一个 →」
    } catch {
      // 接口失败不能卡住刷词：本地照常推进，下次进页面会重新同步
      setNextLabel("");
      if (result === "known") {
        setStats((prev) => ({ ...prev, known: prev.known + 1 }));
      } else {
        setStats((prev) => ({ ...prev, unknown: prev.unknown + 1 }));
        setQueue((prev) => [...prev, current]);
      }
    } finally {
      setBusy(false);
    }
  };

  /** 手动划走：看完例句后自己点，切下一张卡 */
  const advance = useCallback(() => {
    setIndex((prev) => prev + 1);
    setFlash("none");
    setPraise(null);
    setNextLabel("");
  }, []);

  const cardBg =
    flash === "known"
      ? "bg-correct-soft border-correct"
      : flash === "unknown"
        ? "bg-wrong-soft border-wrong"
        : "bg-surface border-line";

  return (
    <div className="vocab-skin mx-auto flex min-h-[calc(100vh-60px)] max-w-[640px] flex-col px-5 pb-8">
      {/* 顶栏 */}
      <div className="flex items-center justify-between border-b border-line py-4">
        <button
          type="button"
          onClick={onExit}
          className="rounded-full border border-line px-3 py-1.5 text-[12px] text-ink-soft transition-colors hover:border-ink-mute hover:text-ink"
        >
          ← 返回词表
        </button>
        <span className="font-mono text-[12px] text-ink-mute">
          {Math.min(index + 1, queue.length || 1)} / {queue.length}
        </span>
        <label className="flex cursor-pointer items-center gap-1.5 text-[12px] text-ink-mute">
          <input
            type="checkbox"
            checked={hideDefs}
            onChange={(e) => setHideDefs(e.target.checked)}
            className="h-3.5 w-3.5 accent-accent"
          />
          隐藏释义
        </label>
      </div>

      {/* 进度条 */}
      <div className="mt-3 h-[3px] w-full bg-line-soft">
        <div
          className="h-full bg-accent transition-all duration-300"
          style={{ width: `${queue.length > 0 ? (index / queue.length) * 100 : 0}%` }}
        />
      </div>

      {/* 统计 */}
      <div className="mt-2 flex flex-wrap items-baseline gap-x-2 text-[11.5px] text-ink-mute">
        <span>
          认识 {stats.known} · 不认识 {stats.unknown} · 本次掌握 {stats.mastered}
          {combo >= 2 && (
            <>
              {" · "}
              <b className="font-mono font-normal text-accent">连对 ×{combo}</b>
            </>
          )}
        </span>
        {nextLabel && <span className="text-correct">· 下次复习：{nextLabel}</span>}
      </div>

      {/* 卡片区 */}
      {words.length === 0 ? (
        <div className="flex flex-1 items-center justify-center">
          <p className="text-[13.5px] text-ink-soft">
            生词本是空的，先去「词书」导入一批四六级高频词，或用「导入」粘自己的词表
          </p>
        </div>
      ) : finished ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4">
          <p className="font-serif text-[24px] text-ink">这一轮结束了</p>
          <p className="text-[13px] text-ink-soft">
            认识 {stats.known} · 不认识 {stats.unknown} · 本次掌握 {stats.mastered}
          </p>
          {peakCombo >= 3 && (
            <p className="font-serif text-[16px] text-correct">
              {praiseFor(peakCombo)?.text} 本轮最高连对 ×{peakCombo}
            </p>
          )}
          <div className="flex gap-3">
            <Button variant="bare" size="auto"
              type="button"
              onClick={() => {
                // 保持优先级顺序再来一轮，只是把进度与连对归零
                setQueue([...words]);
                setIndex(0);
                setFlash("none");
                setPraise(null);
                setCombo(0);
                setPeakCombo(0);
                setNextLabel("");
                setStats({ known: 0, unknown: 0, mastered: 0 });
              }}
              className="rounded-full bg-ink px-5 py-2 text-[13px] text-paper"
            >
              再来一轮
            </Button>
            <Button variant="bare" size="auto"
              type="button"
              onClick={onExit}
              className="rounded-full border border-line px-5 py-2 text-[13px] text-ink-soft"
            >
              返回词表
            </Button>
          </div>
        </div>
      ) : current ? (
        <>
          <div className="flex flex-1 flex-col justify-center">
            <button
              type="button"
              onClick={() => void speak(current.word)}
              className={`rounded-[14px] border px-8 py-10 text-center transition-colors ${cardBg}`}
            >
              <p className="font-serif text-[34px] leading-tight tracking-tight text-ink">
                {current.word}
              </p>
              {current.phonetic && (
                <p className="mt-2 font-mono text-[12px] text-ink-mute">{current.phonetic}</p>
              )}

              {!hideDefs && (
                <div className="mt-6 border-t border-line-soft pt-5">
                  {current.definitions.length > 0 ? (
                    <ul className="space-y-1.5">
                      {current.definitions.map((d, i) => (
                        <li key={i} className="flex gap-2 text-[13.5px] leading-[1.7]">
                          {d.pos && (
                            <span className="shrink-0 font-mono text-[11px] text-accent">{d.pos}</span>
                          )}
                          <span className="text-ink-soft">{d.zh}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[12.5px] italic text-ink-mute">释义待补</p>
                  )}
                  {current.example && (
                    <p className="mt-3 font-serif text-[12.5px] leading-[1.7] text-ink-mute">
                      {current.example}
                    </p>
                  )}
                  <div className="mt-3">
                    <ExamEvidence word={current.word} rank={current.examRank} variant="full" />
                  </div>
                  <p className="mt-2 text-[11px] text-ink-mute">
                    已认识 {current.reviewCount}/3 次 · 优先级 {Math.round(current.priority)}
                    {current.reason ? ` · ${current.reason}` : ""}
                  </p>
                </div>
              )}
            </button>
          </div>

          {/* 答对反馈：固定高度，鼓励语换句时卡片不上下跳 */}
          <div className="mt-3 flex min-h-[32px] items-center justify-center">
            {flash === "known" && praise ? (
              <p
                key={combo}
                className="pop flex items-baseline gap-2 font-serif text-[23px] leading-none text-correct"
              >
                {praise.text}
                <span className="text-[17px]" aria-hidden="true">
                  {praise.emoji}
                </span>
                {combo >= 2 && (
                  <span className="font-sans text-[11px] font-normal text-ink-mute">连对 ×{combo}</span>
                )}
              </p>
            ) : flash === "unknown" ? (
              <p className="text-[12px] text-ink-mute">没关系，这个词待会儿还会再出现</p>
            ) : null}
          </div>

          {/* 跟读评测 + AI 配图：卡面多模态（点读在大卡上，这里放打分与配图） */}
          <div className="mt-3 rounded-[10px] border border-line-soft bg-paper-deep/40 px-3 py-2">
            <ReadAlong text={current.word} compact />
            <div className="mt-2 border-t border-line-soft pt-2">
              <WordImage
                word={current.word}
                sense={current.definitions[0]?.zh}
                compact
              />
            </div>
          </div>

          {/* 认识/不认识 —— 常驻可点 */}
          <div className="mt-2 flex gap-3">
            <button
              type="button"
              disabled={busy || flash !== "none"}
              onClick={() => judge("unknown")}
              className="flex-1 rounded-[10px] border border-line py-3 text-[14px] text-ink-soft transition-colors hover:border-wrong hover:text-wrong disabled:opacity-35"
            >
              😵 不认识
            </button>
            <button
              type="button"
              disabled={busy || flash !== "none"}
              onClick={() => judge("known")}
              className="flex-1 rounded-[10px] bg-correct py-3 text-[14px] text-white transition-opacity hover:opacity-90 disabled:opacity-35"
            >
              😊 认识
            </button>
          </div>

          {/* 答完出现手动划走：例句留给用户慢慢看，不再 0.3s 自动切 */}
          {flash !== "none" && (
            <button
              type="button"
              onClick={advance}
              className="mt-3 w-full rounded-[10px] bg-ink py-3 text-[14px] font-medium text-paper transition-opacity hover:opacity-90"
            >
              下一个 →
            </button>
          )}
        </>
      ) : null}
    </div>
  );
}
