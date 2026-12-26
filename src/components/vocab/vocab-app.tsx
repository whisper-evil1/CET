"use client";

import { useCallback, useEffect, useState } from "react";
import { Link } from "next-view-transitions";
import useSWR from "swr";
import { postJson, swrFetcher } from "@/lib/api-client";
import type { VocabItem, VocabQueue } from "@/lib/types";
import { WordListView } from "./word-list-view";
import { FlashSession } from "./flash-session";
import { AudioPlayer } from "./audio-player";
import { StoryBuilder } from "./story-builder";
import { WordbookShelf } from "./wordbook-shelf";
import { ImportView } from "./import-view";
import { ReviewGame } from "@/components/arcade/review-game";
import { BarChart3, BookOpen, LibraryBig, Upload } from "lucide-react";

type Section = "vocab" | "books" | "import";
type View = "list" | "flash" | "audio" | "review" | "story";
type SortKey = "recent" | "priority";

const SECTIONS: { key: Section; label: string; icon: typeof BookOpen }[] = [
  { key: "vocab", label: "生词本", icon: BookOpen },
  { key: "books", label: "词书", icon: LibraryBig },
  { key: "import", label: "导入", icon: Upload },
];

const TITLES: Record<Section, string> = {
  vocab: "生词本",
  books: "词书",
  import: "导入单词",
};

const HERO_SUB: Record<Section, string> = {
  vocab: "把刷题、阅读里遇到的生词收进词典编纂室——按优先级排、按记忆曲线复习，连对 3 次才算过。",
  books: "书架式词书管理：四六级高频、我的词本，一键设默认、开始背。",
  import: "粘贴文本或上传 txt / csv / json，批量把词收进生词本。",
};

/**
 * /vocab 顶层结构：
 *   生词本 —— 词表（可按优先级排）、刷词、随身听、背单词（记忆曲线）
 *   词书   —— 书架（左右布局）：阅读生词 + 四六级高频 + 我的词本，
 *            可新建/改名/删/设默认/加词，直接背（四选一刷词模式）
 *   导入   —— 粘贴文本 / 上传 txt、csv、json
 *
 * 刷词队列优先用 /api/vocab/queue 的排序结果（按优先级）；
 * 接口没返回时退回按最近添加排序的词表，功能不依赖接口成功与否。
 *
 * 视觉（vocab-studio）：温纸 Hero 光带 + 词典式词条卡 + 学术词性标，
 * 与闯关（arcade-glow）、创作（create-studio）同为分区换装，不共享容器类。
 */
