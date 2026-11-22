import type { AiContextInput } from "./ai";
import { lookupOffline } from "./offline-dict";

/**
 * 云端模型不可用时的内置讲解。
 *
 * 为什么不用「通用答题步骤」凑数：
 *   问「这一段是什么意思」，回一段「先看题干定位关键词」的模板，等于没回答。
 *   演示场景里这种回答最伤——评委一眼看出是套话。
 *   所以这里改成就地取材：从服务端已经拿到的文章段落、题干、官方解析、
 *   逐项分析、离线词库里拼出「针对这道题、这一段」的内容。
 *
 * 硬约束：只搬运真实数据，不生成任何没有出处的中文翻译。
 *   没有模型就做不了逐句翻译，这一点直接说清楚，比编一段译文安全。
 */

const STOP_WORDS = new Set([
  "that", "this", "these", "those", "there", "their", "them", "they", "then", "than",
  "with", "without", "from", "into", "about", "above", "after", "again", "against",
  "because", "before", "being", "below", "between", "both", "could", "should", "would",
  "does", "doing", "during", "each", "every", "have", "having", "which", "while", "what",
  "when", "where", "whether", "whose", "will", "were", "been", "more", "most", "much",
  "many", "some", "such", "only", "over", "very", "also", "just", "like", "make", "made",
  "other", "another", "according", "passage", "author", "following", "statement", "true",
  "false", "question", "answer", "choose", "best", "most", "least", "probably",
  "suggest", "suggests", "indicate", "indicates", "imply", "implies", "point", "mainly",
  "purpose", "title", "text", "word", "line", "paragraph", "first", "second", "third",
]);

/** 转折 / 因果 / 举例 / 研究结论 —— 四六级阅读的考点几乎都压在这几类句子上 */
const SENTENCE_MARKERS: { kind: string; words: string[] }[] = [
  { kind: "转折", words: ["however", "but ", "yet ", "nevertheless", "in fact", "actually", "although", "though "] },
  { kind: "因果", words: ["therefore", "thus", "consequently", "as a result", "because", "since ", "so that"] },
  { kind: "举例", words: ["for example", "for instance", "such as"] },
  { kind: "研究", words: ["study", "research", "survey", "data", "found that", "shows that", "suggests that", "according to"] },
];

type Paragraph = { label: string; text: string };

