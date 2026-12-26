import { Link } from "next-view-transitions";
import { redirect } from "next/navigation";
import {
  Activity,
  ArrowRight,
  BookOpen,
  ChartColumn,
  Gauge,
  Layers,
  ListChecks,
  Radar,
  Target,
  TrendingUp,
} from "lucide-react";
import { auth } from "@/lib/auth";
import { loadProfileInsights } from "@/lib/insights";
import { loadVocabAnalytics } from "@/lib/vocab-analytics";
import { buildStudyPlan, DEFAULT_PLAN_DAYS } from "@/lib/study-plan";
import { ANALYTICS_FONTS } from "@/components/admin-analytics-theme";
import { STUDENT_DATA_CSS } from "@/components/charts/student-data-css";
import { SiteHeader } from "@/components/site-header";
import {
  AbilityRadar,
  BandMeter,
  StudyAgentPanel,
  ToolAgentPanel,
  TrendSwitch,
} from "@/components/charts/lazy-charts";
import { SdHead, SdPanel, SdStat } from "@/components/charts/sd-ui";
import { CoreRing } from "@/components/charts/sd-gauge";

export const dynamic = "force-dynamic";

const ICON_STROKE = 1.8;

/**
 * 学习数据看板（/insights）—— 学生端「数据仪表」。
 *
 * 定位：把「我到底学成什么样、接下来该干什么」放在一屏里回答。
 * 和另外两页的分工：
 *   - /vocab/stats 只讲单词，面向「这词我记不记得住」；
 *   - /mistakes 只讲错题，面向「我错在哪」；
 *   - 这一页把两边合起来，再加上答题正确率与计划，面向「接下来一个月怎么走」。
 *
 * 视觉（2026-12 第二轮重塑）：
 *   - 与学生端其余页面共用同一块暖纸底（--color-paper）+ SiteHeader + 1080 容器，
 *     跨页不再出现「从纸页跳进黑洞」的底色跳变；数据页的科技感交给图形本身：
 *     信号青 / 靛蓝 / 琥珀 + Rajdhani 数字 + 等宽标注，面板是「纸上仪表」；
 *   - 中央环形主仪表（CoreRing：总正确率外环 + 词库掌握内环），弧线入场自绘；
 *   - 四张带图标与刻度条的状态卡（数字 0→目标滚动）+ 学习状态快照；
 *   - 雷达 / 面积图 / 复习柱都有悬停、点按钉住、拖动 / 键盘交互与入场动效；
 *   - 底部「学习诊断 Agent」双栏控制台：左工作流时间线（纸上）、右深墨终端输出。
 */