export function VocabApp() {
  const [section, setSection] = useState<Section>("vocab");
  const [tab, setTab] = useState<"learning" | "mastered">("learning");
  const [view, setView] = useState<View>("list");
  const [sort, setSort] = useState<SortKey>("recent");

  const { data, isLoading, error, mutate } = useSWR<VocabItem[]>(
    `/api/vocab?status=${tab}${sort === "priority" ? "&sort=priority" : ""}`,
    swrFetcher,
    { revalidateOnFocus: false },
  );

  const { data: queue, mutate: mutateQueue } = useSWR<VocabQueue>(
    "/api/vocab/queue?limit=60",
    swrFetcher,
    { revalidateOnFocus: false },
  );

  const words = data ?? [];
  const queueWords = queue?.items ?? [];
  const learningCount = tab === "learning" ? words.length : (queue?.learningCount ?? 0);
  const dueCount = queue?.dueCount ?? 0;
  const newCount = queue?.newCount ?? 0;

  const refreshAll = useCallback(() => {
    void mutate();
    void mutateQueue();
  }, [mutate, mutateQueue]);

  /* 进入词表时自动补全缺失释义 */
  useEffect(() => {
    if (section !== "vocab" || tab !== "learning" || isLoading) return;
    const hasEmpty = words.some((w) => w.definitions.length === 0);
    if (!hasEmpty) return;
    // 后台静默补全，完成后刷新列表
    postJson<{ total: number; filled: number }>("/api/vocab/refresh", {})
      .then((res) => {
        if (res.filled > 0) void mutate();
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section, tab, isLoading]);

  const handleExit = useCallback(() => {
    setView("list");
    refreshAll();
  }, [refreshAll]);

  /*
   * 支持 /vocab?mode=review 直接落在背词模式：
   * 旧链接（曾经挂在游戏厅的 /arcade/review）与站内跳转都还指向这个模式，
   * 用 query 而不是新路由，是因为它本来就是生词本的一个视图。
   */
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const mode = params.get("mode");
    if (mode === "review") setView("review");
    if (mode === "audio") setView("audio");
    if (mode === "flash") setView("flash");
    if (mode === "story") setView("story");
    // 老 /study 重定向过来会带 tab=books，直接落在词书页签
    const tab = params.get("tab");
    if (tab === "books") setSection("books");
  }, []);

  if (view === "flash") {
    return <FlashSession words={queueWords.length > 0 ? queueWords : words} onExit={handleExit} />;
  }
  if (view === "audio") {
    return <AudioPlayer words={words} onExit={handleExit} />;
  }
  if (view === "story") {
    return <StoryBuilder vocabWords={words} onExit={handleExit} />;
  }
  if (view === "review") {
    return (
      <div className="vocab-skin mx-auto w-full max-w-[1180px] px-5 pb-28">
        <div className="flex flex-wrap items-end justify-between gap-2 py-5">
          <div className="min-w-0">
            <h1 className="vw-hero-title !mt-0 !text-[26px]">背单词</h1>
            <p className="vw-hero-sub">
              用你生词本里的词出题：先只给单词，认识的才进四选一；连对 3 次才过，
              全部过关后再走一轮回顾。答对答错都会回写记忆曲线。
            </p>
          </div>
          <button
            type="button"
            onClick={handleExit}
            className="shrink-0 rounded-full border border-line px-3.5 py-1.5 text-[12px] text-ink-soft transition-colors hover:border-ink-mute hover:text-ink"
          >
            ← 回词表
          </button>
        </div>
        <ReviewGame embedded onExit={handleExit} />
      </div>
    );
  }

  /*
   * 容器宽度：760 → 1180。
   * 760 在 1440 屏上只占一半，词书两栏被压到 720px，右栏只剩 370px，
   * 词表里「单词列 + 音标列」的固定宽一挤，释义列就被压成竖排一个字一行。
   * 放宽到 1180 后两栏都有余量，窄屏仍由 px/pb 自适应。
   */
  return (
    <div className="vocab-skin min-h-screen pb-28">
      {/* Hero：温纸光带 + 标题 + 统计胶囊 */}
      <header className="vw-hero">
        <div className="vw-hero-inner">
          <div className="min-w-0">
            <span className="vw-hero-kicker">Word Atelier</span>
            <h1 className="vw-hero-title">
              {TITLES[section]}
              {section === "vocab" && <em> · 词典编纂室</em>}
            </h1>
            <p className="vw-hero-sub">{HERO_SUB[section]}</p>
          </div>
          {section === "vocab" && (
            <div className="vw-hero-stats">
              <span className="vw-pill">
                学习中 <b>{learningCount}</b>
              </span>
              {dueCount > 0 && (
                <span className="vw-pill is-due">
                  今日待复习 <b>{dueCount}</b>
                  {newCount > 0 ? ` · 新词 ${newCount}` : ""}
                </span>
              )}
              <Link href="/vocab/stats" className="vw-pill" style={{ cursor: "pointer" }}>
                学习数据 <b>↗</b>
              </Link>
            </div>
          )}
          {section !== "vocab" && (
            <div className="vw-hero-stats">
              <Link href="/vocab/stats" className="vw-pill">
                <BarChart3 size={14} aria-hidden /> 学习数据
              </Link>
            </div>
          )}
        </div>
      </header>

      <div className="mx-auto max-w-[1180px] px-5 sm:px-6">
        {/* 三入口（学习数据入口在 Hero 右侧统计胶囊里，不重复挂） */}
        <div className="vw-section-head">
          <nav className="vw-tabs" aria-label="生词本分区">
            {SECTIONS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.key}
                  type="button"
                  className={`vw-tab ${section === item.key ? "is-on" : ""}`}
                  onClick={() => setSection(item.key)}
                >
                  <Icon size={13} className="inline -mt-px mr-1" aria-hidden />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        {section === "vocab" && (
          <WordListView
            tab={tab}
            sort={sort}
            onSortChange={setSort}
            onTabChange={setTab}
            words={words}
            queue={queue}
            isLoading={isLoading}
            error={error}
            onMutate={refreshAll}
            onStartFlash={() => setView("flash")}
            onStartAudio={() => setView("audio")}
            onStartReview={() => setView("review")}
            onStartStory={() => setView("story")}
          />
        )}

        {section === "books" && <WordbookShelf onImported={refreshAll} />}

        {section === "import" && <ImportView onImported={refreshAll} />}
      </div>
    </div>
  );
}
