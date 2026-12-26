import { Link } from "next-view-transitions";
import { redirect } from "next/navigation";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  FileText,
  Flame,
  Gauge,
  ListChecks,
  TrendingUp,
} from "lucide-react";
import { auth } from "@/lib/auth";
import { getDailyDrill, getUserMistakes } from "@/lib/mistakes";
import { loadTypeCells } from "@/lib/insights";
import { mistakeRhythm, parseMistakeFilters } from "@/lib/mistake-filter";
import { SiteHeader } from "@/components/site-header";
import { ANALYTICS_FONTS } from "@/components/admin-analytics-theme";
import { STUDENT_DATA_CSS } from "@/components/charts/student-data-css";
import { SdHead, SdPanel, SdStat } from "@/components/charts/sd-ui";
import { StudyAgentPanel } from "@/components/charts/lazy-charts";
import { MistakeCollection } from "@/components/mistake-collection";
import {
  AccuracySplitRing,
  MistakeRhythm,
  PaperBoard,
  TypeAccuracyBoard,
  WrongChoiceRing,
} from "@/components/charts/lazy-charts";

export const dynamic = "force-dynamic";

/**
 * 错题本（/mistakes）—— 学生端「错题数据舱 + 收纳清单」。
 *
 * 2026-12 改版（用户反馈：错题清单太长，要能准确检索的收纳；要配 Agent 数据分析模块；
 * 页面数据图不够科技化、互动性不够）：
 *   1. 顶部「错题数据舱」：沿用 /insights、/vocab/stats 的纸上仪表令牌与动效 ——
 *      4 张数字滚动 KPI + 5 张可交互图表（对错构成环 / 题型正确率 / 易误选选项环 /
 *      出错最多卷子 / 近 14 天错题节奏），图表可悬停、点按、键盘操作，
 *      并可直接点击下钻到下面清单的对应筛选（?type= / ?paper= / ?choice=）；
 *   2. 错题诊断 Agent：五步工作流（读错题 → 汇总分布 → 定位失分 → 排 7 天攻坚计划 →
 *      生成错因诊断），与数据舱同处一块 .sd-root.sd-embed；
 *   3. 错题清单改为服务端检索收纳：每页 6 条、默认折叠、关键词（多词 AND）覆盖题干 /
 *      选项 / 解析 / 逐项分析 / 依据 / 卷名 / 题型 / 题号，支持按题型 / 卷子 / 误选选项
 *      精确筛选与分页，命中词 <mark> 高亮；逻辑见 lib/mistake-filter.ts 与
 *      components/mistake-collection.tsx。
 */
