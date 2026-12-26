"use client";

import { useMemo, useState } from "react";
import { delJson, patchJson } from "@/lib/api-client";
import { VOCAB_RATE } from "@/lib/pronounce";
import type { VocabItem, VocabQueue } from "@/lib/types";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import {
  BookOpenText,
  Brain,
  Headphones,
  Layers,
  Search,
  Volume2,
  X,
} from "lucide-react";

type Props = {
  tab: "learning" | "mastered";
  sort: "recent" | "priority";
  onSortChange: (sort: "recent" | "priority") => void;
  onTabChange: (tab: "learning" | "mastered") => void;
  words: VocabItem[];
  queue: VocabQueue | undefined;
  isLoading: boolean;
  error: unknown;
  onMutate: () => void;
  onStartFlash: () => void;
  onStartAudio: () => void;
  /** 进「背单词」验证模式（连对 3 次过关），跟刷词、随身听并列，不是游戏厅里的一关 */
  onStartReview: () => void;
  /** 进「单词串故事」：把生词串成一篇英文小故事，目标词加粗并附中文释义 */
  onStartStory: () => void;
};

/** 优先级分档：决定左饰条与计量条颜色 */
function priorityBand(score: number): "is-high" | "is-mid" | "is-low" {
  if (score >= 80) return "is-high";
  if (score >= 60) return "is-mid";
  return "is-low";
}

/** 词性 → 学术色标（名词绿 / 动词琥珀 / 形容词靛 / 副词紫 / 其它灰） */
function posClass(pos: string): string {
  const p = (pos || "").toLowerCase();
  if (p.startsWith("n")) return "is-noun";
  if (p.startsWith("v")) return "is-verb";
  if (p.startsWith("adj") || p.startsWith("a")) return "is-adj";
  if (p.startsWith("adv") || p.startsWith("r")) return "is-adv";
  return "is-other";
}

/**
 * 词表视图：释义直接可见、搜索、发音、快速移除。
 * v2.1 起每行带优先级与到期状态——这两个数就是「先背哪个」的依据，
 * 不用点进去才知道为什么它排在这儿。
 * 视觉（vocab-studio）：词典式词条卡 + 学术词性标 + 进度点 + 优先级计量条。
 */
