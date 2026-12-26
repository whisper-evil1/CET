import { Link } from "next-view-transitions";
import { redirect } from "next/navigation";
import {
  Activity,
  BarChart3,
  BookMarked,
  CalendarDays,
  Flame,
  Gauge,
  Layers,
  Target,
  TrendingUp,
} from "lucide-react";
import { auth } from "@/lib/auth";
import { loadVocabAnalytics } from "@/lib/vocab-analytics";
import { ANALYTICS_FONTS } from "@/components/admin-analytics-dark";
import { STUDENT_DATA_CSS } from "@/components/charts/student-data-css";
import { SiteHeader } from "@/components/site-header";
import {
  CoverageBars,
  ForecastBars,
  MasteryDonut,
  RetentionBars,
  ReviewTrend,
} from "@/components/vocab/analytics-charts";
import { SdHead, SdPanel, SdStat, type SdTone } from "@/components/charts/sd-ui";
import { StudyAgentPanel } from "@/components/charts/study-agent-panel";

export const dynamic = "force-dynamic";

const ICON_STROKE = 1.8;

/**
 * 单词学习分析面板（/vocab/stats）—— 学生端「单词数据仪表」。
 *
 * 位置：挂在生词本下面，入口在生词本顶部、背单词结算面板、首页今日任务。
 * 之所以不塞进首页：首页是「今天该干什么」，这里是「我到底学成什么样」，
 * 两件事混在一屏会把今日任务的行动按钮挤下去。
 *
 * 视觉（2026-12 第二轮重塑）：与 /insights、其余学生页同一块暖纸底 + SiteHeader
 * + 1080 容器；信号青 / 靛蓝 / 琥珀的「纸上仪表」面板；掌握度环、复习柱、
 * 到期柱都有入场动效与悬停 / 拖动 / 键盘交互；底部是「单词复习 Agent」控制台。
 *
 * DOM 约定（e2e-arcade-create.mjs 会查 main 内第一个 svg 的 dasharray 扇段）：
 *   本页 main 内「掌握度分布」面板排在四张状态卡之前，且其标题不带图标、
 *   顶部两个跳转链接也不用图标 —— 保证 main 里第一个 <svg> 就是掌握度环。
 *   调整版式时请保留这个顺序，或同步改 e2e 判据。
 */