export default async function MistakesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) redirect("/login?next=/mistakes");

  const [{ summary, mistakes }, typeCells, sp, dailyDrill] = await Promise.all([
    getUserMistakes(userId),
    loadTypeCells(userId),
    searchParams,
    getDailyDrill(userId, 5),
  ]);

  const filter = parseMistakeFilters(sp);
  const rhythm = mistakeRhythm(mistakes, 14);
  const rhythmTotal = rhythm.reduce((s, p) => s + p.count, 0);

  // 与 Agent 的 rules.mistake 同一口径：作答 ≥5 且正确率 <70 才算稳定薄弱题型
  const focus = typeCells
    .filter((c) => c.answered >= 5 && c.accuracy < 70)
    .sort((a, b) => a.accuracy - b.accuracy)
    .slice(0, 3);

  const accTone =
    summary.accuracy >= 80 ? "green" : summary.accuracy >= 60 ? "amber" : summary.accuracy >= 50 ? "blue" : "red";
  const wrongTone = summary.wrongCount > 0 ? "amber" : "green";
  const wrongRatio = summary.answeredCount
    ? Math.round((summary.wrongCount / summary.answeredCount) * 100)
    : null;
  const correctRatio = summary.answeredCount
    ? Math.round((summary.correctCount / summary.answeredCount) * 100)
    : null;

  return (
    <div className="min-h-screen">
      <style dangerouslySetInnerHTML={{ __html: ANALYTICS_FONTS + STUDENT_DATA_CSS }} />
      <SiteHeader active="mistakes" />

      <main className="glass-scope mx-auto max-w-[1080px] px-5 pb-24">
        <section className="flex flex-wrap items-end justify-between gap-3 border-b border-line py-8">
          <div className="min-w-0">
            <h1 className="font-serif text-[26px] text-ink">错题本</h1>
            <p className="mt-2 max-w-[70ch] text-[13px] leading-relaxed text-ink-mute">
              所有错题集中在这里：上方是互动错题数据舱与「错题诊断 Agent」（五步工作流给出错因诊断与 7 天改进计划），
              下方清单支持关键词检索、按题型 / 卷子 / 误选选项下钻，并默认折叠收纳。数据只属于你本人，私密保存。
            </p>
          </div>
          <Link
            href="/insights"
            className="shrink-0 rounded-full bg-accent px-3.5 py-1.5 text-[12.5px] font-medium text-white transition-opacity hover:opacity-90"
          >
            学习看板 →
          </Link>
        </section>

        {/* 今日必做：未消化曾错题的再练入口，直接拉错题消化率 */}
        {dailyDrill.length > 0 && (
          <section className="mt-6 rounded-[16px] border border-accent/35 bg-accent/[0.06] px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-semibold text-ink">
                  今日必做错题 · {dailyDrill.length} 题
                </h2>
                <p className="mt-1 text-[12px] text-ink-mute">
                  优先派「练得少 / 最近错」的题。答对后计入错题消化率，当天可反复练到对为止。
                </p>
              </div>
              <span className="rounded-full bg-accent/15 px-2.5 py-1 text-[11px] font-medium text-accent">
                消化率口径：首答错 → 后续改对
              </span>
            </div>
            <ol className="mt-3 space-y-2">
              {dailyDrill.map((d, i) => (
                <li key={d.questionId}>
                  <Link
                    href={d.href}
                    className="flex items-start gap-3 rounded-[12px] border border-line bg-card px-3.5 py-2.5 transition hover:border-accent/50"
                  >
                    <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-accent/15 text-[11px] font-semibold text-accent">
                      {i + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] text-ink">
                        第 {d.number} 题 · {d.type ?? "未分类"} · 已练 {d.attempts} 次
                      </span>
                      <span className="mt-0.5 block truncate text-[11.5px] text-ink-mute">
                        {d.paperTitle}｜{d.stem}
                      </span>
                    </span>
                    <span className="shrink-0 self-center text-[12px] text-accent">去练 →</span>
                  </Link>
                </li>
              ))}
            </ol>
          </section>
        )}

        {/* ============ 错题数据舱：互动仪表 + 错题诊断 Agent ============ */}
        <section className="pt-7">
          <div className="sd-root sd-embed">
            <div className="sd-eyebrow" style={{ marginBottom: 10 }}>
              MISTAKE ANALYTICS // 错题数据舱
            </div>

            <div className="sd-stats sd-stats--4">
              <SdStat
                icon={ListChecks}
                label="已作答"
                value={summary.answeredCount}
                unit="题"
                hint={`覆盖 ${typeCells.length} 类题型`}
                ratio={null}
                tone={summary.answeredCount > 0 ? "cyan" : "blue"}
                delay={0}
              />
              <SdStat
                icon={CheckCircle2}
                label="答对"
                value={summary.correctCount}
                unit="题"
                hint={`占 ${summary.answeredCount ? summary.accuracy : 0}%`}
                ratio={correctRatio}
                tone="green"
                delay={50}
              />
              <SdStat
                icon={AlertTriangle}
                label="错题"
                value={summary.wrongCount}
                unit="题"
                hint={summary.wrongCount > 0 ? `分布在 ${summary.byPaper.length} 套卷` : "保持住"}
                ratio={wrongRatio}
                tone={wrongTone}
                delay={100}
              />
              <SdStat
                icon={Gauge}
                label="正确率"
                value={summary.accuracy}
                unit="%"
                hint={
                  summary.answeredCount >= 10
                    ? "样本充足"
                    : `样本 ${summary.answeredCount} 题，偏少`
                }
                ratio={summary.answeredCount ? summary.accuracy : null}
                tone={accTone}
                delay={150}
              />
            </div>

            {typeCells.length > 0 ? (
              <>
                <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
                  <SdPanel glow delay={60} className="sd-flex">
                    <SdHead
                      code="OK/RATE"
                      icon={Gauge}
                      title="对错构成"
                      tail="全部作答累计"
                      sub="悬停、点按分段或按 ← → 看两部分的分量与占比"
                    />
                    <div className="mt-3 flex flex-1 items-center">
                      <AccuracySplitRing
                        correct={summary.correctCount}
                        wrong={summary.wrongCount}
                        accuracy={summary.accuracy}
                      />
                    </div>
                  </SdPanel>

                  <SdPanel delay={80} className="sd-flex">
                    <SdHead
                      code="TYPE"
                      icon={BarChart3}
                      title="题型正确率"
                      tail={
                        focus.length > 0
                          ? `优先补 ${focus.map((f) => f.type).slice(0, 2).join("、")}`
                          : `${typeCells.length} 类题型`
                      }
                      sub="分母是该题型的全部作答（绿 ≥80 · 琥珀 60–79 · 朱砂 <60）；悬停看明细，点一下只看这类错题"
                    />
                    <div className="mt-3 flex flex-1 flex-col justify-center">
                      <TypeAccuracyBoard
                        cells={typeCells}
                        wrongTotal={summary.wrongCount}
                        hrefBase="/mistakes"
                      />
                    </div>
                  </SdPanel>
                </div>

                <div className="mt-4 grid gap-4 lg:grid-cols-3">
                  <SdPanel delay={100} className="sd-flex">
                    <SdHead
                      code="TRAP"
                      icon={Flame}
                      title="最容易误选的选项"
                      tail={`${summary.byWrongChoice.length} 种`}
                      sub="悬停看占比；点选项只看这类误选"
                    />
                    <div className="mt-3 flex flex-1 items-center">
                      <WrongChoiceRing
                        rows={summary.byWrongChoice}
                        totalWrong={summary.wrongCount}
                        hrefBase="/mistakes"
                      />
                    </div>
                  </SdPanel>

                  <SdPanel delay={120} className="sd-flex">
                    <SdHead
                      code="PAPER"
                      icon={FileText}
                      title="出错最多的卷子"
                      tail={`${summary.byPaper.length} 套`}
                      sub="点一套卷子只看它的错题"
                    />
                    <div className="mt-3 flex flex-1 flex-col justify-center">
                      <PaperBoard
                        rows={summary.byPaper}
                        totalWrong={summary.wrongCount}
                        hrefBase="/mistakes"
                      />
                    </div>
                  </SdPanel>

                  <SdPanel delay={140} className="sd-flex">
                    <SdHead
                      code="RHYTHM"
                      icon={TrendingUp}
                      title="近 14 天错题节奏"
                      tail={`${rhythmTotal} 道`}
                      sub="柱体错峰生长；悬停、按住拖动或按 ← → 看每天新增"
                    />
                    <div className="mt-3 flex flex-1 flex-col justify-center">
                      <MistakeRhythm points={rhythm} />
                    </div>
                  </SdPanel>
                </div>
              </>
            ) : (
              <SdPanel className="mt-4" glow delay={60}>
                <SdHead
                  code="EMPTY"
                  icon={BarChart3}
                  title="还没有作答记录"
                  sub="先完成一套真题；错题仪表、题型正确率与诊断会在这里长出来。"
                />
              </SdPanel>
            )}

            {/* 错题诊断 Agent：五步工作流（读错题 → 汇总分布 → 定位失分 → 排攻坚计划 → 生成诊断） */}
            <section className="mt-6">
              <StudyAgentPanel scope="mistakes" days={7} />
            </section>
          </div>
        </section>

        {/* ============ 错题收纳：精准检索 + 折叠卡片 + 分页 ============ */}
        <section id="mistakes-list" className="mt-10 scroll-mt-24 border-t border-line pt-8">
          <MistakeCollection mistakes={mistakes} summary={summary} filter={filter} />
        </section>
      </main>
    </div>
  );
}
