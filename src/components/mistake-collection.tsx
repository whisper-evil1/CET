import type { ReactNode } from "react";
import { Link } from "next-view-transitions";
import type { MistakeItem, MistakeSummary, OptionAnalysis } from "@/lib/types";
import {
  MISTAKE_PAGE_SIZE,
  escapeRegExp,
  filterMistakes,
  mistakeKeywords,
  mistakeTypeOf,
  type MistakeFilter,
} from "@/lib/mistake-filter";

/**
 * 错题清单的「收纳 + 精准检索」区（服务端组件 · 无 JS 也能用）。
 *
 * 为什么用 URL 查询参数而不是纯客户端过滤：
 *   - 结果可分享、可刷新不丢；不依赖 hydration；
 *   - 与上方数据图表的下钻链接（?type= / ?paper= / ?choice=）天然串联；
 *   - 个人错题量在服务端内存里 filtering 已足够快（几十~几百条）。
 *
 * 收纳策略：
 *   - 默认每页 6 条，卡片默认折叠只露一行摘要（题号/题型/卷名/对错选项/题干片段）；
 *   - 点击 <summary> 展开完整选项、作答、解析、逐项分析与原文依据；
 *   - 有检索词时自动展开命中卡片，并在题干/选项/解析里 <mark> 高亮命中词。
 */

function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 找出文本里所有命中区间（与 lib/mistake-filter.ts 的 matchMistakeToken 同一口径） */
function findRanges(text: string, tokens: string[]): [number, number][] {
  const lower = text.toLowerCase();
  const out: [number, number][] = [];
  for (const tok of tokens) {
    if (!tok) continue;
    if (/^[a-z0-9]+$/.test(tok)) {
      // 英文/数字词按词边界匹配，group 1 才是命中词本身（前缀字符只用于定位）
      const re = new RegExp(`(?:^|[^a-z0-9])(${escapeRegExp(tok)})(?=[^a-z0-9]|$)`, "gi");
      let m: RegExpExecArray | null;
      while ((m = re.exec(text)) !== null) {
        const start = m.index + (m[0].length - m[1].length);
        out.push([start, start + m[1].length]);
        if (re.lastIndex <= m.index) re.lastIndex = m.index + 1;
      }
    } else {
      let from = 0;
      for (;;) {
        const i = lower.indexOf(tok, from);
        if (i < 0) break;
        out.push([i, i + tok.length]);
        from = i + tok.length;
      }
    }
  }
  if (out.length === 0) return out;
  out.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const merged: [number, number][] = [];
  for (const r of out) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push([r[0], r[1]]);
  }
  return merged;
}

/** 关键词高亮：把检索词按不区分大小写的方式标出来，其余原样输出 */
function Marks({ text, tokens }: { text: string; tokens: string[] }): ReactNode {
  if (!text) return null;
  if (tokens.length === 0) return <>{text}</>;
  const ranges = findRanges(text, tokens);
  if (ranges.length === 0) return <>{text}</>;
  const nodes: ReactNode[] = [];
  let pos = 0;
  ranges.forEach(([s, e], i) => {
    if (s > pos) nodes.push(<span key={`t${i}`}>{text.slice(pos, s)}</span>);
    nodes.push(
      <mark
        key={`m${i}`}
        style={{
          background: "rgba(245,158,11,.32)",
          color: "inherit",
          borderRadius: 2,
          padding: "0 2px",
        }}
      >
        {text.slice(s, e)}
      </mark>,
    );
    pos = e;
  });
  if (pos < text.length) nodes.push(<span key="t-end">{text.slice(pos)}</span>);
  return <>{nodes}</>;
}

