import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { SiteHeader } from "@/components/site-header";
import { loadProfileInsights } from "@/lib/insights";
import { loadVocabAnalytics } from "@/lib/vocab-analytics";
import { buildStudyPlan, DEFAULT_PLAN_DAYS } from "@/lib/study-plan";
import { AbilityRadar, BandMeter, MetricCard, TrendArea } from "@/components/charts/insight-charts";
import { InsightAiPanel } from "@/components/charts/insight-ai-panel";

export const dynamic = "force-dynamic";

/**
 * 学习数据看板（/insights）。
 *
 * 定位：把「我到底学成什么样、接下来该干什么」放在一屏里回答。
 * 和另外两页的分工：
 *   - /vocab/stats 只讲单词，面向「这词我记不记得住」；
 *   - /mistakes 只讲错题，面向「我错在哪」；
 *   - 这一页把两边合起来，再加上答题正确率与计划，面向「接下来一个月怎么走」。
 *
 * 因此这里不重复画那两页已有的细图（14 天复习量、记忆保持曲线等），
 * 只画跨维度的形状：能力雷达（题型轮廓）、趋势面积（走势）、分档条（位置感）。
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

  // 雷达轴：只取作答量前 6 的题型，太多会挤成一团
  const radarAxes = profile.byType
    .slice(0, 6)
    .map((t) => ({ label: t.type, value: t.accuracy }));

  // 趋势：作答量按天
  const trendPoints = profile.trend30.map((p) => ({ label: p.key, value: p.total }));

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
    <div className="min-h-screen">
      <SiteHeader active="home" />

      <main className="glass-scope glass-scope--paper mx-auto max-w-[1180px] px-4 pb-16 sm:px-5">
        {/* ---------- 页头 ---------- */}
        <section className="hero-paper glass-card mt-5 rounded-[16px] px-5 py-6 sm:mt-6 sm:px-8 sm:py-7">
          <p className="text-[10px] tracking-[0.24em] text-accent uppercase">Learning Insights</p>
          <h1 className="mt-2.5 font-serif text-[26px] leading-tight text-ink sm:text-[32px]">
            学习数据看板
          </h1>
          <p className="mt-3 max-w-[52rem] text-[13px] leading-[1.9] text-ink-soft">
            每一格都来自你的真实记录：答题正确率、题型分布、词库进度与到期情况。
            下面会把它们画成形状，再据此给出这段时间该练什么、每天练多少。
          </p>

          {/* 周期切换：计划按多少天来算 */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-ink-mute">计划周期</span>
            {[14, 30, 60, 90].map((d) => (
              <Link
                key={d}
                href={`/insights?days=${d}`}
                className={`rounded-full border px-3 py-1 text-[11.5px] transition-colors ${
                  d === days
                    ? "border-accent bg-accent text-white"
                    : "border-line text-ink-soft hover:border-ink-mute hover:text-ink"
                }`}
              >
                {d} 天
              </Link>
            ))}
          </div>
        </section>

        {/* ---------- 核心指标 ---------- */}
        <section className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard
            label="累计作答"
            value={profile.answered}
            unit="题"
            hint={`答对 ${profile.correct} 题`}
            ratio={null}
          />
          <MetricCard
            label="总正确率"
            value={profile.accuracy}
            unit="%"
            hint={profile.answered >= 10 ? "已具参考价值" : `样本 ${profile.answered} 题，偏少`}
            ratio={profile.answered ? profile.accuracy : null}
            tone={profile.accuracy >= 70 ? "correct" : "accent"}
          />
          <MetricCard
            label="生词掌握"
            value={masteredRatio}
            unit="%"
            hint={`${v.mastered} / ${v.total} 词`}
            ratio={v.total ? masteredRatio : null}
            tone="correct"
          />
          <MetricCard
            label="今日待复习"
            value={v.dueToday}
            unit="词"
            hint={v.dueToday > 0 ? "按记忆曲线已到期" : "今天没有到期的词"}
            ratio={v.total ? Math.round((v.dueToday / v.total) * 100) : null}
            tone="accent"
          />
        </section>

        {/* ---------- 图形区：雷达 + 趋势 ---------- */}
        <section className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
          <div className="glass-card px-5 py-5">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-serif text-[16px] text-ink">能力轮廓</h2>
              <span className="font-mono text-[10px] text-ink-mute">正确率</span>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-mute">
              轮廓越往外越稳，凹进去的那一角就是该补的地方
            </p>
            <div className="mt-3 flex justify-center">
              <AbilityRadar axes={radarAxes} size={280} />
            </div>
          </div>

          <div className="glass-card flex flex-col px-5 py-5">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-serif text-[16px] text-ink">近 30 天作答量</h2>
              <span className="font-mono text-[10px] text-ink-mute">
                共 {profile.last30} 题
              </span>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-mute">
              {profile.trendAnchored
                ? `最近 30 天没有记录，这里画的是你上一次活跃期（${profile.trendFrom} 起）`
                : "看趋势是在爬坡还是在掉下来"}
            </p>
            <div className="mt-4 flex flex-1 items-center">
              <div className="w-full">
                <TrendArea points={trendPoints} height={140} />
              </div>
            </div>

            {/* 分档条：把正确率放在刻度上看位置 */}
            <div className="mt-5 border-t border-line-soft pt-4">
              <div className="flex items-baseline justify-between">
                <span className="text-[11px] text-ink-mute">当前正确率位置</span>
                <span className="font-mono text-[11px] text-ink">{profile.accuracy}%</span>
              </div>
              <div className="mt-2.5">
                <BandMeter value={profile.accuracy} />
              </div>
            </div>
          </div>
        </section>

        {/* ---------- 题型明细 + 计划 ---------- */}
        <section className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
          {/* 左：分题型表现 */}
          <div className="glass-card px-5 py-5">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-serif text-[16px] text-ink">各题型表现</h2>
              <span className="font-mono text-[10px] text-ink-mute">
                {profile.byType.length} 类
              </span>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-mute">
              样本不足 5 题的会标出来 —— 那还不能算结论
            </p>

            {/* 学习节奏：把 30 天铺成格子，比折线更容易看出「断了几天」。
                色阶按当期单日最高量归一，全 0 时全部走底槽色 —— 不造数。 */}
            <div className="mt-4">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[11.5px] text-ink-soft">学习节奏</span>
                <span className="font-mono text-[10px] text-ink-mute">
                  {profile.activeDays30} / 30 天有作答 · 最高单日 {maxDay} 题
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-[3px]">
                {profile.trend30.map((p) => {
                  // 四档色阶：0 只给底槽，有值按占比取 0.25/0.5/0.75/1
                  const k = maxDay > 0 ? p.total / maxDay : 0;
                  const alpha = p.total === 0 ? 0 : k <= 0.25 ? 0.28 : k <= 0.5 ? 0.5 : k <= 0.75 ? 0.75 : 1;
                  return (
                    <span
                      key={p.key}
                      title={`${p.key} · ${p.total} 题，对 ${p.correct}`}
                      className="block rounded-[3px]"
                      style={{
                        width: 13,
                        height: 13,
                        background:
                          p.total === 0
                            ? "rgba(60,48,40,0.07)"
                            : `color-mix(in srgb, var(--color-accent) ${Math.round(alpha * 100)}%, transparent)`,
                      }}
                    />
                  );
                })}
              </div>
              <div className="mt-2 flex items-center gap-2 text-[10px] text-ink-mute">
                <span>少</span>
                {[0.14, 0.35, 0.6, 0.85, 1].map((a) => (
                  <span
                    key={a}
                    className="block rounded-[2px]"
                    style={{
                      width: 10,
                      height: 10,
                      background: `color-mix(in srgb, var(--color-accent) ${Math.round(a * 100)}%, transparent)`,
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
              <ul className="mt-4 space-y-3">
                {profile.byType.map((t) => {
                  const thin = t.answered < 5;
                  return (
                    <li key={t.type}>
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
                      <div className="mt-1.5 h-[4px] w-full overflow-hidden rounded-full bg-[rgba(60,48,40,0.09)]">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${t.accuracy}%`,
                            background:
                              t.accuracy >= 70
                                ? "var(--color-correct)"
                                : t.accuracy >= 50
                                  ? "var(--color-accent)"
                                  : "var(--color-wrong)",
                            opacity: thin ? 0.45 : 1,
                          }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {/* 分级别表现：四级/六级放在一起对比，能看出「跨级别掉多少」。
                数据来自同一批作答记录按 paper.level 分桶，不是另算的一套口径。 */}
            {profile.byLevel.length > 0 && (
              <div className="mt-5 border-t border-line-soft pt-4">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[11.5px] text-ink-soft">分级别表现</span>
                  <span className="font-mono text-[10px] text-ink-mute">
                    按试卷级别归并
                  </span>
                </div>
                <ul className="mt-3 space-y-2.5">
                  {profile.byLevel.map((lv) => (
                    <li key={lv.level}>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[12px] text-ink-soft">{lv.level}</span>
                        <span className="shrink-0 font-mono text-[11px] text-ink">
                          {lv.accuracy}%
                          <span className="ml-1.5 text-[10px] text-ink-mute">
                            {lv.correct}/{lv.answered}
                          </span>
                        </span>
                      </div>
                      <div className="mt-1 h-[3px] w-full overflow-hidden rounded-full bg-[rgba(60,48,40,0.09)]">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${lv.accuracy}%`,
                            background:
                              lv.accuracy >= 70
                                ? "var(--color-correct)"
                                : lv.accuracy >= 50
                                  ? "var(--color-accent)"
                                  : "var(--color-wrong)",
                          }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* 错选分布：题型的“错多少”之外，再看“错成什么样”。
                条宽按错选次数占最大者的比例，读数给「错 N / 选 M」两个真实量。 */}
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
                  {traps.map((t) => (
                    <li key={t.choice} className="flex items-center gap-2.5">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[4px] bg-accent/12 font-mono text-[10.5px] text-accent">
                        {t.choice}
                      </span>
                      <div className="h-[5px] min-w-0 flex-1 overflow-hidden rounded-full bg-[rgba(60,48,40,0.09)]">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${totalWrongChoice ? Math.max((t.wrong / totalWrongChoice) * 100, 2) : 0}%`,
                            background: "var(--color-wrong)",
                          }}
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
              <Link
                href="/mistakes"
                className="rounded-full border border-line px-3 py-1 text-[11.5px] text-ink-soft transition-colors hover:border-ink-mute hover:text-ink"
              >
                看错题本 →
              </Link>
              <Link
                href="/vocab/stats"
                className="rounded-full border border-line px-3 py-1 text-[11.5px] text-ink-soft transition-colors hover:border-ink-mute hover:text-ink"
              >
                单词数据面板 →
              </Link>
            </div>
          </div>

          {/* 右：学习计划 */}
          <div className="glass-card px-5 py-5">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-serif text-[16px] text-ink">接下来 {plan.daysLeft} 天</h2>
              <span className="font-mono text-[10px] text-ink-mute">
                {plan.dailyVocab} 词 / {plan.dailyQuestions} 题
              </span>
            </div>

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
                        className="group block rounded-[10px] border border-line-soft px-3 py-2.5 transition-colors hover:border-accent/40 hover:bg-accent-soft/30"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="min-w-0 text-[12.5px] leading-snug text-ink">
                            {task.priority === "high" && (
                              <span className="mr-1.5 inline-block rounded-[3px] bg-accent px-1 py-[1px] align-[1px] text-[9px] text-white">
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
          </div>
        </section>

        {/* ---------- AI 诊断 ---------- */}
        <section className="mt-4">
          <InsightAiPanel days={days} />
        </section>

        <p className="mt-5 text-[10.5px] leading-relaxed text-ink-mute">
          数据口径：作答与题型取自答题流水；词库进度取自当前快照，到期时间按记忆曲线计算。
          任务量按「剩余量 ÷ 周期」摊派，并以今日到期的一次性欠账单独提示 ——
          两者不混为一谈，避免出现「日均超过总量」这类矛盾计划。
        </p>
      </main>
    </div>
  );
}