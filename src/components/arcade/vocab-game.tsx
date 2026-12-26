"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IconSpeaker } from "@/components/icons";
import { Link } from "next-view-transitions";
import { apiFetch } from "@/lib/api-client";
import type { VocabItem, VocabQueue } from "@/lib/types";
import { speakText, VOCAB_RATE, prefetchSpeech } from "@/lib/pronounce";
import type { PoolWord } from "./word-pool";
import { ComboBurst, GameHud, StarRow } from "./game-hud";
import { GameLoading } from "./match-ui";
import { praiseFor, PRAISE_LINES } from "@/lib/praise";
import { createVoiceQueue, sleep } from "@/lib/voice-queue";

import { Button } from "@/components/ui/button";
/**
 * 趣味背单词：释义四选一闯关。
 *
 * 出题不另造数据 —— 题面来自 /api/vocab/queue（按优先级排好的今日队列），
 * 干扰项从同一个词库里取别的词的释义，答完立刻回写调度接口：
 *   答对 → grade=good（间隔推进）  答错/超时 → grade=again（10 分钟后再来）
 * 这样「玩游戏」和「背单词」是同一份数据，玩完生词本里真的前进了，不是另起一套进度。
 */

const ROUND_SIZE = 10;
const SECONDS_PER_WORD = 20;
const FEEDBACK_MS = 850;
const MAX_HEARTS = 3;

type Round = {
  item: VocabItem;
  options: { key: string; text: string }[];
  answerKey: string;
};

function defText(item: VocabItem): string {
  if (!item.definitions || item.definitions.length === 0) return "（释义待补）";
  return item.definitions
    .slice(0, 2)
    .map((d) => `${d.pos ? `${d.pos} ` : ""}${d.zh}`)
    .join("；");
}

/**
 * 选项文案：只取第一条释义、前三个义项，最多 40 字。
 *
 * 为什么不能直接用 defText：离线词库的释义动辄一整行，country 甚至会带出
 * 「[计] DOS外部命令:用于设定国家代码，包括日期时间及货币格式」这种跟四六级无关的义项。
 * 四个选项各自三四行，卡片立刻变成长文，四选一也没法一眼扫完。
 * 所有选项走同一套收敛规则，不会只截正确项，所以不影响公平。
 */
function defOption(item: VocabItem): string {
  const first = item.definitions?.[0];
  if (!first) return "";
  const senses: string[] = [];
  for (const raw of (first.zh || "").split(/[,，;；]/)) {
    // 去掉 [经] [计] [医] 这类词典领域标记，并把「[经] 政府」和「政府」合并成一条
    const clean = raw.replace(/\[[^\]]{1,6}\]/g, "").trim();
    if (!clean || senses.includes(clean)) continue;
    senses.push(clean);
    if (senses.length >= 3) break;
  }
  const text = `${first.pos ? `${first.pos} ` : ""}${senses.join("，")}`.trim();
  return text.length > 40 ? `${text.slice(0, 40)}…` : text;
}

/** 占位/测试释义：出现这些字样的一律不当题面、也不当干扰项 */
const PLACEHOLDER_DEF = /测试词|占位|待补|TODO|lorem ipsum|test word|dummy/i;

/**
 * 这条词能不能用来出题。
 *
 * 起因：演示账号里混进过 `zzzzipitrddjka`（释义「测试词一」）这类测试数据，
 * 结果题面是个根本不存在的词，三个干扰项也全是「测试词一/二/三」。
 * 脏数据本体已经从库里清掉，但导入接口对用户是开放的，谁都能再灌进来，
 * 所以在出题这一层再拦一道 —— 数据干净时这里什么都不会挡。
 *
 * 判定故意放松：只拦「明显不是词」的，宁可漏判，不能把真词误挡在门外。
 */