export function MistakeCollection({
  mistakes,
  summary,
  filter,
}: {
  mistakes: MistakeItem[];
  summary: MistakeSummary;
  filter: MistakeFilter;
}) {
  const heading = (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 className="font-serif text-[20px] text-ink">错题清单</h2>
        <p className="mt-1 max-w-[70ch] text-[11.5px] leading-relaxed text-ink-mute">
          每页 6 道、卡片默认折叠收纳；检索框可搜题干、选项、解析、原文依据、卷名、题型与题号，多个关键词用空格分隔（需同时命中）。
        </p>
      </div>
    </div>
  );

  if (mistakes.length === 0) {
    return (
      <div>
        {heading}
        <p className="mt-4 rounded-[12px] border border-line bg-surface px-5 py-10 text-center text-[13px] text-ink-mute">
          目前还没有错题，保持住！答对每一题，这里就一直空着。
        </p>
      </div>
    );
  }

  const tokens = mistakeKeywords(filter.q);
  const matched = filterMistakes(mistakes, filter);
  const total = matched.length;
  const totalPages = Math.max(1, Math.ceil(total / MISTAKE_PAGE_SIZE));
  const page = Math.min(filter.page, totalPages);
  const start = (page - 1) * MISTAKE_PAGE_SIZE;
  const pageItems = matched.slice(start, start + MISTAKE_PAGE_SIZE);
  const hasFilter = Boolean(filter.q || filter.type || filter.paper || filter.choice);

  const buildHref = (patch: Partial<MistakeFilter>) => {
    const next = { ...filter, ...patch };
    const sp = new URLSearchParams();
    if (next.q) sp.set("q", next.q);
    if (next.type) sp.set("type", next.type);
    if (next.paper) sp.set("paper", next.paper);
    if (next.choice) sp.set("choice", next.choice);
    if (next.page && next.page > 1) sp.set("page", String(next.page));
    const qs = sp.toString();
    return qs ? `/mistakes?${qs}#mistakes-list` : "/mistakes#mistakes-list";
  };

  // 页码窗口：最多 5 个，两端可留省略号（纯展示，不生成死链）
  const pageNums: number[] = [];
  const from = Math.max(1, Math.min(page - 2, totalPages - 4));
  const to = Math.min(totalPages, from + 4);
  for (let i = from; i <= to; i++) pageNums.push(i);

  const chips: { label: string; href: string }[] = [];
  if (filter.q) chips.push({ label: `关键词「${filter.q}」`, href: buildHref({ q: "", page: 1 }) });
  if (filter.type) chips.push({ label: `题型「${filter.type}」`, href: buildHref({ type: "", page: 1 }) });
  if (filter.paper) chips.push({ label: `卷子「${filter.paper}」`, href: buildHref({ paper: "", page: 1 }) });
  if (filter.choice) chips.push({ label: `误选「选项 ${filter.choice}」`, href: buildHref({ choice: "", page: 1 }) });

  const formKey = `${filter.q}|${filter.type}|${filter.paper}|${filter.choice}`;

  return (
    <div>
      {heading}

      {/* ---------- 检索表单（GET，无 JS 可用；提交后回到本锚点） ---------- */}
      <form
        key={formKey}
        action="/mistakes#mistakes-list"
        method="get"
        role="search"
        aria-label="检索错题"
        className="mt-4 grid gap-2.5 rounded-[12px] border border-line bg-surface p-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_150px_180px_112px_auto]"
      >
        <label className="sr-only" htmlFor="mistake-q">
          检索错题关键词
        </label>
        <input
          id="mistake-q"
          type="search"
          name="q"
          defaultValue={filter.q}
          placeholder="搜题干 / 选项 / 解析 / 卷名 / 题号…"
          autoComplete="off"
          className="w-full rounded-[9px] border border-line bg-paper/60 px-3 py-2 text-[12.5px] text-ink outline-none transition-colors placeholder:text-ink-mute focus:border-accent/50"
          style={{ width: "100%", minWidth: 0 }}
        />

        <label className="sr-only" htmlFor="mistake-type">
          按题型筛选
        </label>
        <select
          id="mistake-type"
          name="type"
          defaultValue={filter.type}
          className="w-full rounded-[9px] border border-line bg-paper/60 px-2.5 py-2 text-[12px] text-ink-soft outline-none focus:border-accent/50"
          style={{ width: "100%", minWidth: 0 }}
        >
          <option value="">全部题型（{summary.byType.length}）</option>
          {summary.byType.map((t) => (
            <option key={t.type} value={t.type}>
              {t.type}（{t.count} 道）
            </option>
          ))}
          {filter.type && !summary.byType.some((t) => t.type === filter.type) && (
            <option value={filter.type}>{filter.type}</option>
          )}
        </select>

        <label className="sr-only" htmlFor="mistake-paper">
          按试卷筛选
        </label>
        <select
          id="mistake-paper"
          name="paper"
          defaultValue={filter.paper}
          className="w-full rounded-[9px] border border-line bg-paper/60 px-2.5 py-2 text-[12px] text-ink-soft outline-none focus:border-accent/50"
          style={{ width: "100%", minWidth: 0 }}
        >
          <option value="">全部试卷（{summary.byPaper.length}）</option>
          {summary.byPaper.map((p) => (
            <option key={p.paperId} value={p.title}>
              {p.title}（{p.wrongCount} 道）
            </option>
          ))}
          {filter.paper && !summary.byPaper.some((p) => p.title === filter.paper) && (
            <option value={filter.paper}>{filter.paper}</option>
          )}
        </select>

        <label className="sr-only" htmlFor="mistake-choice">
          按误选选项筛选
        </label>
        <select
          id="mistake-choice"
          name="choice"
          defaultValue={filter.choice}
          className="w-full rounded-[9px] border border-line bg-paper/60 px-2.5 py-2 text-[12px] text-ink-soft outline-none focus:border-accent/50"
          style={{ width: "100%", minWidth: 0 }}
        >
          <option value="">任意误选</option>
          {summary.byWrongChoice.map((c) => (
            <option key={c.choice} value={c.choice}>
              选项 {c.choice}（{c.count} 次）
            </option>
          ))}
          {filter.choice && !summary.byWrongChoice.some((c) => c.choice === filter.choice) && (
            <option value={filter.choice}>选项 {filter.choice}</option>
          )}
        </select>

        <div className="flex items-center gap-2">
          <button
            type="submit"
            className="rounded-[9px] bg-ink px-4 py-2 text-[12px] font-medium text-paper transition-opacity hover:opacity-85"
          >
            检索
          </button>
          {hasFilter && (
            <Link
              href="/mistakes#mistakes-list"
              className="shrink-0 rounded-[9px] border border-line px-3 py-2 text-[11.5px] text-ink-soft transition-colors hover:border-accent/50 hover:text-accent"
            >
              重置
            </Link>
          )}
        </div>
      </form>

      {/* ---------- 命中摘要与当前筛选条件 ---------- */}
      <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
        <span className="font-mono text-ink-mute">
          命中 <b className="text-ink">{total}</b> / 共 {mistakes.length} 道
        </span>
        {chips.map((c) => (
          <Link
            key={c.label}
            href={c.href}
            title="点击移除该条件"
            className="inline-flex items-center gap-1 rounded-full border border-accent/30 bg-accent-soft/55 px-2.5 py-0.5 text-[10.5px] text-accent transition-colors hover:border-accent/60"
          >
            {c.label}
            <span aria-hidden="true">×</span>
          </Link>
        ))}
        {hasFilter && (
          <Link href="/mistakes#mistakes-list" className="ml-auto text-[10.5px] text-ink-mute underline-offset-2 hover:text-ink hover:underline">
            清除全部筛选
          </Link>
        )}
      </div>

      {/* ---------- 列表 / 空态 ---------- */}
      {total === 0 ? (
        <div className="mt-4 rounded-[12px] border border-line bg-surface px-5 py-10 text-center">
          <p className="font-serif text-[17px] text-ink">没有找到匹配的错题</p>
          <p className="mx-auto mt-2 max-w-[52ch] text-[12px] leading-relaxed text-ink-mute">
            试试更短的关键词（如题号「49」、题型「细节题」或卷名片段「2024」），多个词要同时命中；
            也可以
            <Link href="/mistakes#mistakes-list" className="mx-1 text-accent underline-offset-2 hover:underline">
              清除全部筛选
            </Link>
            查看全部 {mistakes.length} 道错题。
          </p>
        </div>
      ) : (
        <ul className="mt-4 space-y-3">
          {pageItems.map((item) => {
            const q = item.question;
            const altText = q.analysis ?? "";
            const correctOpt = q.options.find((o) => o.key === q.answer);
            const wrongOpt = q.options.find((o) => o.key === item.choice);
            const optionAnalysis = (q.optionAnalysis as OptionAnalysis | null) ?? null;
            const typeLabel = mistakeTypeOf(item);
            const hl = (text: string) => <Marks text={text} tokens={tokens} />;
            return (
              <li key={item.id}>
                <details
                  open={tokens.length > 0}
                  className="group overflow-hidden rounded-[12px] border border-line bg-surface transition-shadow open:shadow-[0_14px_28px_-24px_rgba(23,24,26,0.35)] hover:border-line"
                >
                  <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-2.5 gap-y-1 px-4 py-3 outline-none focus-visible:ring-2 focus-visible:ring-[rgba(166,57,43,.3)] [&::-webkit-details-marker]:hidden">
                    <span className="font-mono text-[11px] text-wrong">{hl(`第${q.number}题`)}</span>
                    <span className="rounded-full border border-line px-2 py-0.5 text-[10.5px] text-ink-mute">
                      {hl(typeLabel)}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[11px] text-ink-mute">
                      {hl(`${q.paperTitle}${q.passageTitle ? ` · ${q.passageTitle}` : ""}`)}
                    </span>
                    <span className="shrink-0 whitespace-nowrap font-mono text-[10.5px]">
                      <span className="text-wrong">你选 {item.choice}</span>
                      <span className="mx-1 text-ink-mute">→</span>
                      <span className="text-correct">正确 {q.answer}</span>
                    </span>
                    <span className="shrink-0 text-[10px] text-ink-mute">{fmtDate(item.createdAt)}</span>
                    <span className="ml-1 shrink-0 text-[11px] text-accent group-open:hidden">展开解析 ⌄</span>
                    <span className="ml-1 hidden shrink-0 text-[11px] text-ink-mute group-open:inline">收起 ⌃</span>
                    <span className="block w-full truncate text-[12.5px] text-ink-soft">
                      {hl(q.stem)}
                    </span>
                  </summary>

                  <div className="border-t border-line-soft px-4 pb-4 pt-3">
                    <p className="text-[13.5px] leading-[1.8] text-ink">{hl(q.stem)}</p>

                    <ul className="mt-3 space-y-2">
                      {q.options.map((option) => {
                        const isCorrect = option.key === q.answer;
                        const isWrongChoice = option.key === item.choice && option.key !== q.answer;
                        const dimmed = !isCorrect && !isWrongChoice;
                        return (
                          <li
                            key={option.key}
                            className={[
                              "flex items-start gap-3 rounded-[8px] border px-3.5 py-2.5",
                              isCorrect
                                ? "border-correct/35 bg-correct-soft/75"
                                : isWrongChoice
                                  ? "border-wrong/35 bg-wrong-soft/75"
                                  : "border-line-soft bg-paper/45",
                              dimmed ? "opacity-65" : "",
                            ].join(" ")}
                          >
                            <span
                              className={[
                                "mt-[1px] grid h-5 w-5 shrink-0 place-items-center rounded-[5px] font-mono text-[10px]",
                                isCorrect
                                  ? "bg-correct text-white"
                                  : isWrongChoice
                                    ? "bg-wrong text-white"
                                    : "border border-line text-ink-mute",
                              ].join(" ")}
                            >
                              {isCorrect ? "✓" : isWrongChoice ? "✕" : option.key}
                            </span>
                            <span className="text-[13px] leading-[1.7] text-ink-soft">
                              {hl(option.text)}
                            </span>
                          </li>
                        );
                      })}
                    </ul>

                    <div className="mt-3 rounded-[9px] border border-line-soft bg-paper-deep/60 px-3.5 py-2.5">
                      <p className="text-[10px] tracking-[0.16em] text-ink-mute uppercase">你的作答</p>
                      <p className="mt-1 text-[12.5px] leading-[1.7] text-ink-soft">
                        你选了 <span className="font-mono text-wrong">{item.choice}</span>
                        （{hl(wrongOpt?.text ?? "—")}），正确答案是{" "}
                        <span className="font-mono text-correct">{q.answer}</span>
                        （{hl(correctOpt?.text ?? "—")}）。
                      </p>
                    </div>

                    {altText && (
                      <div className="mt-3">
                        <p className="text-[10px] tracking-[0.16em] text-ink-mute uppercase">解析</p>
                        <p className="mt-1 whitespace-pre-wrap text-[13px] leading-[1.85] text-ink-soft">
                          {hl(altText)}
                        </p>
                      </div>
                    )}

                    {optionAnalysis && (
                      <div className="mt-3">
                        <p className="mb-2 text-[10px] tracking-[0.16em] text-ink-mute uppercase">逐项分析</p>
                        <ul className="space-y-1.5">
                          {Object.entries(optionAnalysis).map(([key, text]) => {
                            const isKey = key === q.answer;
                            return (
                              <li key={key} className="flex gap-2.5">
                                <span
                                  className={`mt-[1px] grid h-5 w-5 shrink-0 place-items-center rounded-[4px] font-mono text-[10px] ${
                                    isKey ? "bg-correct text-white" : "border border-line text-ink-mute"
                                  }`}
                                >
                                  {key}
                                </span>
                                <span className={`text-[12.5px] leading-[1.7] ${isKey ? "text-ink" : "text-ink-soft"}`}>
                                  {hl(text)}
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}

                    {q.evidenceText && (
                      <p className="mt-3 border-l-2 border-line pl-3 text-[12px] leading-[1.7] text-ink-mute">
                        <span className="font-mono text-accent">依据</span> · {hl(q.evidenceText)}
                      </p>
                    )}

                    <p className="mt-3 text-[10.5px] text-ink-mute">
                      收录于 {fmtDate(item.createdAt)} · 第 {start + pageItems.indexOf(item) + 1} / {total} 条
                    </p>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      )}

      {/* ---------- 分页 ---------- */}
      {totalPages > 1 && (
        <nav
          aria-label="错题清单分页"
          className="mt-5 flex flex-wrap items-center justify-between gap-3"
        >
          <span className="font-mono text-[10.5px] text-ink-mute">
            第 {page} / {totalPages} 页 · 每页 {MISTAKE_PAGE_SIZE} 道
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {page > 1 ? (
              <Link
                href={buildHref({ page: page - 1 })}
                className="rounded-[8px] border border-line px-2.5 py-1 text-[11.5px] text-ink-soft transition-colors hover:border-accent/50 hover:text-accent"
              >
                ← 上一页
              </Link>
            ) : (
              <span className="cursor-not-allowed rounded-[8px] border border-line px-2.5 py-1 text-[11.5px] text-ink-mute opacity-50">
                ← 上一页
              </span>
            )}
            {from > 1 && <span className="px-1 text-[11px] text-ink-mute">…</span>}
            {pageNums.map((n) => (
              <Link
                key={n}
                href={buildHref({ page: n })}
                aria-current={n === page ? "page" : undefined}
                className={`min-w-[28px] rounded-[8px] px-2 py-1 text-center font-mono text-[11.5px] transition-colors ${
                  n === page
                    ? "bg-ink font-semibold text-paper"
                    : "border border-line text-ink-soft hover:border-accent/50 hover:text-accent"
                }`}
              >
                {n}
              </Link>
            ))}
            {to < totalPages && <span className="px-1 text-[11px] text-ink-mute">…</span>}
            {page < totalPages ? (
              <Link
                href={buildHref({ page: page + 1 })}
                className="rounded-[8px] border border-line px-2.5 py-1 text-[11.5px] text-ink-soft transition-colors hover:border-accent/50 hover:text-accent"
              >
                下一页 →
              </Link>
            ) : (
              <span className="cursor-not-allowed rounded-[8px] border border-line px-2.5 py-1 text-[11.5px] text-ink-mute opacity-50">
                下一页 →
              </span>
            )}
          </div>
        </nav>
      )}
    </div>
  );
}
