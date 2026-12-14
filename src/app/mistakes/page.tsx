import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getUserMistakes } from "@/lib/mistakes";
import { loadTypeCells } from "@/lib/insights";
import { SiteHeader } from "@/components/site-header";
import { MistakeAiPanel } from "@/components/mistake-ai-panel";
import { DonutGauge, RankedBars } from "@/components/charts/plot";
import type { MistakeItem, OptionAnalysis } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function MistakesPage() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) redirect("/login?next=/mistakes");

  const [{ summary, mistakes }, typeCells] = await Promise.all([
    getUserMistakes(userId),
    loadTypeCells(userId),
  ]);
  const hasMistakes = mistakes.length > 0;

  // 题型分类：按「错题数 ≥ 中位」且「正确率 < 70%」判定为需重点突破
  const focus = typeCells
    .filter((c) => c.answered >= 5 && c.accuracy < 70)
    .sort((a, b) => a.accuracy - b.accuracy)
    .slice(0, 3);

  const weakest = typeCells.length
    ? typeCells.reduce((worst, c) => (c.accuracy < worst.accuracy ? c : worst), typeCells[0])
    : null;
  const strongest = typeCells.length
    ? typeCells.reduce((best, c) => (c.accuracy > best.accuracy ? c : best), typeCells[0])
    : null;

  return (
    <div className="min-h-screen">
      <SiteHeader active="mistakes" />

      <main className="glass-scope mx-auto max-w-[1080px] px-5 pb-24">
        <section className="flex flex-wrap items-end justify-between gap-3 border-b border-line py-8">
          <div className="min-w-0">
            <h1 className="font-serif text-[26px] text-ink">错题本</h1>
            <p className="mt-2 max-w-[66ch] text-[13px] leading-relaxed text-ink-mute">
              这里汇总了你答错的所有题目，以及 AI 基于这些数据给出的薄弱点分析。
              数据只属于你本人，私密保存。
            </p>
          </div>
          <Link
            href="/insights"
            className="shrink-0 rounded-full border border-accent/30 bg-accent-soft/50 px-3.5 py-1.5 text-[12.5px] text-accent transition-colors hover:border-accent/60 hover:bg-accent-soft"
          >
            学习看板 →
          </Link>
        </section>

        {/* 概览数据卡：纯服务端渲染，零 JS，所有浏览器即时可见、延迟极低。
            玻璃形态：四格共用一块，格间用极淡的白色竖线分界，不用边框硬切 */}
        <section className="glass-card mt-7 grid grid-cols-2 divide-y divide-[rgba(60,48,40,0.09)] overflow-hidden sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <Stat label="已作答" value={summary.answeredCount} />
          <Stat label="正确" value={summary.correctCount} tone="correct" />
          <Stat label="错题" value={summary.wrongCount} tone="wrong" />
          <Stat label="正确率" value={`${summary.accuracy}%`} />
        </section>

        {/* 诊断带：把「错得最多」和「最该补」分开说清楚 */}
        {typeCells.length > 0 && (
          <section className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,300px)_minmax(0,1fr)]">
            <div className="glass-card px-5 py-5">
              <h2 className="font-serif text-[16px] text-ink">对错构成</h2>
              <p className="mt-1 text-[11px] text-ink-mute">全部作答累计</p>
              <div className="mt-4 flex justify-center">
                <DonutGauge
                  size={144}
                  thickness={13}
                  segments={[
                    { value: summary.correctCount, color: "var(--color-correct)" },
                    { value: summary.wrongCount, color: "var(--color-accent)" },
                  ]}
                  center={
                    <>
                      <span className="font-serif text-[24px] leading-none text-ink">
                        {summary.accuracy}%
                      </span>
                      <span className="mt-1 text-[10px] text-ink-mute">正确率</span>
                    </>
                  }
                />
              </div>
              <div className="mt-4 space-y-2 text-[11.5px]">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-ink-soft">
                    <span
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: 2,
                        background: "var(--color-correct)",
                      }}
                    />
                    答对
                  </span>
                  <span className="font-mono text-ink">{summary.correctCount}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-ink-soft">
                    <span
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: 2,
                        background: "var(--color-accent)",
                      }}
                    />
                    答错
                  </span>
                  <span className="font-mono text-ink">{summary.wrongCount}</span>
                </div>
              </div>
            </div>

            <div className="glass-card px-5 py-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-serif text-[16px] text-ink">题型正确率排序</h2>
                <span className="font-mono text-[10.5px] text-ink-mute">
                  绿 ≥80 · 黄 60–79 · 朱砂 &lt;60
                </span>
              </div>
              <p className="mt-1 text-[11px] text-ink-mute">
                分母是该题型的全部作答，附注里是「错了几道」——错题数和正确率一起看才准
              </p>
              <div className="mt-4">
                <RankedBars
                  rows={typeCells.slice(0, 8).map((c) => ({
                    key: c.type,
                    label: c.type,
                    value: c.accuracy,
                    hint: `作答 ${c.answered} · 错 ${c.wrong}`,
                    color:
                      c.accuracy >= 80
                        ? "var(--color-correct)"
                        : c.accuracy >= 60
                          ? "var(--color-amber-ink)"
                          : "var(--color-accent)",
                  }))}
                  max={100}
                  unit="%"
                />
              </div>
              {(weakest || strongest) && (
                <div className="mt-4 grid gap-2 border-t border-white/60 pt-3 text-[11.5px] sm:grid-cols-2">
                  {weakest && (
                    <p className="text-ink-soft">
                      <span className="text-wrong">最弱</span> · {weakest.type}{" "}
                      <span className="font-mono text-ink">{weakest.accuracy}%</span>
                      <span className="ml-1 text-ink-mute">（错 {weakest.wrong}/{weakest.answered}）</span>
                    </p>
                  )}
                  {strongest && (
                    <p className="text-ink-soft">
                      <span className="text-correct">最稳</span> · {strongest.type}{" "}
                      <span className="font-mono text-ink">{strongest.accuracy}%</span>
                      <span className="ml-1 text-ink-mute">（错 {strongest.wrong}/{strongest.answered}）</span>
                    </p>
                  )}
                </div>
              )}
              {focus.length > 0 && (
                <p className="mt-3 rounded-[8px] bg-wrong-soft/60 px-3 py-2 text-[11.5px] leading-relaxed text-ink-soft">
                  优先补：{focus.map((f) => `${f.type}（${f.accuracy}%）`).join("、")}
                  。这几类正确率低于 70%，且样本已够 5 题以上，说明不是偶然失手。
                </p>
              )}
            </div>
          </section>
        )}

        {/* 上：分布 + AI 分析（两栏，窄屏堆叠）
            min-w-0 必须加：grid 子项默认 min-width:auto，会按「最小内容宽度」撑开，
            而 AI 面板里的徽标+按钮、分布条里的 120px 固定条一叠加，320px 宽的小屏
            就被顶到 377px，整页出现横向滚动条。 */}
        <section className="grid gap-6 py-8 lg:grid-cols-[1fr_minmax(320px,400px)]">
          <div className="min-w-0 space-y-6">
            <Distribution
              title="错题题型分布"
              items={summary.byType.map((t) => ({ label: t.type, count: t.count }))}
            />
            <Distribution
              title="出错最多的卷子"
              items={summary.byPaper.map((p) => ({ label: p.title, count: p.wrongCount }))}
            />
            <Distribution
              title="最容易误选的选项"
              items={summary.byWrongChoice.map((c) => ({ label: `选项 ${c.choice}`, count: c.count }))}
            />
          </div>

          <div className="min-w-0 lg:sticky lg:top-20 lg:self-start">
            <MistakeAiPanel hasMistakes={hasMistakes} />
          </div>
        </section>

        {/* 下：错题清单 */}
        <section className="border-t border-line pt-8">
          <h2 className="font-serif text-[18px] text-ink">错题清单</h2>
          {!hasMistakes ? (
            <p className="glass-card mt-4 px-5 py-10 text-center text-[13px] text-ink-mute">
              目前还没有错题，保持住！答对每一题，这里就一直空着。
            </p>
          ) : (
            <ul className="mt-4 space-y-5">
              {mistakes.map((m, index) => (
                <MistakeCard key={m.id} item={m} index={index} total={mistakes.length} />
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number | string;
  tone?: "correct" | "wrong";
}) {
  const valueColor = tone === "correct" ? "text-correct" : tone === "wrong" ? "text-wrong" : "text-ink";
  return (
    <div className="px-5 py-6">
      <p className="text-[11px] tracking-[0.14em] text-ink-mute">{label}</p>
      <p className={`mt-1.5 font-serif text-[26px] leading-none ${valueColor}`}>{value}</p>
    </div>
  );
}

function Distribution({
  title,
  items,
}: {
  title: string;
  items: { label: string; count: number }[];
}) {
  const sum = items.reduce((s, i) => s + i.count, 0);
  /**
   * 条形长度按「占合计的比例」画（count / sum），与右侧那个百分比同一个量纲。
   *
   * 原来按 count / max 画，只要某项是最大值就顶满整行，视觉上等于宣称「占绝对多数」。
   * 最容易误选那张卡最典型：三个选项各错 1 次时 max = 1，
   * 三根条全画成 100%，读数却是 33% —— 图和数对不上，而且满格让人误以为集中。
   *
   * 注意这里不能再除以最大值做归一化：那只是在三种情况下把 count/max 换个写法，
   * 上面那个场景依然三根满格（一点没改）。要的是「33% 就画三分之一」，
   * 于是最长的那根也不会满格 —— 扁平就是扁平，这是真实信息，不该为了好看抹掉。
   * 只有单一项独占时 sum === count，才会自然画成 100%。
   */
  return (
    <div className="card-in glass-card px-5 py-4">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-[11px] tracking-[0.18em] text-ink-mute uppercase">{title}</h3>
        <span className="font-mono text-[10px] text-ink-mute">合计 {sum}</span>
      </div>
      {items.length === 0 ? (
        <p className="mt-3 text-[12.5px] text-ink-mute">暂无数据</p>
      ) : (
        <ul className="mt-3 space-y-2.5">
          {items.map((item) => {
            const share = sum ? Math.round((item.count / sum) * 100) : 0;
            return (
              <li key={item.label} className="flex items-center gap-3">
                <span className="w-[104px] shrink-0 truncate text-[12.5px] text-ink-soft">
                  {item.label}
                </span>
                {/* 条形几何用内联样式：老内核不认 Tailwind v4 的 @layer，
                    h-2/absolute 这类工具类会整块失效，条形会塌成 0 高度不可见。
                    宽度用 flex 自适应而不是固定 120px —— 1440 宽的卡里固定宽度
                    只占左半边，右边留一大片空。

                    宽度 = count / sum，和右边那个 % 完全同一个数：
                    条长与读数永远一致，读图不用再做换算。
                    下限 2% 是给小比例留一点可见宽度，否则 1/20 这种会缩成一条看不见的缝。 */}
                <span
                  style={{
                    position: "relative",
                    display: "block",
                    height: 8,
                    flex: "1 1 auto",
                    minWidth: 60,
                    overflow: "hidden",
                    borderRadius: 9999,
                    background: "rgba(60, 48, 40, 0.10)",
                  }}
                >
                  <span
                    style={{
                      position: "absolute",
                      top: 0,
                      bottom: 0,
                      left: 0,
                      display: "block",
                      borderRadius: 9999,
                      background: "#a6392b",
                      width: sum ? `${Math.max((item.count / sum) * 100, item.count > 0 ? 2 : 0)}%` : "0%",
                    }}
                  />
                </span>
                <span className="w-14 shrink-0 text-right font-mono text-[11px] text-ink-mute">
                  {item.count}
                  <span className="ml-1 text-[10px]">{share}%</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function MistakeCard({ item, index, total }: { item: MistakeItem; index: number; total: number }) {
  const q = item.question;
  const correctOpt = q.options.find((o) => o.key === q.answer);
  const wrongOpt = q.options.find((o) => o.key === item.choice);
  const optionAnalysis = q.optionAnalysis as OptionAnalysis | null;

  return (
    <li className="card-in glass-card px-5 py-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-white/60 pb-3">
        <span className="font-mono text-[11px] text-wrong">第 {q.number} 题</span>
        {q.type && (
          <span className="rounded-full border border-line px-2 py-0.5 text-[11px] text-ink-mute">{q.type}</span>
        )}
        <span className="min-w-0 flex-1 truncate text-[12px] text-ink-mute">
          {q.paperTitle}
          {q.passageTitle ? ` · ${q.passageTitle}` : ""}
        </span>
        <span className="text-[11px] text-ink-mute">{new Date(item.createdAt).toLocaleDateString("zh-CN")}</span>
      </div>

      <p className="mt-3 text-[14px] leading-[1.8] text-ink">{q.stem}</p>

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
                    : "border-white/70 bg-white/45",
                dimmed ? "opacity-55" : "",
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
              <span className="text-[13.5px] leading-[1.7] text-ink-soft">{option.text}</span>
            </li>
          );
        })}
      </ul>

      <div className="glass-inset mt-3 px-4 py-3">
        <p className="text-[11px] tracking-[0.16em] text-ink-mute uppercase">你的作答</p>
        <p className="mt-1 text-[13px] leading-[1.7] text-ink-soft">
          你选了 <span className="font-mono text-wrong">{item.choice}</span>
          （{wrongOpt?.text ?? "—"}），正确答案是{" "}
          <span className="font-mono text-correct">{q.answer}</span>
          （{correctOpt?.text ?? "—"}）。
        </p>
      </div>

      {q.analysis && (
        <div className="mt-3">
          <p className="text-[11px] tracking-[0.16em] text-ink-mute uppercase">解析</p>
          <p className="mt-1 whitespace-pre-wrap text-[13.5px] leading-[1.85] text-ink-soft">{q.analysis}</p>
        </div>
      )}

      {optionAnalysis && (
        <div className="mt-3">
          <p className="mb-2 text-[11px] tracking-[0.16em] text-ink-mute uppercase">逐项分析</p>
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
                  <span className={`text-[13px] leading-[1.7] ${isKey ? "text-ink" : "text-ink-soft"}`}>{text}</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {q.evidenceText && (
        <p className="mt-3 border-l-2 border-white/80 pl-3 text-[12.5px] leading-[1.7] text-ink-mute">
          <span className="font-mono text-accent">依据</span> · {q.evidenceText}
        </p>
      )}

      <p className="mt-3 text-[11px] text-ink-mute">
        第 {index + 1} / {total} 条错题
      </p>
    </li>
  );
}