function words(text: string): string[] {
  return (text.match(/[A-Za-z][A-Za-z'-]{2,}/g) ?? []).map((w) => w.toLowerCase());
}

/** 从题干里挑可用于定位的关键词：专有名词优先，其余按长度取长词 */
function keywords(stem: string, options: { text: string }[]): string[] {
  const raw = `${stem} ${options.map((o) => o.text).join(" ")}`.match(/[A-Za-z][A-Za-z'-]{3,}/g) ?? [];
  const seen = new Set<string>();
  const picked: { word: string; weight: number }[] = [];

  for (const token of raw) {
    const lower = token.toLowerCase();
    if (STOP_WORDS.has(lower) || seen.has(lower)) continue;
    seen.add(lower);
    // 首字母大写且不在句首 → 多半是人名/地名/机构名，定位价值更高
    const proper = /^[A-Z]/.test(token);
    picked.push({ word: lower, weight: proper ? 3 : lower.length >= 7 ? 2 : 1 });
  }

  return picked
    .sort((a, b) => b.weight - a.weight || b.word.length - a.word.length)
    .slice(0, 6)
    .map((p) => p.word);
}

/** 在段落里找关键词，命中最多的那段就是题目出处 */
function locate(paragraphs: Paragraph[], keys: string[]) {
  let best: { index: number; hits: string[]; score: number } | null = null;

  paragraphs.forEach((p, index) => {
    const text = p.text.toLowerCase();
    const hits = keys.filter((k) => text.includes(k));
    const score = hits.reduce((sum, k) => sum + Math.min(3, text.split(k).length - 1), 0);
    if (!best || score > best.score) best = { index, hits, score };
  });

  const found = best as { index: number; hits: string[]; score: number } | null;
  if (!found || found.score === 0) return null;
  return { ...found, paragraph: paragraphs[found.index] };
}

/** 切句，用于挑关键句 */
function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 20);
}

function pickKeySentence(text: string): { kind: string; sentence: string } | null {
  const list = sentences(text);
  for (const marker of SENTENCE_MARKERS) {
    const hit = list.find((s) => marker.words.some((w) => s.toLowerCase().includes(w)));
    if (hit) return { kind: marker.kind, sentence: hit };
  }
  return null;
}

/** 释义清理：剥掉 [计] [法] 这类专业标注，只留学习者要的那一两个义项 */
function cleanDefinition(raw: string): string {
  return raw
    .split(/[;；]/)
    .map((part) => part.trim())
    .filter((part) => part && !part.startsWith("["))
    .slice(0, 2)
    .join("；");
}

/**
 * 词性取不到时，从释义开头读。
 *
 * 词库里有大量词条的 pos 字段是空的，词性写在释义最前面：
 * thick → { pos: "", zh: "a. 厚的…" }。只看 pos 字段会把它归到「其他」，
 * 分堆结果就不能用了。
 */
function posFromZh(zh: string): string {
  const m = zh.trim().match(/^(a|adj|ad|adv|n|v|vt|vi|prep|conj|pron)\./i);
  return m ? m[1].toLowerCase() : "";
}

function mainPos(definitions: { pos: string; zh: string }[]): string {
  for (const d of definitions) {
    const p = (d.pos ?? "").toLowerCase().trim() || posFromZh(d.zh ?? "");
    if (!p) continue;
    // 先判 adv / adj：startsWith("ad") 会把 adj 也吞掉，顺序错了就把形容词当副词
    if (p.startsWith("adv") || p === "ad") return "副词";
    if (p.startsWith("adj") || p === "a") return "形容词";
    if (p.startsWith("n")) return "名词";
    if (p.startsWith("v")) return "动词";
  }
  return "其他";
}

/**
 * 查词时顺带做一次词形还原。
 *
 * 词库是原形表，不含 crawling / specimens / adapting 这些变形（源码注释也写了
 * 「不做词形还原，调用方负责」）。不还原的话，选词填空里一半的词会掉进「其他」。
 * 只覆盖规则变化，够应付四六级词形；不规则变化查不到就算了，不猜。
 */
function lookupWithForms(word: string) {
  const direct = lookupOffline(word);
  if (direct) return direct;

  const candidates: string[] = [];
  if (word.endsWith("ies")) candidates.push(`${word.slice(0, -3)}y`);
  if (word.endsWith("es")) candidates.push(word.slice(0, -2));
  if (word.endsWith("s")) candidates.push(word.slice(0, -1));
  for (const suffix of ["ing", "ed"]) {
    if (!word.endsWith(suffix)) continue;
    const base = word.slice(0, -suffix.length);
    candidates.push(base, `${base}e`);
    // running → run：去掉重复的尾字母
    if (base.length > 2 && base[base.length - 1] === base[base.length - 2]) {
      candidates.push(base.slice(0, -1));
    }
  }

  for (const candidate of candidates) {
    if (candidate.length < 3) continue;
    const entry = lookupOffline(candidate);
    if (entry) return entry;
  }
  return null;
}

/**
 * 从段落里挑出生词，释义取自本地词库（14930 词），查不到的不显示。
 *
 * 筛选规则不是「查得到就列」——那样会挑出 september、across、country 这类
 * 初高中词，读者只会觉得被当成了零基础。这里只用词库自带的考试标签卡：
 * 必须带 cet6 / ky / toefl / ielts / gre 之一，且不带 zk（中考）、gk（高考）。
 * 释义里的 [计] [法] 这类专业标注也一并剥掉，那是词典的冗余，不是学习者要的。
 */
function difficultWords(text: string, limit = 4): { word: string; phonetic: string; zh: string }[] {
  const picked: { word: string; phonetic: string; zh: string; score: number }[] = [];
  const seen = new Set<string>();

  for (const token of text.match(/[A-Za-z][A-Za-z'-]{5,}/g) ?? []) {
    const lower = token.toLowerCase();
    if (seen.has(lower) || STOP_WORDS.has(lower)) continue;
    seen.add(lower);

    const entry = lookupWithForms(lower);
    if (!entry) continue;

    const tags = entry.tags ?? [];
    const advanced = tags.some((t) => ["cet6", "ky", "toefl", "ielts", "gre"].includes(t));
    const basic = tags.some((t) => t === "zk" || t === "gk");
    if (!advanced || basic) continue;

    const zh = cleanDefinition(entry.definitions.map((d) => d.zh).filter(Boolean).join("；"));
    if (!zh) continue;

    // 不带 cet4 标签的通常更难，优先列；同档按长度降序，长词更可能是考点
    picked.push({ word: lower, phonetic: entry.phonetic ?? "", zh, score: tags.includes("cet4") ? 0 : 1 });
  }

  return picked
    .sort((a, b) => b.score - a.score || b.word.length - a.word.length)
    .slice(0, limit)
    .map(({ word, phonetic, zh }) => ({ word, phonetic, zh }));
}

/**
 * 截断引用时落在句子边界上。
 *
 * 原来直接 slice 到第 N 个字，官方解析经常被切在词中间——「原文只说双方有共」
 * 这种半句话比不显示更糟，读者会以为是内容缺失。
 */
function quote(text: string, max = 260): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;

  const cut = clean.slice(0, max);
  const stops = [cut.lastIndexOf("。"), cut.lastIndexOf("；"), cut.lastIndexOf("."), cut.lastIndexOf(";"), cut.lastIndexOf("，")];
  const last = Math.max(...stops);
  return `${last > max * 0.5 ? cut.slice(0, last + 1) : cut}…`;
}

/**
 * 选词填空的「段落」里存的是 A)～O) 的词库，不是文章正文。
 *
 * 不排掉的话会出现「这段的主题句：A) adapting B) consciously…」这种荒唐引用——
 * 这类题库把词库和文章放在同一字段里，光看段落数分不出来。
 */
function looksLikeWordBank(text: string): boolean {
  return (text.match(/[A-O]\)\s/g) ?? []).length >= 4;
}

/** 按离线词库的词性把选项分堆：选词填空真正有用的第一步就是判词性 */
function groupByPos(options: { key: string; text: string }[]) {
  const groups: Record<string, string[]> = { 名词: [], 动词: [], 形容词: [], 副词: [], 其他: [] };

  for (const option of options) {
    const word = option.text.trim();
    if (!word || word.includes(" ")) continue;
    const entry = lookupWithForms(word.toLowerCase());
    groups[entry ? mainPos(entry.definitions) : "其他"].push(word);
  }

  return groups;
}

type Intent = "meaning" | "option" | "general";

function detectIntent(question: string): Intent {
  if (/选项|错在|为什么|为何|为什么选|排除|干扰/.test(question)) return "option";
  if (/这段|这句|那句|意思|翻译|读懂|看不懂|生词|单词|什么意思|讲什么/.test(question)) return "meaning";
  return "general";
}

/**
 * 生成内置讲解。
 *
 * 返回 Markdown：前端用 ReactMarkdown 渲染，标题层级只用到「加粗 + 有序列表」，
 * 与应用内其他 AI 回答的排版保持一致。
 */
export function buildMockAnswer(ctx: AiContextInput, question: string): string {
  const paragraphs = (ctx.paragraphs ?? []).filter((p) => !looksLikeWordBank(p.text));
  const isBankedCloze = ctx.question.options.length >= 10;
  const keys = keywords(ctx.question.stem, ctx.question.options);
  const hit = locate(paragraphs, keys);
  const intent = detectIntent(question);
  const lines: string[] = [];

  lines.push("> 云端模型这次没连上，下面是按原文做的定位讲解，不是通用套话。");
  lines.push("");

  /* ---- 选词填空：词库当正文引用会闹笑话，单独走一条路 ---- */
  if (isBankedCloze) {
    const groups = groupByPos(ctx.question.options);
    const filled = Object.entries(groups).filter(([, list]) => list.length > 0);

    if (filled.length) {
      lines.push("**这是选词填空，先把选项按词性分堆**");
      lines.push("");
      for (const [name, list] of filled) {
        lines.push(`- ${name}：${list.join("、")}`);
      }
      lines.push("");
      lines.push("词性一对，能填的空就从十五个缩到三四个，这是这类题唯一有效的第一步。");
      lines.push("");
    }

    lines.push("**填空的判定顺序**");
    lines.push("");
    lines.push("1. 看空格前面：冠词、形容词、介词后面多半是名词；主语后面缺的是谓语动词。");
    lines.push("2. 看空格后面：-ly 结尾修饰动词或形容词；比较级前只能放形容词或副词。");
    lines.push("3. 词性对上以后再看搭配，而不是先猜意思——意思对但词性错的选项一定是坑。");
    lines.push("4. 一个词只出现一次，填完把整句回读一遍，读不通就是选错了。");
    lines.push("");

    if (ctx.correctAnswer) {
      lines.push(`**参考答案：${ctx.correctAnswer}**`);
      lines.push("");
    }
    if (ctx.analysis?.trim()) {
      lines.push("**官方解析**");
      lines.push("");
      lines.push(quote(ctx.analysis, 320));
      lines.push("");
    } else {
      lines.push("> 提交后题目下方会出现「答案与解析」，那里有每个空的判定依据。");
    }

    return lines.join("\n");
  }

  if (!paragraphs.length) {
    lines.push("这道题的原文没有取到，只能先给方法：先看题干里的专有名词，回原文找同一段，");
    lines.push("再把四个选项和原句逐词对照，对不上的直接划掉。");
    return lines.join("\n");
  }

  /* ---- 一、定位到原文 ---- */
  if (hit) {
    lines.push(`**这道题出在 [${hit.paragraph.label}] 段**`);
    lines.push("");
    lines.push(`> ${quote(hit.paragraph.text)}`);
    lines.push("");
    if (hit.hits.length) {
      lines.push(`题干和选项里的 ${hit.hits.slice(0, 3).map((h) => `「${h}」`).join("、")} 都落在这一段。`);
      lines.push("");
    }
  } else {
    lines.push("**题干关键词没有在原文里直接出现**");
    lines.push("");
    lines.push("这通常意味着题目问的是概括或推断，不是细节定位。先从每段首句读起，");
    lines.push(`这篇文章共 ${paragraphs.length} 段，最后一段往往是结论。`);
    lines.push("");
  }

  /* ---- 二、关键句 ---- */
  if (hit) {
    const key = pickKeySentence(hit.paragraph.text);
    const list = sentences(hit.paragraph.text);
    if (key) {
      lines.push(`**这段的关键句（${key.kind}）**`);
      lines.push("");
      lines.push(`> ${quote(key.sentence, 200)}`);
      lines.push("");
      lines.push(`${key.kind}句往往是出题点：命题人喜欢把这里的条件、范围或因果方向换掉。`);
      lines.push("");
    } else if (list.length) {
      lines.push("**这段的主题句**");
      lines.push("");
      lines.push(`> ${quote(list[0], 200)}`);
      lines.push("");
      lines.push("英文段落多在首句给主题，后面的句子是例证或展开。");
      lines.push("");
    }
  }

  /* ---- 三、生词（本地词库，释义有出处） ---- */
  if (hit && (intent === "meaning" || intent === "general")) {
    const vocab = difficultWords(hit.paragraph.text);
    if (vocab.length) {
      lines.push("**这段里的词，可以先拿下这几个**");
      lines.push("");
      vocab.forEach((v, i) => {
        lines.push(`${i + 1}. ${v.word}${v.phonetic ? ` /${v.phonetic}/` : ""}：${v.zh}`);
      });
      lines.push("");
    }
  }

  /* ---- 四、题目本身的解析（官方数据，最该先看） ---- */
  const hasAnalysis = Boolean(ctx.analysis && ctx.analysis.trim());
  const optionEntries = ctx.optionAnalysis ? Object.entries(ctx.optionAnalysis) : [];

  if (ctx.correctAnswer) {
    // 「答案是 B，你选的是 B」读起来像机器在念字段，答对答错该用不同的话
    if (ctx.myChoice && ctx.myChoice === ctx.correctAnswer) {
      lines.push(`**你选对了，这题答案是 ${ctx.correctAnswer}**`);
    } else if (ctx.myChoice) {
      lines.push(`**这题答案是 ${ctx.correctAnswer}，你选的是 ${ctx.myChoice}**`);
    } else {
      lines.push(`**这题答案是 ${ctx.correctAnswer}**`);
    }
    lines.push("");
  }

  if (hasAnalysis) {
    lines.push("**官方解析**");
    lines.push("");
    lines.push(quote(ctx.analysis ?? "", 320));
    lines.push("");
  }

  if (optionEntries.length && (intent === "option" || intent === "general")) {
    lines.push("**逐项看**");
    lines.push("");
    for (const [key, value] of optionEntries.slice(0, 4)) {
      lines.push(`- ${key}. ${quote(value, 120)}`);
    }
    lines.push("");
  }

  if (!ctx.correctAnswer && !hasAnalysis) {
    lines.push("**答案与解析还没解锁**");
    lines.push("");
    lines.push("提交这题之后，题目下方会出现「答案与解析」，那时这里的回答会带上正确答案和每个错项的具体错因。");
    lines.push("");
  }

  lines.push("> 逐句翻译需要云端模型。用邮箱验证码登录一次，这个窗口就会切到真模型。");

  return lines.join("\n");
}