function isPlayable(item: VocabItem): boolean {
  if (!item.definitions || item.definitions.length === 0) return false;
  // 占位判定看完整释义，不看截断后的选项文案
  const raw = item.definitions.map((d) => d.zh || "").join(" ");
  if (!raw.trim() || PLACEHOLDER_DEF.test(raw)) return false;
  if (defOption(item).length < 2) return false;
  const w = (item.word || "").trim();
  if (!/^[a-z][a-z'’\- ]*$/i.test(w)) return false; // 纯字母，允许短语/连字符/撇号
  if (/([a-z])\1{2,}/i.test(w)) return false; // zzzz 这种连续重复不是英语词
  if (w.replace(/[\s'’\-]/g, "").length > 24) return false; // 去掉分隔符还超长基本是乱敲
  return true;
}

function shuffle<T>(list: T[]): T[] {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

/** 用别的词的释义当干扰项；释义太短或重复的跳过，凑不满就少给几个选项 */
const posOf = (item: VocabItem): string =>
  (item.definitions?.[0]?.pos || "").split(/[.,，、/]/)[0]?.trim().toLowerCase() ?? "";

function buildRounds(items: VocabItem[]): Round[] {
  // 先把不可能是真词的条目剔掉 —— 它们既不能当题面，也不能当干扰项
  const pool = items.filter((item) => isPlayable(item));
  if (pool.length === 0) return [];
  const target = pool.slice(0, ROUND_SIZE);
  const rounds: Round[] = [];

  for (const item of target) {
    const correct = defOption(item);
    const seen = new Set<string>([correct]);
    const distractors: string[] = [];
    // 同词性的词先当干扰项：system 是 n，旁边摆 adv. 以后 / adv. 也许，
    // 不用看词义就知道排除，等于白送一分
    const targetPos = posOf(item);
    const others = shuffle(pool.filter((p) => p.id !== item.id)).sort((a, b) => {
      const score = (w: VocabItem) => (targetPos && posOf(w) === targetPos ? 0 : 1);
      return score(a) - score(b);
    });
    for (const other of others) {
      const text = defOption(other);
      if (seen.has(text) || text.length < 2) continue;
      seen.add(text);
      distractors.push(text);
      if (distractors.length >= 3) break;
    }
    if (distractors.length < 3) continue;

    // 先打乱文案再贴 A/B/C/D：先贴字母再打乱，界面上会出现 A、B、D、C 这种顺序
    const options = shuffle([correct].concat(distractors)).map((text, i) => ({
      key: String.fromCharCode(65 + i),
      text,
    }));
    const answer = options.find((o) => o.text === correct);
    if (!answer) continue;
    rounds.push({ item, options, answerKey: answer.key });
  }
  return rounds;
}

function starsFor(accuracy: number): number {
  if (accuracy >= 90) return 3;
  if (accuracy >= 70) return 2;
  if (accuracy >= 50) return 1;
  return 0;
}

/**
 * 词书兜底词 → VocabItem。
 *
 * 起因：新用户生词本是空的，`/api/vocab/queue` 返回 0 条，
 * 这一关直接停在「词库还没词」的空态 —— 从游戏厅点进来什么都玩不了。
 * 配对四连早就用 `/api/vocab/game-pool` 做了词书兜底，这一关补上同一套兜底。
 *
 * 词书词的 id 置空：它不在任何人的生词本里，答完没有可回写的行，
 * 写回前判空跳过即可（见 submit）。
 */
function poolToVocabItem(p: {
  word: string;
  phonetic: string | null;
  definition: string;
  pos: string;
  rank: number | null;
}): VocabItem {
  return {
    // 合成唯一 id：buildRounds 靠 id 去重挑干扰项，全空会被当成同一个词，凑不出四个选项
    id: `book:${p.word.toLowerCase()}`,
    word: p.word,
    phonetic: p.phonetic,
    definitions: [{ pos: p.pos || "", zh: p.definition }],
    example: null,
    exampleZh: null,
    sourceContext: null,
    reviewCount: 0,
    status: "learning",
    createdAt: new Date(0).toISOString(),
    dueAt: null,
    dueLabel: "词书",
    overdue: false,
    intervalDays: 0,
    ease: 2.5,
    lapses: 0,
    priority: 0,
    reason: "词书高频词",
    examRank: p.rank,
    examTags: null,
    source: "wordbook",
    wordbookId: null,
  };
}

type Phase = "loading" | "empty" | "error" | "playing" | "result";

export function VocabGame() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [errorText, setErrorText] = useState("");
  const [rounds, setRounds] = useState<Round[]>([]);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [left, setLeft] = useState(SECONDS_PER_WORD);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [peakCombo, setPeakCombo] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [wrong, setWrong] = useState<{ word: string; answer: string }[]>([]);
  const [hearts, setHearts] = useState(MAX_HEARTS);
  const [outOfHearts, setOutOfHearts] = useState(false);
  const [results, setResults] = useState<boolean[]>([]);
  /** 本局词是否来自词书兜底（生词本不足一局时为 true） */
  const [fromBook, setFromBook] = useState(false);
  /** 当前词是否正在发音（喇叭按钮的呼吸态） */
  const [speaking, setSpeaking] = useState(false);
  /** 发音失败时的可见提示：安卓部分内置浏览器两种通道都用不了 */
  const [audioHint, setAudioHint] = useState("");

  const timerRef = useRef<number | null>(null);
  const advanceRef = useRef<number | null>(null);
  const praiseRef = useRef<number | null>(null);
  /** 自动发音走同一条队列，鼓励语和下一个单词不会叠在一起 */
  const voice = useRef(createVoiceQueue()).current;
  /** 当前该读哪个词：队列排到时如果已经换词了，就跳过这条过期的 */
  const liveWord = useRef("");

  const clearTimers = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (advanceRef.current !== null) {
      window.clearTimeout(advanceRef.current);
      advanceRef.current = null;
    }
    if (praiseRef.current !== null) {
      window.clearTimeout(praiseRef.current);
      praiseRef.current = null;
    }
  }, []);

  const load = useCallback(async () => {
    setPhase("loading");
    setErrorText("");
    try {
      const queue = await apiFetch<VocabQueue>("/api/vocab/queue?limit=60&includeMastered=0");
      let built = buildRounds(queue.items ?? []);

      // 生词本不够一局时用词书兜底，否则新用户点进来只会看到「词库还没词」
      let usedBook = false;
      if (built.length < 3) {
        const pool = await apiFetch<{ items: PoolWord[] }>(
          "/api/vocab/game-pool?size=40&level=cet4",
        );
        const bookRounds = buildRounds((pool.items ?? []).map(poolToVocabItem));
        if (bookRounds.length > built.length) {
          built = bookRounds;
          usedBook = true;
        }
      }

      if (built.length === 0) {
        setPhase("empty");
        return;
      }
      setFromBook(usedBook);
      setRounds(built);
      // 前几个词的读音先取回来：换题就能立刻出声
      built.slice(0, 6).forEach((item) => prefetchSpeech(item.item.word, "en"));
      setIndex(0);
      setPicked(null);
      setScore(0);
      setCombo(0);
      setPeakCombo(0);
      setCorrectCount(0);
      setWrong([]);
      setHearts(MAX_HEARTS);
      setOutOfHearts(false);
      setResults([]);
      setLeft(SECONDS_PER_WORD);
      setPhase("playing");
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : "加载失败");
      setPhase("error");
    }
  }, []);

  useEffect(() => {
    void load();
    return clearTimers;
  }, [load, clearTimers]);

  const round = rounds[index];
  const currentWord = round?.item.word ?? "";

  /** 读一个词：先音频文件、再语音合成，两条都不通才提示（与做题页同一套通道） */
  const speakWord = useCallback(async (text: string, manual = false, rate = VOCAB_RATE) => {
    if (!text) return;
    setSpeaking(true);
    const channel = await speakText(text, "en", rate);
    setSpeaking(false);
    if (manual) {
      setAudioHint(channel === "failed" ? "这台设备的浏览器发不了声，换 Chrome / Safari 试试" : "");
    }
  }, []);

  /* 每换一个词自动读一遍：背单词的第一步是听清读音，不是先猜释义。
     首次进入时浏览器可能拦掉「无手势播放」，此时静默失败，点喇叭即可。 */
  useEffect(() => {
    liveWord.current = currentWord;
    if (phase !== "playing" || !currentWord) return;
    const word = currentWord;
    // 排队：如果上一条鼓励语还在说，等它说完再读这个词
    voice.enqueue(async () => {
      if (liveWord.current !== word) return; // 已经翻到别的词了，别补读
      await speakWord(word);
    }, 3400);
  }, [phase, currentWord, speakWord, voice]);

  /* 鼓励语音频预取：答对瞬间就要出声，不等取流 */
  useEffect(() => {
    PRAISE_LINES.forEach((line) => prefetchSpeech(line, "en"));
  }, []);

  /* 下一题读音预先取回：850ms 自动切题时能立刻开口 */
  useEffect(() => {
    const nextWord = rounds[index + 1]?.item.word;
    if (nextWord) prefetchSpeech(nextWord, "en");
  }, [rounds, index]);

  const submit = useCallback(
    (grade: "good" | "again") => {
      if (!round) return;
      // 词书兜底词的合成 id 以 book: 开头，生词本里没有这一行，不回写记忆曲线
      if (!round.item.id || round.item.id.startsWith("book:")) return;
      void apiFetch(`/api/vocab/${round.item.id}/review`, {
        method: "POST",
        body: JSON.stringify({ grade }),
      }).catch(() => {
        /* 落库失败不影响本局继续，下次进生词本仍按原计划 */
      });
    },
    [round],
  );

  const decide = useCallback(
    (key: string | null) => {
      if (!round || picked !== null) return;
      const ok = key === round.answerKey;
      setPicked(key ?? "");
      submit(ok ? "good" : "again");
      // 命值在答错/超时时扣，扣到 0 就提前收关（已答的题照常写回，不白答）
      const nextHearts = ok ? hearts : Math.max(0, hearts - 1);
      setResults((list) => list.concat([ok]));

      if (ok) {
        const nextCombo = combo + 1;
        setCorrectCount((n) => n + 1);
        setCombo(nextCombo);
        setPeakCombo((peak) => (nextCombo > peak ? nextCombo : peak));
        setScore((s) => s + 10 + Math.min(nextCombo, 5) * 2);
        // 答对就出声：1 连也是 Nice!，和画面上的鼓励语共用 praiseFor，避免图文不一致。
        // 本关 850ms 后自动切题，所以鼓励语最多占 1800ms，到点放行，不挤掉下一题读音。
        const praise = praiseFor(nextCombo);
        if (praise) {
          if (praiseRef.current !== null) window.clearTimeout(praiseRef.current);
          /*
           * 鼓励语也进队列，并且先占位：这样 850ms 后切词时，
           * 新单词会排在它后面，不会出现「两句人声同时响」。
           * 110ms 是让画面彩蛋先炸开、紧接着开口；1800ms 是占位上限。
           */
          voice.enqueue(async () => {
            await sleep(110);
            // 期间如果用户已经切词，这句鼓励就不念了，免得和正在读的单词抢
            if (liveWord.current !== round.item.word) return;
            await speakWord(praise.say, false, 1.05);
          }, 1800);
        }
      } else {
        setCombo(0);
        setHearts(nextHearts);
        setWrong((list) =>
          list.concat([{ word: round.item.word, answer: defText(round.item) }]).slice(0, 12),
        );
        // 错了先把这个词的读音补上：记住声音比记住四个汉字管用
        void speakWord(round.item.word, false, 0.9);
      }

      const dead = nextHearts <= 0;

      advanceRef.current = window.setTimeout(() => {
        setPicked(null);
        if (dead) {
          setOutOfHearts(true);
          setPhase("result");
          return;
        }
        setIndex((i) => {
          const next = i + 1;
          if (next >= rounds.length) {
            setPhase("result");
            return i;
          }
          setLeft(SECONDS_PER_WORD);
          return next;
        });
      }, FEEDBACK_MS);
    },
    [combo, hearts, picked, round, rounds.length, speakWord, submit],
  );

  // 倒计时：到 0 按「没答上来」处理，计入错题
  useEffect(() => {
    if (phase !== "playing" || picked !== null) return;
    timerRef.current = window.setInterval(() => {
      setLeft((v) => {
        if (v <= 1) {
          if (timerRef.current !== null) {
            window.clearInterval(timerRef.current);
            timerRef.current = null;
          }
          decide(null);
          return 0;
        }
        return v - 1;
      });
    }, 1000);
    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [phase, picked, index, decide]);

  const accuracy = useMemo(() => {
    const answered = correctCount + wrong.length;
    return answered === 0 ? 0 : Math.round((correctCount / answered) * 100);
  }, [correctCount, wrong.length]);

  if (phase === "loading") {
    return (
      <GameLoading text="正在按优先级取词…" />
    );
  }

  if (phase === "error") {
    return (
      <div className="card-soft mt-5 p-8 text-center">
        <p className="text-[13.5px] text-wrong">{errorText || "加载失败"}</p>
        <Button variant="bare" size="auto"
          type="button"
          onClick={() => void load()}
          className="mt-4 rounded-full bg-ink px-5 py-2 text-[13px] text-paper"
        >
          重试
        </Button>
      </div>
    );
  }

  if (phase === "empty") {
    return (
      <div className="card-soft mt-5 p-8 text-center">
        <p className="font-serif text-[17px] text-ink">词库还没词，先建个词库</p>
        <p className="mx-auto mt-2 max-w-[36ch] text-[12.5px] leading-[1.8] text-ink-mute">
          闯关的题目全部来自你自己的生词本。去词书里一键导入四六级高频词，回来就能开局。
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <Link href="/vocab" className="rounded-full bg-ink px-5 py-2 text-[13px] text-paper">
            去词书导词
          </Link>
          <Link
            href="/vocab?tab=import"
            className="rounded-full border border-line px-5 py-2 text-[13px] text-ink-soft"
          >
            粘贴自己的词表
          </Link>
        </div>
      </div>
    );
  }

  if (phase === "result") {
    const stars = starsFor(accuracy);
    return (
      <div className="card-soft mt-5 p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[10.5px] tracking-[0.24em] text-accent uppercase">Round clear</p>
            <h2 className="mt-2 font-serif text-[24px] text-ink">本关结束</h2>
          </div>
          <div className="text-right">
            <p className="font-serif text-[30px] leading-none text-ink">{score}</p>
            <p className="mt-1 text-[11px] text-ink-mute">分</p>
          </div>
        </div>

        <div className="mt-3 flex items-center gap-3">
          <StarRow stars={stars} size={22} />
          {outOfHearts && (
            <span className="rounded-full bg-wrong-soft px-2.5 py-1 text-[11px] text-wrong">
              命用完了 · 提前收关
            </span>
          )}
        </div>

        <div className="mt-5 grid grid-cols-3 gap-3">
          {[
            { label: "正确率", value: `${accuracy}%` },
            { label: "最高连击", value: String(peakCombo) },
            { label: "答对", value: `${correctCount}/${Math.max(results.length, 1)}` },
          ].map((cell) => (
            <div key={cell.label} className="rounded-[11px] border border-line bg-paper/60 p-3">
              <p className="text-[10.5px] text-ink-mute">{cell.label}</p>
              <p className="mt-1 font-serif text-[19px] text-ink">{cell.value}</p>
            </div>
          ))}
        </div>

        {wrong.length > 0 && (
          <div className="mt-5">
            <p className="text-[12px] text-ink-soft">
              这几个词记一下，已经排到 10 分钟后再出现：
            </p>
            <ul className="mt-2 divide-y divide-line-soft border-t border-line">
              {wrong.map((item) => (
                <li key={item.word} className="flex flex-wrap items-baseline gap-x-2 py-2">
                  <span className="font-serif text-[15px] text-ink">{item.word}</span>
                  <span className="text-[12px] text-ink-soft">{item.answer}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-6 flex flex-wrap gap-3">
          <Button variant="bare" size="auto"
            type="button"
            onClick={() => void load()}
            className="rounded-full bg-ink px-5 py-2.5 text-[13px] text-paper transition-opacity hover:opacity-85"
          >
            再来一关
          </Button>
          <Link
            href="/vocab/stats"
            className="rounded-full bg-tint-jade px-5 py-2.5 text-[13px] text-jade-ink transition-opacity hover:opacity-90"
          >
            看学习数据
          </Link>
          <Link
            href="/vocab"
            className="rounded-full border border-line px-5 py-2.5 text-[13px] text-ink-soft transition-colors hover:border-accent hover:text-accent"
          >
            看生词本
          </Link>
        </div>
      </div>
    );
  }

  if (!round) return null;

  return (
    <div className="card-soft relative mt-5 overflow-hidden">
      <ComboBurst combo={combo} />
      <GameHud
        hearts={hearts}
        maxHearts={MAX_HEARTS}
        combo={combo}
        score={score}
        dots={rounds.map((_, i) => {
          if (i < results.length) return results[i] ? "done-right" : "done-wrong";
          return i === index ? "current" : "todo";
        })}
        timer={{ left, total: SECONDS_PER_WORD }}
      />

      {fromBook && (
        <p className="border-b border-line-soft bg-surface px-4 py-2 text-[11px] leading-[1.6] text-ink-mute sm:px-6">
          本局词来自四级词书（还没进你的生词本），答完不写记忆曲线。
        </p>
      )}

      {/* 桌面端把赛道撑起来：一屏里只有中间一小块，会像在看缩略图 */}
      <div className="flex flex-col px-5 py-8 sm:min-h-[min(66vh,600px)] sm:px-9 sm:py-11">
        {/* 词区（标签 + 单词 + 音标）必须是一个整体：拆成三个兄弟，justify-between 会把音标甩到卡片中间 */}
        <div className="flex flex-1 flex-col justify-center pt-2">
          <p className="text-[10.5px] tracking-[0.22em] text-ink-mute uppercase">选出正确释义</p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <p className="break-words font-serif text-[32px] leading-tight g-ink sm:text-[46px]">
              {round.item.word}
            </p>
            <button
              type="button"
              onClick={() => void speakWord(round.item.word, true)}
              aria-label="播放单词读音"
              title="听读音"
              className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#e7dfd2] text-[16px] transition-colors hover:border-[var(--game-blue)] hover:text-[var(--game-blue)] ${
                speaking ? "speaking-pulse bg-[var(--game-blue-soft)] text-[var(--game-blue)]" : "bg-white text-[var(--game-blue-deep)]"
              }`}
            >
              <IconSpeaker size={18} />
            </button>
          </div>
          {round.item.phonetic && (
            <p className="mt-1.5 font-mono text-[12.5px] text-ink-mute">{round.item.phonetic}</p>
          )}
          {audioHint && <p className="mt-1 text-[11.5px] text-wrong">{audioHint}</p>}
        </div>

        <ul className="grid gap-3 pt-8 sm:grid-cols-2">
          {round.options.map((option) => {
            const isAnswer = option.key === round.answerKey;
            const isPicked = picked === option.key;
            const revealed = picked !== null;
            const tone = !revealed
              ? "opt-tact"
              : isAnswer
                ? "opt-tact is-correct"
                : isPicked
                  ? "opt-tact is-wrong"
                  : "opt-tact is-dim";
            return (
              <li key={option.key}>
                <button
                  type="button"
                  disabled={revealed}
                  onClick={() => decide(option.key)}
                  className={`${tone} text-[13.5px] leading-[1.6]`}
                >
                  <span
                    className="mt-[1px] flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-semibold text-white"
                    style={{
                      background: revealed && isAnswer
                        ? "linear-gradient(150deg, var(--glow-jade), var(--glow-jade-deep))"
                        : revealed && isPicked
                          ? "linear-gradient(150deg, var(--glow-coral), var(--glow-coral-deep))"
                          : "linear-gradient(150deg, #d9cfc2, #bfb3a2)",
                    }}
                  >
                    {option.key}
                  </span>
                  <span className="min-w-0 flex-1">{option.text}</span>
                </button>
              </li>
            );
          })}
        </ul>

        {picked !== null && (
          <p
            className={`mt-4 text-[12.5px] ${
              picked === round.answerKey ? "text-correct" : "text-wrong"
            }`}
          >
            {picked === round.answerKey
              ? "对了 · 下次间隔会拉长"
              : picked === ""
                ? `超时 · 正确答案：${round.options.find((o) => o.key === round.answerKey)?.text ?? ""}`
                : `错了 · 正确答案：${round.options.find((o) => o.key === round.answerKey)?.text ?? ""}`}
          </p>
        )}
      </div>
    </div>
  );
}