export default async function VocabStatsPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login?next=/vocab/stats");

  const a = await loadVocabAnalytics(session.user.id);
  const empty = a.totals.total === 0;
  const t = a.totals;

  const masteredRatio = t.total ? Math.round((t.mastered / t.total) * 100) : 0;
  const reviewedRatio =
    t.dueToday > 0 ? Math.min(Math.round((t.reviewedToday / t.dueToday) * 100), 100) : null;
  const accTone: SdTone =
    t.accuracy7d == null ? "blue" : t.accuracy7d >= 70 ? "green" : t.accuracy7d >= 50 ? "amber" : "red";

  return (
    <div className="sd-root">
      <style dangerouslySetInnerHTML={{ __html: ANALYTICS_FONTS + STUDENT_DATA_CSS }} />
      <SiteHeader active="vocab" />

      <main className="sd-shell">
        {/* ---------- 标题带（与页面一体，不做白底卡片；此处不放 svg 图标，见文件头注释） ---------- */}
        <section className="sd-hero">
          <div className="sd-hgroup">
            <div className="sd-eyebrow">VOCAB ANALYTICS // 词汇库</div>
            <h1 className="sd-h1">单词学习数据</h1>
            <p className="sd-lede">
              每一格都来自你的真实复习记录：掌握度看词的状态，趋势看每天的复习量，
              记忆保持看「间隔拉长之后还记得多少」。
            </p>
          </div>
          <div className="sd-actions">
            <Link href="/vocab" className="sd-link">
              <span aria-hidden="true">←</span>
              回生词本
            </Link>
            <Link
              href="/insights"
              className="sd-link"
              style={{ color: "var(--sd-teal)", borderColor: "rgba(14,138,128,.38)" }}
            >
              学习看板
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        </section>

        {empty ? (
          <SdPanel className="sd-empty" delay={0}>
            <span className="sd-empty-ic" aria-hidden="true">
              <BookMarked size={22} strokeWidth={1.7} />
            </span>
            <h2>词库还是空的</h2>
            <p>
              先去词书导一批词，或者去刷一套真题、把不认识的词点进来。
              只要有过一次复习，这里的图就会开始长数据。
            </p>
            <div className="sd-empty-actions">
              <Link href="/vocab" className="sd-btn">
                去导入词书
              </Link>
              <Link href="/arcade/vocab" className="sd-btn sd-btn--ghost">
                先玩一关词
              </Link>
            </div>
          </SdPanel>
        ) : (
          <>
            {/* ---------- 指挥带：掌握度环 + 4 张状态卡 + 易忘词（环在 DOM 最前，见文件头注释） ---------- */}
            <section className="sd-cmd sd-cmd--rev" aria-label="核心指标">
              <SdPanel glow delay={40} className="sd-flex sd-cmd-gauge">
                <SdHead
                  code="DIST"
                  title="掌握度分布"
                  tail={`已掌握 ${masteredRatio}%`}
                  sub="按词的状态统计，与生词本筛选一致；悬停、点按分段或图例看读数，点一下固定"
                />
                <div className="mt-3 flex flex-1 items-center">
                  <MasteryDonut mastered={t.mastered} learning={t.learning} fresh={t.fresh} />
                </div>
              </SdPanel>

              <div className="sd-stats">
                <SdStat
                  icon={BookMarked}
                  label="词库总量"
                  value={t.total}
                  unit="词"
                  hint={`今日待复习 ${t.dueToday}`}
                  ratio={null}
                  tone="cyan"
                  delay={0}
                />
                <SdStat
                  icon={Gauge}
                  label="已掌握"
                  value={t.mastered}
                  unit="词"
                  hint={`复习中 ${t.learning - t.fresh} · 未开始 ${t.fresh}`}
                  ratio={t.total ? masteredRatio : null}
                  tone="green"
                  delay={50}
                />
                <SdStat
                  icon={Activity}
                  label="今日已复习"
                  value={t.reviewedToday}
                  unit="次"
                  hint={`连续 ${t.streakDays} 天`}
                  ratio={reviewedRatio}
                  tone="amber"
                  delay={100}
                />
                <SdStat
                  icon={TrendingUp}
                  label="近 7 日正确率"
                  value={t.accuracy7d == null ? "—" : t.accuracy7d}
                  unit={t.accuracy7d == null ? "" : "%"}
                  hint={t.logsTotal ? `样本 ${t.logsTotal} 次` : "暂无记录"}
                  ratio={t.accuracy7d ?? null}
                  tone={accTone}
                  delay={150}
                />
              </div>

              <SdPanel delay={80} className="sd-flex">
                <SdHead
                  code="HARD"
                  icon={Flame}
                  title="最容易忘的词"
                  tail={`${a.hardest.length} 词`}
                  sub="按累计遗忘次数排序，优先回炉"
                />
                {a.hardest.length === 0 ? (
                  <p className="mt-4 text-[12.5px] text-ink-mute">还没有反复忘的词，保持住。</p>
                ) : (
                  <ul className="mt-2 space-y-1">
                    {a.hardest.map((w) => (
                      <li
                        key={w.id}
                        className="-mx-1.5 flex items-center justify-between gap-3 rounded-[8px] px-1.5 py-1.5 transition-colors hover:bg-paper-deep/65"
                      >
                        <span className="min-w-0 truncate font-mono text-[13px] text-ink">{w.word}</span>
                        <span className="shrink-0 text-[11px] text-ink-mute">
                          忘 {w.lapses} 次 · 复习 {w.reviewCount} 次
                          {w.status === "mastered" ? " · 已掌握" : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {a.bySource.length > 0 && (
                  <div className="mt-auto border-t border-line-soft pt-3">
                    <p className="text-[10.5px] text-ink-mute">词从哪来</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {a.bySource.map((s) => (
                        <span
                          key={s.source}
                          className="rounded-full border border-[rgba(15,143,99,.3)] bg-tint-jade px-2.5 py-1 text-[11px] text-jade-ink"
                        >
                          {s.label} {s.count}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </SdPanel>
            </section>

            {/* ---------- 复习量 + 记忆保持 ---------- */}
            <section className="sd-row sd-row--wide">
              <SdPanel delay={100} className="sd-flex">
                <SdHead
                  code="04"
                  icon={BarChart3}
                  title="近 14 天复习量"
                  tail="正确 / 错误堆叠"
                  sub="每根柱子是一天的复习次数，悬停、按住拖动或点柱子看当天明细"
                />
                <div className="mt-4 flex flex-1 items-end">
                  <ReviewTrend trend={a.trend} />
                </div>
              </SdPanel>

              <SdPanel delay={120} className="sd-flex">
                <SdHead
                  code="05"
                  icon={TrendingUp}
                  title="记忆保持曲线"
                  sub="间隔越长还记得住，说明这个词真的进长期记忆了"
                />
                <div className="mt-4 flex flex-1 items-center">
                  <RetentionBars retention={a.retention} />
                </div>
              </SdPanel>
            </section>

            {/* ---------- 到期预测 + 覆盖 ---------- */}
            <section className="sd-row sd-row--half">
              <SdPanel delay={140} className="sd-flex">
                <SdHead
                  code="06"
                  icon={CalendarDays}
                  title="未来 7 天到期预测"
                  sub="按记忆曲线的到期时间排，规划每天复习量用"
                />
                <div className="mt-4 flex flex-1 items-end">
                  <ForecastBars forecast={a.forecast} />
                </div>
              </SdPanel>

              <SdPanel delay={160} className="sd-flex">
                <SdHead
                  code="07"
                  icon={Target}
                  title="词频与考纲覆盖"
                  sub="分母是该档位的词数，分子是其中复习过的"
                />
                <div className="mt-4 flex flex-1 flex-col justify-center">
                  <CoverageBars coverage={a.coverage} />
                </div>
              </SdPanel>
            </section>
          </>
        )}

        {/* ---------- Agent 工作流：单词复习诊断（空词库也能跑，给导入指引） ---------- */}
        <section className="sd-mt">
          <StudyAgentPanel scope="vocab" />
        </section>

        <p className="sd-foot">
          数据口径：掌握度与到期预测取自当前词库快照；趋势、记忆保持、连续天数取自复习流水，
          流水自 v2.4 起记录，因此更早的复习不会出现在曲线上。
        </p>
      </main>
    </div>
  );
}