export function WordListView({
  tab,
  sort,
  onSortChange,
  onTabChange,
  words,
  isLoading,
  error,
  onMutate,
  onStartFlash,
  onStartAudio,
  onStartReview,
  onStartStory,
}: Props) {
  const { confirm, dialog } = useConfirm();
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    if (!query.trim()) return words;
    const q = query.trim().toLowerCase();
    return words.filter(
      (w) =>
        w.word.toLowerCase().includes(q) ||
        w.definitions.some((d) => d.zh.toLowerCase().includes(q)),
    );
  }, [words, query]);

  const speak = (word: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const u = new SpeechSynthesisUtterance(word);
    u.lang = "en-US";
    // 0.9 在 TTS 引擎上明显拖腔，词表点喇叭要「一点就听清」
    u.rate = VOCAB_RATE;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  };

  const removeWord = async (word: string) => {
    if (
      !(await confirm({
        title: `从生词本移除 “${word}”？`,
        description: "移除后不会再出现在复习队列里，需要的话可以重新点词加入。",
        confirmText: "移除",
      }))
    )
      return;
    await delJson("/api/vocab", { word });
    void onMutate();
  };

  const resetWord = async (id: string) => {
    await patchJson(`/api/vocab/${id}`, { action: "reset" });
    void onMutate();
  };

  return (
    <div>
      {/* 学习中 / 已掌握 + 排序 */}
      <div className="vw-section-head">
        <div className="vw-tabs" role="tablist" aria-label="学习状态">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "learning"}
            className={`vw-tab ${tab === "learning" ? "is-on" : ""}`}
            onClick={() => onTabChange("learning")}
          >
            学习中 {tab === "learning" ? words.length : ""}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "mastered"}
            className={`vw-tab ${tab === "mastered" ? "is-on" : ""}`}
            onClick={() => onTabChange("mastered")}
          >
            已掌握 {tab === "mastered" ? words.length : ""}
          </button>
        </div>

        <div className="vw-sort" role="tablist" aria-label="排序">
          <button
            type="button"
            role="tab"
            aria-selected={sort === "recent"}
            className={`vw-sort-btn ${sort === "recent" ? "is-on" : ""}`}
            onClick={() => onSortChange("recent")}
          >
            最近添加
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={sort === "priority"}
            className={`vw-sort-btn ${sort === "priority" ? "is-on" : ""}`}
            onClick={() => onSortChange("priority")}
          >
            优先级
          </button>
        </div>
      </div>

      {/*
        背单词 / 单词串故事入口：并排两张动作卡。
        背单词考的就是这份生词本，指标直接写回这里；
        单词串故事从随身听二级 tab 提升为一眼可见的独立入口。
      */}
      {tab === "learning" && words.length > 0 && (
        <div className="vw-action-grid vw-rise">
          <button type="button" onClick={onStartReview} className="vw-action-card">
            <span className="vw-action-icon" aria-hidden>
              <Brain size={21} strokeWidth={1.8} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="vw-action-title">背单词 · 连对 3 次才算过</span>
              <span className="vw-action-desc">
                先给词不给义，近义词当干扰；全部过关后再走一轮回顾
              </span>
            </span>
            <span className="vw-action-cta">
              开始
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden>
                <path d="M2.5 6h7M6.5 3l3 3-3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          </button>

          <button type="button" onClick={onStartStory} className="vw-action-card is-story">
            <span className="vw-action-icon" aria-hidden>
              <BookOpenText size={21} strokeWidth={1.8} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="vw-action-title">单词串故事 · 边读边记</span>
              <span className="vw-action-desc">
                随机挑 8 个生词串成一篇英文小故事，目标词加粗并附中文释义，还能熄屏连续听
              </span>
            </span>
            <span className="vw-action-cta">
              开始
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden>
                <path d="M2.5 6h7M6.5 3l3 3-3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          </button>
        </div>
      )}

      {/* 搜索框 */}
      {words.length > 0 && (
        <div className="vw-search">
          <Search size={15} className="vw-search-icon" aria-hidden />
          <Input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索单词或释义…"
            className="h-auto border-0 bg-transparent p-0 shadow-none focus-visible:ring-0"
          />
        </div>
      )}

      {/* 加载/错误/空 */}
      {isLoading && <p className="py-16 text-center text-[14.5px] text-ink-mute">加载中…</p>}
      {error != null && (
        <p className="py-12 text-center text-[14.5px] text-wrong">
          {error instanceof Error ? error.message : "加载失败"}
        </p>
      )}

      {!isLoading && error == null && words.length === 0 && (
        <div className="vw-empty vw-rise">
          <p className="vw-empty-title">
            {tab === "learning" ? "生词本还是空的" : "还没有已掌握的单词"}
          </p>
          <p className="vw-empty-desc">
            {tab === "learning"
              ? "上面「词书」里可以一键导入四六级高频词，「导入」里可以粘自己的词表，刷题时点单词也能加进来"
              : "认识满 3 次的词会自动移到这里"}
          </p>
        </div>
      )}

      {/* 词表：词典式词条卡 */}
      {!isLoading && error == null && filtered.length > 0 && (
        <ul className="vw-list">
          {filtered.map((word, idx) => {
            const band = priorityBand(word.priority);
            const shownPos = word.definitions[0]?.pos ?? "";
            return (
              <li
                key={word.id}
                data-vl-row=""
                className={`vw-entry vw-rise ${band} ${word.overdue ? "is-overdue" : ""}`}
                style={{ animationDelay: `${Math.min(idx, 8) * 35}ms` }}
              >
                {/* 发音 */}
                <button
                  type="button"
                  onClick={() => speak(word.word)}
                  aria-label={`朗读 ${word.word}`}
                  className="vw-speak"
                >
                  <Volume2 size={17} strokeWidth={1.8} aria-hidden />
                </button>

                {/* 单词 + 释义 */}
                <div className="vw-entry-main">
                  <div className="vw-word-line">
                    <span data-vl-word="" className="vw-word">
                      {word.word}
                    </span>
                    {word.phonetic && <span className="vw-phon">{word.phonetic}</span>}
                    {shownPos && (
                      <span className={`vw-pos ${posClass(shownPos)}`}>{shownPos}</span>
                    )}
                    <span
                      className="vw-meter"
                      title={word.reason || `优先级 ${Math.round(word.priority)}`}
                    >
                      <span className="vw-meter-bar" aria-hidden>
                        <i style={{ width: `${Math.min(100, Math.max(8, word.priority))}%` }} />
                      </span>
                      {Math.round(word.priority)}
                    </span>
                    {tab === "learning" && (
                      <span className="vw-dots" title={`已背对 ${word.reviewCount}/3 次`}>
                        {[0, 1, 2].map((i) => (
                          <span
                            key={i}
                            className={`vw-dot ${i < word.reviewCount ? "is-on" : ""}`}
                          />
                        ))}
                      </span>
                    )}
                    <span className={`vw-due ${word.overdue ? "is-overdue" : ""}`}>
                      {word.dueLabel}
                    </span>
                  </div>

                  {word.definitions.length > 0 ? (
                    <p data-vl-def="" className="vw-def">
                      {word.definitions.map((d) => `${d.pos} ${d.zh}`).join("；")}
                    </p>
                  ) : (
                    <p className="vw-def" style={{ opacity: 0.55, fontStyle: "italic" }}>
                      释义待补
                    </p>
                  )}
                  {word.example && <p className="vw-example">{word.example}</p>}
                  {word.reason && (
                    <div className="vw-meta">
                      <span className="vw-tag">{word.reason}</span>
                    </div>
                  )}
                </div>

                {/* 操作 */}
                <div className="vw-entry-side">
                  <button
                    type="button"
                    onClick={() => void removeWord(word.word)}
                    className="vw-remove"
                    aria-label={`移除 ${word.word}`}
                  >
                    <X size={14} strokeWidth={2} aria-hidden />
                  </button>
                  {tab === "mastered" && (
                    <button
                      type="button"
                      onClick={() => void resetWord(word.id)}
                      className="vw-reset"
                    >
                      移回
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* 底部固定操作栏 */}
      {!isLoading && error == null && tab === "learning" && words.length > 0 && (
        <div className="vw-dock">
          <div className="vw-dock-inner">
            <button type="button" onClick={onStartFlash} className="vw-dock-btn is-primary">
              <Layers size={15} strokeWidth={1.8} aria-hidden />
              刷词
            </button>
            <button type="button" onClick={onStartReview} className="vw-dock-btn is-accent">
              <Brain size={15} strokeWidth={1.8} aria-hidden />
              背单词
            </button>
            <button type="button" onClick={onStartAudio} className="vw-dock-btn">
              <Headphones size={15} strokeWidth={1.8} aria-hidden />
              随身听
            </button>
          </div>
        </div>
      )}
      {dialog}
    </div>
  );
}
