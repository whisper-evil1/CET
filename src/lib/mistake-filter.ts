import type { MistakeItem } from "./types";

/**
 * 错题收纳（/mistakes 错题清单）的检索与筛选纯函数。
 *
 * 设计目标：不引任何第三方搜索库，个人错题量（几十到几百条）在服务端内存里
 * 做「全文匹配 + 精确筛选 + 分页」已经足够快，且 URL 可分享、无 JS 也能用。
 *
 * 规则：
 *   - q：按空白拆成多个关键词（全角空格也算），**全部命中**才算匹配（AND），
 *        大小写不敏感；检索范围覆盖 题型 / 卷名 / 篇名 / 题号 / 题干 /
 *        全部选项（字母与文本）/ 解析 / 逐项分析 / 原文依据 / 你的选择 / 正确答案。
 *   - type / paper / choice：分别对题型、卷名、误选选项做精确等值匹配，可与 q 叠加。
 *   - page：从 1 开始，越界时由页面夹到有效区间。
 */

export const MISTAKE_PAGE_SIZE = 6;

export type MistakeFilter = {
  q: string;
  type: string;
  paper: string;
  choice: string;
  page: number;
};

function one(v: string | string[] | undefined): string {
  if (Array.isArray(v)) return v[0] ?? "";
  return v ?? "";
}

export function parseMistakeFilters(
  sp?: Record<string, string | string[] | undefined> | null,
): MistakeFilter {
  const rawQ = one(sp?.q).replace(/[\s\u3000]+/g, " ").trim().slice(0, 80);
  const type = one(sp?.type).trim().slice(0, 60);
  const paper = one(sp?.paper).trim().slice(0, 120);
  const choice = one(sp?.choice).trim().slice(0, 12);
  const pn = Number.parseInt(one(sp?.page), 10);
  const page = Number.isFinite(pn) && pn >= 1 ? Math.min(Math.floor(pn), 9999) : 1;
  return { q: rawQ, type, paper, choice, page };
}

export function hasMistakeFilter(f: Pick<MistakeFilter, "q" | "type" | "paper" | "choice">): boolean {
  return Boolean(f.q || f.type || f.paper || f.choice);
}

export function mistakeKeywords(q: string): string[] {
  return q
    .toLowerCase()
    .split(" ")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 8);
}

export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * 单个检索词的匹配规则：
 *   - 纯英文/数字词（如 A、49、listening、2024）按「词边界」匹配：
 *     不允许夹在其他英文/数字中间 —— 这样搜「49」不会命中 2024，搜「listening」
 *     不会命中带 listening 片段的无关串；中文紧邻数字仍然算边界（第49题 → 命中）。
 *   - 含中文 / 标点 / 空格的词按普通子串匹配（已统一小写）。
 * 高亮端（mistake-collection.tsx）使用同一规则，保证「命中的才高亮」。
 */
export function matchMistakeToken(haystack: string, token: string): boolean {
  if (!token) return false;
  if (/^[a-z0-9]+$/.test(token)) {
    const re = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(token)}(?=[^a-z0-9]|$)`);
    return re.test(haystack);
  }
  return haystack.includes(token);
}

export function mistakeTypeOf(m: MistakeItem): string {
  return m.question.type?.trim() || "未分类";
}

/** 检索用全文（全部小写）：一次拼好供所有关键词共享 */
export function mistakeHaystack(m: MistakeItem): string {
  const q = m.question;
  const options = q.options.map((o) => `${o.key} ${o.text}`).join(" ");
  const optAnalysis = q.optionAnalysis
    ? Object.entries(q.optionAnalysis)
        .map(([k, v]) => `${k} ${v}`)
        .join(" ")
    : "";
  return [
    mistakeTypeOf(m),
    q.paperTitle,
    q.passageTitle ?? "",
    `第${q.number}题`,
    String(q.number),
    q.stem,
    options,
    q.analysis ?? "",
    optAnalysis,
    q.evidenceText ?? "",
    m.choice,
    q.answer,
  ]
    .join(" \n ")
    .toLowerCase();
}

export function filterMistakes(mistakes: MistakeItem[], f: MistakeFilter): MistakeItem[] {
  const kws = mistakeKeywords(f.q);
  return mistakes.filter((m) => {
    if (f.type && mistakeTypeOf(m) !== f.type) return false;
    if (f.paper && m.question.paperTitle !== f.paper) return false;
    if (f.choice && (m.choice ?? "").trim() !== f.choice) return false;
    if (kws.length) {
      const hs = mistakeHaystack(m);
      if (!kws.every((k) => matchMistakeToken(hs, k))) return false;
    }
    return true;
  });
}

/** 近 N 天每日新增错题（服务端按本地日期归桶，标签随数据下发，客户端不再算日期避免时区水合差） */
export function mistakeRhythm(
  mistakes: MistakeItem[],
  days = 14,
): { key: string; label: string; count: number }[] {
  const pad = (n: number) => String(n).padStart(2, "0");
  const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const map = new Map<string, number>();
  for (const m of mistakes) {
    const d = new Date(m.createdAt);
    if (Number.isNaN(d.getTime())) continue;
    const k = dayKey(d);
    map.set(k, (map.get(k) ?? 0) + 1);
  }
  const now = new Date();
  const out: { key: string; label: string; count: number }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const k = dayKey(d);
    out.push({ key: k, label: `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, count: map.get(k) ?? 0 });
  }
  return out;
}