export default async function InsightsPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login?next=/insights");

  const sp = await searchParams;
  const rawDays = Number(sp.days);
  const days =
    Number.isFinite(rawDays) && rawDays >= 1 && rawDays <= 365
      ? Math.floor(rawDays)
      : DEFAULT_PLAN_DAYS;

  const [profile, vocab] = await Promise.all([
    loadProfileInsights(session.user.id),
    loadVocabAnalytics(session.user.id),
  ]);
  const plan = buildStudyPlan(profile, vocab, days);

  const v = vocab.totals;
  const masteredRatio = v.total ? Math.round((v.mastered / v.total) * 100) : 0;

  // 雷达轴：只取作答量前 6 的题型，太多会挤成一团；hint 给悬停明细条用
  const radarAxes = profile.byType.slice(0, 6).map((t) => ({
    label: t.type,
    value: t.accuracy,
    hint: `答对 ${t.correct} / 作答 ${t.answered} 题`,
  }));

  // 节奏热力格的深浅基准：当期单日最高作答量。全 0 时保持为 0，格子统一走底槽色。
  const maxDay = Math.max(...profile.trend30.map((p) => p.total), 0);

  // 错选分布：只取真正绊倒过你的选项，没有答错记录时整块不出现
  const trapAll = profile.choiceTraps.filter((t) => t.wrong > 0);
  // 只露前 5 个。长选项题（信息匹配有 A–J）会把尾巴铺成一串「错 1 / 选 1」，
  // 那不是陷阱，只是选错了而已 —— 摊平展示反而把 B、A 这类真干扰项淹掉。
  const traps = trapAll.slice(0, 5);
  // 条宽必须与读数同量纲：读数给的是「错几次」，条宽就得分摊到全部错选上。
  // 若按最大值归一，B（错 7 / 选 12）会和「错 1 / 选 1」的小样本项等长 ——
  // 两者干扰力差 7 倍，图上却看不出，等于把分布画平了。
  const totalWrongChoice = trapAll.reduce((s, t) => s + t.wrong, 0);

  return (
    <div className="sd-root">
      <style dangerouslySetInnerHTML={{ __html: ANALYTICS_FONTS + STUDENT_DATA_CSS }} />
      <SiteHeader active="study" />

      <main className="sd-shell">
        {/* ---------- 标题带（与画布一体，不做白底卡片） ---------- */}
        <section className="sd-hero">
          <div className="sd-hgroup">
            <div className="sd-eyebrow">LEARNING INSIGHTS // 学习数据</div>
            <h1 className="sd-h1">学习数据看板</h1>
            <p className="sd-lede">
              每一格都来自你的真实记录：答题正确率、题型分布、词库进度与到期情况。
              下面会把它们画成形状，再据此给出这段时间该练什么、每天练多少。
            </p>
          </div>
          <div className="sd-actions">
            <span className="font-mono text-[9.5px] tracking-[0.14em] text-ink-mute">CYCLE</span>
            <div role="tablist" aria-label="计划周期" className="sd-seg">
              {[14, 30, 60, 90].map((d) => (
                <Link
                  key={d}
                  href={`/insights?days=${d}`}
                  role="tab"
                  aria-selected={d === days}
                  aria-current={d === days ? "page" : undefined}
                  className={d === days ? "on" : ""}
                >
                  {d} 天
                </Link>
              ))}
            </div>
            <Link href="/mistakes" className="sd-link">
              <ListChecks size={13} strokeWidth={ICON_STROKE} aria-hidden="true" />
              错题本
              <ArrowRight size={12} strokeWidth={ICON_STROKE} aria-hidden="true" />
            </Link>
            <Link href="/vocab/stats" className="sd-link">
              <ChartColumn size={13} strokeWidth={ICON_STROKE} aria-hidden="true" />
              单词数据
              <ArrowRight size={12} strokeWidth={ICON_STROKE} aria-hidden="true" />
            </Link>
          </div>
        </section>

        {/* ---------- 指挥带：4 张状态卡 + 环形主仪表 + 学习状态 ---------- */}
        <section className="sd-cmd" aria-label="核心指标">
          <div className="sd-stats">
            <SdStat
              icon={Target}
              label="累计作答"
              value={profile.answered}
              unit="题"
              hint={`答对 ${profile.correct} 题`}
              ratio={null}
              tone="cyan"
              delay={0}
            />
            <SdStat
              icon={TrendingUp}
              label="总正确率"
              value={profile.accuracy}
              unit="%"
              hint={profile.answered >= 10 ? "已具参考价值" : `样本 ${profile.answered} 题，偏少`}
              ratio={profile.answered ? profile.accuracy : null}
              tone={profile.accuracy >= 70 ? "green" : "blue"}
              delay={50}
            />
            <SdStat
              icon={BookOpen}
              label="生词掌握"
              value={masteredRatio}
              unit="%"
              hint={`${v.mastered} / ${v.total} 词`}
              ratio={v.total ? masteredRatio : null}
              tone="green"
              delay={100}
            />
            <SdStat
              icon={Activity}
              label="今日待复习"
              value={v.dueToday}
              unit="词"
              hint={v.dueToday > 0 ? "按记忆曲线已到期" : "今天没有到期的词"}
              ratio={v.total ? Math.round((v.dueToday / v.total) * 100) : null}
              tone="amber"
              delay={150}
            />
          </div>

          <SdPanel glow delay={40} className="sd-flex sd-cmd-gauge">
            <SdHead code="CORE" icon={Target} title="综合正确率环" tail="实时快照" />
            <div className="flex flex-1 items-center justify-center">
              <CoreRing
                accuracy={profile.accuracy}
                answered={profile.answered}
                correct={profile.correct}
                masteryPct={masteredRatio}
                mastered={v.mastered}
                total={v.total}
                dueToday={v.dueToday}
              />
            </div>
          </SdPanel>

          <SdPanel delay={80} className="sd-flex">
            <SdHead
              code="STATE"
              icon={Gauge}
              title="学习状态"
              tail={`连续 ${profile.streakDays} 天`}
            />
            <div className="mt-4">
              <div className="flex items-baseline justify-between">
                <span className="text-[10.5px] text-ink-mute">当前正确率位置</span>
                <span className="font-mono text-[11px] text-accent">{profile.accuracy}%</span>
              </div>
              <div className="mt-2">
                <BandMeter value={profile.accuracy} />
              </div>
            </div>
            <div className="sd-brief-rows">
              <div className="sd-kv">
                <span>近 30 天活跃</span>
                <b>
                  {profile.activeDays30}
                  <small>/ 30 天</small>
                </b>
              </div>
              <div className="sd-kv">
                <span>连续学习</span>
                <b>
                  {profile.streakDays}
                  <small>天</small>
                </b>
              </div>
              <div className="sd-kv">
                <span>最近一次作答</span>
                <b style={{ fontFamily: "var(--sd-mono)", fontSize: 12.5, fontWeight: 500 }}>
                  {profile.lastAt ?? "—"}
                </b>
              </div>
              <div className="sd-kv">
                <span>已收藏题目</span>
                <b>
                  {profile.favCount}
                  <small>题</small>
                </b>
              </div>
            </div>
          </SdPanel>
        </section>

        {/* ---------- 图形区：雷达 + 趋势 ---------- */}
        <section className="sd-row sd-row--radar">
          <SdPanel delay={100} className="sd-flex">
            <SdHead
              code="01"
              icon={Radar}
              title="能力轮廓"
              tail="正确率"
              sub="轮廓越往外越稳，凹进去的那一角就是该补的地方"
            />
            <div className="mt-3 flex flex-1 items-center justify-center">
              <AbilityRadar axes={radarAxes} size={280} />
            </div>
          </SdPanel>

          <SdPanel delay={140} className="sd-flex">
            <SdHead
              code="02"
              icon={TrendingUp}
              title="近 30 天作答量"
              tail={`共 ${profile.last30} 题`}
              sub={
                profile.trendAnchored
                  ? `最近 30 天没有记录，这里画的是你上一次活跃期（${profile.trendFrom} 起）`
                  : "看趋势是在爬坡还是在掉下来：悬停或点一下看每天的量，也可切到正确率"
              }
            />
            <div className="mt-3 flex flex-1 items-center">
              <TrendSwitch days={profile.trend30} height={150} />
            </div>
          </SdPanel>
        </section>

        {/* ---------- 题型明细 + 计划 ---------- */}
        <section className="sd-row sd-row--plan">
          {/* 左：分题型表现 */}
          <SdPanel delay={160} className="sd-flex">
            <SdHead
              code="03"
              icon={Layers}
              title="各题型表现"
              tail={`${profile.byType.length} 类`}
              sub="样本不足 5 题的会标出来 —— 那还不能算结论"
            />

            {/* 学习节奏：把 30 天铺成格子，比折线更容易看出「断了几天」。
                色阶按当期单日最高量归一，全 0 时全部走底槽色 —— 不造数。 */}
            <div className="mt-4">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[11.5px] text-ink-soft">学习节奏</span>
                <span className="font-mono text-[10px] text-ink-mute">
                  {profile.activeDays30} / 30 天有作答 · 最高单日 {maxDay} 题
                </span>
              </div>
              <div
                className="mt-2 grid gap-[3px]"
                style={{ gridTemplateColumns: "repeat(30, minmax(0, 1fr))" }}
              >
                {profile.trend30.map((p, pi) => {
                  // 四档色阶：0 只给底槽，有值按占比取 0.28/0.5/0.75/1 的透明度
                  const k = maxDay > 0 ? p.total / maxDay : 0;
                  const alpha = p.total === 0 ? 0 : k <= 0.25 ? 0.28 : k <= 0.5 ? 0.5 : k <= 0.75 ? 0.75 : 1;
                  return (
                    <span
                      key={p.key}
                      title={`${p.key} · ${p.total} 题，对 ${p.correct}`}
                      className="sd-cell block rounded-[3px] transition-transform duration-150 hover:relative hover:z-10 hover:scale-[1.22] motion-reduce:transform-none"
                      style={
                        {
                          width: "100%",
                          height: 20,
                          "--i": pi,
                          background:
                            p.total === 0
                              ? "rgba(23,24,26,.07)"
                              : `rgba(14,138,128,${alpha})`,
                        } as React.CSSProperties
                      }
                    />
                  );
                })}
              </div>
              <div className="mt-2 flex items-center gap-2 text-[10px] text-ink-mute">
                <span>少</span>
                {[0.16, 0.34, 0.55, 0.78, 0.95].map((a) => (
                  <span
                    key={a}
                    className="block rounded-[2px]"
                    style={{
                      width: 10,
                      height: 10,
                      background: `rgba(14,138,128,${a})`,
                    }}
                  />
                ))}
                <span>多</span>
                {profile.streakDays > 0 && (
                  <span className="ml-auto text-ink-soft">连续 {profile.streakDays} 天</span>
                )}
              </div>
            </div>

            {profile.byType.length === 0 ? (
              <p className="mt-4 text-[12.5px] text-ink-mute">
                还没有作答记录，先刷一套真题就会有数据。
              </p>
            ) : (
              <ul className="mt-3 space-y-1.5">
                {profile.byType.map((t, ti) => {
                  const thin = t.answered < 5;
                  return (
                    <li
                      key={t.type}
                      className="-mx-1.5 rounded-[8px] px-1.5 py-1.5 transition-colors hover:bg-paper-deep/65"
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="min-w-0 truncate text-[12.5px] text-ink-soft">
                          {t.type}
                          {thin && (
                            <span className="ml-1.5 text-[10px] text-ink-mute">
                              （样本仅 {t.answered} 题）
                            </span>
                          )}
                        </span>
                        <span className="shrink-0 font-mono text-[11.5px] text-ink">
                          {t.accuracy}%
                          <span className="ml-1.5 text-[10px] text-ink-mute">
                            {t.correct}/{t.answered}
                          </span>
                        </span>
                      </div>
                      <div className="mt-1.5 h-[4px] w-full overflow-hidden rounded-full bg-[rgba(23,24,26,0.08)]">
                        <div
                          className="sd-fill h-full rounded-full"
                          style={
                            {
                              width: `${t.accuracy}%`,
                              "--d": `${ti * 45}ms`,
                              background:
                                t.accuracy >= 70
                                  ? "linear-gradient(90deg,#0f8f63,#0e8a80)"
                                  : t.accuracy >= 50
                                    ? "linear-gradient(90deg,#2563eb,#0e8a80)"
                                    : "linear-gradient(90deg,#f59e0b,#dc5a2a)",
                              opacity: thin ? 0.45 : 1,
                              boxShadow: "0 1px 3px rgba(14,138,128,.28)",
                            } as React.CSSProperties
                          }
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {/* 分级别表现：四级/六级放在一起对比，能看出「跨级别掉多少」。 */}
            {profile.byLevel.length > 0 && (
              <div className="mt-5 border-t border-line-soft pt-4">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[11.5px] text-ink-soft">分级别表现</span>
                  <span className="font-mono text-[10px] text-ink-mute">按试卷级别归并</span>
                </div>
                <ul className="mt-2 space-y-1.5">
                  {profile.byLevel.map((lv, li) => (
                    <li
                      key={lv.level}
                      className="-mx-1.5 rounded-[8px] px-1.5 py-1 transition-colors hover:bg-paper-deep/65"
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[12px] text-ink-soft">{lv.level}</span>
                        <span className="shrink-0 font-mono text-[11px] text-ink">
                          {lv.accuracy}%
                          <span className="ml-1.5 text-[10px] text-ink-mute">
                            {lv.correct}/{lv.answered}
                          </span>
                        </span>
                      </div>
                      <div className="mt-1 h-[3px] w-full overflow-hidden rounded-full bg-[rgba(23,24,26,0.08)]">
                        <div
                          className="sd-fill h-full rounded-full"
                          style={
                            {
                              width: `${lv.accuracy}%`,
                              "--d": `${li * 55}ms`,
                              background:
                                lv.accuracy >= 70
                                  ? "linear-gradient(90deg,#0f8f63,#0e8a80)"
                                  : lv.accuracy >= 50
                                    ? "linear-gradient(90deg,#2563eb,#0e8a80)"
                                    : "linear-gradient(90deg,#f59e0b,#dc5a2a)",
                            } as React.CSSProperties
                          }
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* 错选分布：题型的“错多少”之外，再看“错成什么样”。 */}
            {traps.length > 0 && (
              <div className="mt-5 border-t border-line-soft pt-4">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[11.5px] text-ink-soft">错选分布</span>
                  <span className="font-mono text-[10px] text-ink-mute">选了却错</span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-ink-mute">
                  越靠上的选项越容易骗到你，回头核对时优先看这几个
                </p>
                <ul className="mt-3 space-y-2">
                  {traps.map((t, ti) => (
                    <li
                      key={t.choice}
                      className="-mx-1.5 flex items-center gap-2.5 rounded-[8px] px-1.5 py-1 transition-colors hover:bg-paper-deep/65"
                    >
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[4px] border border-accent/30 bg-accent-soft font-mono text-[10.5px] text-accent">
                        {t.choice}
                      </span>
                      <div className="h-[5px] min-w-0 flex-1 overflow-hidden rounded-full bg-[rgba(23,24,26,0.08)]">
                        <div
                          className="sd-fill h-full rounded-full"
                          style={
                            {
                              width: `${totalWrongChoice ? Math.max((t.wrong / totalWrongChoice) * 100, 2) : 0}%`,
                              "--d": `${ti * 60}ms`,
                              background: "linear-gradient(90deg,#f59e0b,#dc5a2a)",
                              boxShadow: "0 1px 3px rgba(194,116,12,.28)",
                            } as React.CSSProperties
                          }
                        />
                      </div>
                      <span className="shrink-0 font-mono text-[10.5px] text-ink-mute">
                        错 {t.wrong} / 选 {t.total}
                      </span>
                    </li>
                  ))}
                </ul>
                {trapAll.length > traps.length && (
                  <p className="mt-2 text-[10.5px] leading-relaxed text-ink-mute">
                    另有 {trapAll.length - traps.length} 个选项各错 1 次，多为长选项题的偶发误选，未列出
                  </p>
                )}
              </div>
            )}

            <div className="mt-5 flex flex-wrap gap-2 border-t border-line-soft pt-4">
              <Link href="/mistakes" className="sd-link" style={{ padding: "5px 11px" }}>
                看错题本
                <ArrowRight size={11} strokeWidth={ICON_STROKE} aria-hidden="true" />
              </Link>
              <Link href="/vocab/stats" className="sd-link" style={{ padding: "5px 11px" }}>
                单词数据面板
                <ArrowRight size={11} strokeWidth={ICON_STROKE} aria-hidden="true" />
              </Link>
            </div>
          </SdPanel>

          {/* 右：学习计划 */}
          <SdPanel delay={180} className="sd-flex">
            <SdHead
              code="PLAN"
              icon={ListChecks}
              title={`接下来 ${plan.daysLeft} 天`}
              tail={`${plan.dailyVocab} 词 / ${plan.dailyQuestions} 题`}
            />

            {plan.atFloor && (
              <p className="mt-2 text-[10.5px] leading-relaxed text-ink-mute">
                剩余量摊到每天已不足 1 个单位，这里按最少 1 起步 ——
                所以再拉长周期，日配额也不会更少。
              </p>
            )}

            {!plan.dataReady ? (
              <p className="mt-3 text-[12.5px] leading-[1.9] text-ink-mute">
                还没有作答与生词记录，暂时给不出配比。
                先刷一套真题、把不认识的词点进来，这里就会开始长数据。
              </p>
            ) : (
              <>
                <ul className="mt-3 space-y-3">
                  {plan.tasks.map((task) => (
                    <li key={task.id}>
                      <Link
                        href={task.href}
                        className="group block rounded-[10px] border border-line-soft bg-paper/35 px-3 py-2.5 transition-all duration-200 hover:-translate-y-[1px] hover:border-accent/45 hover:bg-accent-soft/25 motion-reduce:transform-none"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="min-w-0 text-[12.5px] leading-snug text-ink">
                            {task.priority === "high" && (
                              <span className="mr-1.5 inline-block rounded-[3px] bg-accent px-1 py-[1px] align-[1px] text-[9px] font-semibold text-white">
                                优先
                              </span>
                            )}
                            {task.title}
                          </span>
                          <span className="shrink-0 font-mono text-[11px] text-accent">
                            {task.amount > 0 ? `${task.amount}${task.unit}` : "→"}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] leading-[1.7] text-ink-mute">{task.detail}</p>
                        {/* 依据要露出来：用户能核对每个建议是从哪条数据来的 */}
                        <p className="mt-1 text-[10.5px] leading-[1.6] text-ink-mute/75">
                          依据：{task.reason}
                        </p>
                      </Link>
                    </li>
                  ))}
                </ul>

                <p className="mt-4 border-t border-line-soft pt-3 text-[11px] leading-[1.85] text-ink-soft">
                  {plan.rationale}
                </p>
              </>
            )}
          </SdPanel>
        </section>

        {/* ---------- Agent 工作流：诊断 / 计划 / 建议 ---------- */}
        <section className="sd-mt">
          <StudyAgentPanel scope="insights" days={days} />
        </section>

        {/* ---------- 工具调用助手：Function Calling 自主调工具 + RAG 引用 ---------- */}
        <section className="sd-mt" aria-label="工具调用与知识库检索">
          <ToolAgentPanel scope="insights" />
        </section>

        <p className="sd-foot">
          数据口径：作答与题型取自答题流水；词库进度取自当前快照，到期时间按记忆曲线计算。
          任务量按「剩余量 ÷ 周期」摊派，并以今日到期的一次性欠账单独提示 ——
          两者不混为一谈，避免出现「日均超过总量」这类矛盾计划。
        </p>
      </main>
    </div>
  );
}
