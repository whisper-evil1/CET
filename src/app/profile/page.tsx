import { redirect } from "next/navigation";
import { Link } from "next-view-transitions";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getAdminEmails } from "@/lib/admin";
import { loadProfileInsights } from "@/lib/insights";
import { peekQuota, planOf, surfaceLabel, PLANS, type QuotaSurface } from "@/lib/plan";
import { SiteHeader } from "@/components/site-header";
import { LogoutButton } from "@/components/logout-button";
import { AccountSecurity } from "@/components/account-security";
import {
  ColumnChart,
  DonutGauge,
  RankedBars,
  Sparkline,
  StatTile,
} from "@/components/charts/plot";

export const dynamic = "force-dynamic";

export const metadata = { title: "我的 · 阅栈 AI" };

export default async function ProfilePage() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) redirect("/login?next=/profile");

  const [user, insight] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, phone: true, passwordSet: true, name: true, createdAt: true, plan: true, planExpiresAt: true },
    }),
    loadProfileInsights(userId),
  ]);

  const isAdmin = getAdminEmails().has((user?.email ?? "").toLowerCase());

  /**
   * 管理员从 /profile 转去自己的页面。
   *
   * 这一页对管理员是空的：五张学习指标卡、题型正确率、连续学习、错题分布，
   * 他一个学生账号都没有，全是 0 —— 看起来像「数据丢了」。
   * 截图反馈的就是这个：标题写「管理员」、头像写「管」，内容却是一屏 0。
   *
   * 判断放在取数之后：还没确定是不是管理员就跳，会把学生也提前踢走。
   */
  if (isAdmin) redirect("/admin/account");

  const plan = planOf(user?.plan, user?.planExpiresAt);
  // 与 PLANS 同源枚举：新增配额入口（如 word_image）自动进额度卡
  const SURFACES = Object.keys(PLANS.free.limits) as QuotaSurface[];
  const quotas = await Promise.all(SURFACES.map((s) => peekQuota(userId, s)));

  const wrong = insight.answered - insight.correct;
  const typeRows = insight.byType.slice(0, 8).map((t) => ({
    key: t.type,
    label: t.type,
    value: t.accuracy,
    hint: `作答 ${t.answered} · 对 ${t.correct}`,
    color:
      t.accuracy >= 80
        ? "var(--color-correct)"
        : t.accuracy >= 60
          ? "var(--color-amber-ink)"
          : "var(--color-accent)",
  }));

  return (
    <div className="ds-skin min-h-screen">
      <SiteHeader active="profile" />

      <header className="ds-hero">
        <div className="ds-hero-inner mx-auto max-w-[1080px] px-5">
          <div className="ds-rise flex min-w-0 items-center gap-4">
            <span className="ds-avatar">
              {(user?.name ?? user?.email ?? "?").slice(0, 1).toUpperCase()}
            </span>
            <div className="min-w-0">
              <p className="ds-kicker">My Desk</p>
              <h1 className="ds-title" style={{ marginTop: 4 }}>{user?.name ?? "同学"}</h1>
              <p className="mt-1 truncate font-mono text-[11.5px]" style={{ color: "var(--sd-ink-mute)" }}>
                {user?.email}
              </p>
            </div>
          </div>
          <div className="ds-hero-pills ds-rise">
            <span className="ds-pill is-accent"><b>{plan.name}</b>当前套餐</span>
            <span className="ds-pill is-jade"><b>{insight.answered}</b>已作答</span>
            <span className="ds-pill is-sky"><b>{insight.accuracy}%</b>正确率</span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1080px] px-5 pb-24 pt-6">
        {/* 操作行：管理入口与退出。身份信息已在 Hero 展示，不重复。 */}
        <section className="flex flex-wrap items-center justify-end gap-3 pb-6">
          {isAdmin && (
            <Link
              href="/admin"
              className="ds-chip"
            >
              管理后台
            </Link>
          )}
          <LogoutButton />
        </section>

        {/* 套餐与今日 AI 用量：商业闭环的用户可见面 */}
        <section className="mt-6 rounded-[16px] border border-line bg-card px-5 py-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-semibold text-ink">
                当前套餐 · {plan.name}
                {plan.id !== "free" && user?.planExpiresAt ? (
                  <span className="ml-2 text-[12px] font-normal text-ink-mute">
                    有效期至 {user.planExpiresAt.toISOString().slice(0, 10)}
                  </span>
                ) : null}
              </h2>
              <p className="mt-1 text-[12px] text-ink-mute">
                真题 / 错题本 / 词库始终不限量；下列为 AI 生成类入口的今日剩余次数（UTC+8 自然日重置）。
              </p>
            </div>
            <Link
              href="/plans"
              className="rounded-full border border-line px-3.5 py-1.5 text-[12px] text-ink-soft transition hover:border-accent hover:text-accent"
            >
              查看版本与定价 →
            </Link>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {quotas.map((q) => {
              const unlimited = q.unlimited;
              const remaining = unlimited ? null : Math.max(0, q.limit - q.used);
              const ratio = unlimited || q.limit <= 0 ? null : Math.min(100, Math.round((q.used / q.limit) * 100));
              return (
                <div key={q.surface} className="rounded-[12px] border border-line px-3.5 py-3">
                  <p className="text-[11.5px] text-ink-mute">{surfaceLabel(q.surface)}</p>
                  <p className="mt-1 text-[18px] font-semibold text-ink">
                    {unlimited ? "不限" : `${remaining}`}
                    {!unlimited && (
                      <span className="ml-1 text-[12px] font-normal text-ink-mute">/ {q.limit} 次</span>
                    )}
                  </p>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line">
                    <div
                      className="h-full rounded-full bg-accent"
                      style={{ width: unlimited ? "100%" : `${ratio ?? 0}%` }}
                    />
                  </div>
                  {!unlimited && (
                    <p className="mt-1.5 text-[11px] text-ink-mute">今日已用 {q.used}</p>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* KPI：五个指标，全部带 7 日迷你趋势或附注，不再是裸数字 */}
        <section className="mt-7 grid grid-cols-2 gap-x-6 gap-y-6 glass-card px-5 py-6 sm:grid-cols-3 lg:grid-cols-5">
          <StatTile
            label="已作答"
            value={insight.answered}
            unit="题"
            hint={`今日 ${insight.today} 题 · 近 7 日 ${insight.last7}`}
            spark={insight.weekSpark}
          />
          <StatTile
            label="正确率"
            value={insight.accuracy}
            unit="%"
            tone={insight.accuracy >= 70 ? "correct" : "wrong"}
            hint={`答对 ${insight.correct} · 答错 ${wrong}`}
          />
          <StatTile
            label="连续学习"
            value={insight.streakDays}
            unit="天"
            hint={`近 30 天活跃 ${insight.activeDays30} 天`}
          />
          <StatTile
            label="生词"
            value={insight.vocabTotal}
            unit="词"
            hint={`已掌握 ${insight.vocabMastered}`}
          />
          <StatTile label="收藏" value={insight.favCount} unit="题" hint="回看优先级最高的题" />
        </section>

        {/* 主图区：左「近 30 天作答」，右「答对/答错构成」 */}
        <section className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,300px)]">
          <div className="glass-card p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="font-serif text-[16px] text-ink">
                  {insight.trendAnchored ? "最近活跃的 30 天" : "近 30 天作答量"}
                </h2>
                <p className="mt-1 text-[11px] text-ink-mute">
                  每根柱子是一天的作答数，深色段是答对的部分
                  {insight.trendAnchored && insight.trendFrom && insight.trendTo && (
                    <span className="ml-1 text-ink-soft">
                      （窗口 {insight.trendFrom} 至 {insight.trendTo}）
                    </span>
                  )}
                </p>
              </div>
              <span className="font-mono text-[10.5px] text-ink-mute">
                总计 {insight.answered} 题
              </span>
            </div>
            <div className="mt-4">
              <ColumnChart
                points={insight.trend30.map((p) => ({
                  key: p.key,
                  label: p.key,
                  total: p.total,
                  part: p.correct,
                }))}
                height={150}
                partLabel="答对"
                totalLabel="答错"
                labelEvery={5}
              />
            </div>
            {insight.answered === 0 && (
              <p className="mt-3 text-[11.5px] leading-relaxed text-ink-mute">
                还没有作答记录。做完一套卷子，这里的柱子就会长出来。
              </p>
            )}
            {/* 有作答但全在窗口外：空图必须给原因，否则看起来像图坏了 */}
            {insight.answered > 0 && insight.last30 === 0 && insight.lastAt && (
              <p className="mt-3 text-[11.5px] leading-relaxed text-ink-mute">
                最近 30 天没有新的作答，最近一次在 {insight.lastAt}。全站累计{" "}
                {insight.answered} 题的记录仍然有效 —— 重新开始刷题，这根轴就会接上今天。
              </p>
            )}
            {/* 窗口已回退：必须明说画的是哪段，否则会被误读成最近 30 天 */}
            {insight.trendAnchored && insight.last30 > 0 && insight.trendFrom && (
              <p className="mt-3 text-[11.5px] leading-relaxed text-ink-mute">
                最近 30 天没有新作答，所以这张图画的是最后一次活跃的 30 天（
                {insight.trendFrom} 至 {insight.trendTo}）。重新开始刷题，窗口会自动回到今天。
              </p>
            )}
          </div>

          <div className="glass-card p-5">
            <h2 className="font-serif text-[16px] text-ink">答题构成</h2>
            <p className="mt-1 text-[11px] text-ink-mute">按累计作答统计</p>
            <div className="mt-4 flex justify-center">
              <DonutGauge
                size={148}
                thickness={13}
                segments={[
                  { value: insight.correct, color: "var(--color-correct)" },
                  { value: wrong, color: "var(--color-accent)" },
                ]}
                center={
                  <>
                    <span className="font-serif text-[24px] leading-none text-ink">
                      {insight.accuracy}%
                    </span>
                    <span className="mt-1 text-[10px] text-ink-mute">正确率</span>
                  </>
                }
              />
            </div>
            <ul className="mt-4 space-y-2 text-[11.5px]">
              <li className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-ink-soft">
                  <span
                    style={{ width: 8, height: 8, borderRadius: 2, background: "var(--color-correct)" }}
                  />
                  答对
                </span>
                <span className="font-mono text-ink">{insight.correct}</span>
              </li>
              <li className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-ink-soft">
                  <span
                    style={{ width: 8, height: 8, borderRadius: 2, background: "var(--color-accent)" }}
                  />
                  答错
                </span>
                <span className="font-mono text-ink">{wrong}</span>
              </li>
            </ul>
          </div>
        </section>

        {/* 题型强弱：正确率排行，直接指出该补哪一类 */}
        <section className="mt-4 grid gap-4 lg:grid-cols-2">
          <div className="glass-card p-5">
            <h2 className="font-serif text-[16px] text-ink">题型正确率</h2>
            <p className="mt-1 text-[11px] text-ink-mute">
              绿 ≥80% · 黄 60–79% · 朱砂 &lt;60%，优先补最后几项
            </p>
            <div className="mt-4">
              <RankedBars rows={typeRows} max={100} unit="%" />
            </div>
            {typeRows.length === 0 && (
              <p className="mt-3 text-[11.5px] text-ink-mute">
                题目未标注题型，或还没有作答记录。
              </p>
            )}
          </div>

          <div className="space-y-4">
            {/* 级别对比 */}
            <div className="glass-card p-5">
              <h2 className="font-serif text-[16px] text-ink">四级 / 六级分别如何</h2>
              <p className="mt-1 text-[11px] text-ink-mute">同一套统计口径，两个级别分开看</p>
              <div className="mt-4 grid grid-cols-2 gap-4">
                {(["CET4", "CET6"] as const).map((lv) => {
                  const row = insight.byLevel.find((b) => b.level === lv);
                  const name = lv === "CET4" ? "四级" : "六级";
                  return (
                    <div key={lv} className="rounded-[10px] border border-line-soft px-3.5 py-3">
                      <p className="text-[10.5px] tracking-[0.14em] text-ink-mute uppercase">{name}</p>
                      <p className="mt-1.5 font-serif text-[22px] leading-none text-ink">
                        {row?.answered ?? 0}
                        <span className="ml-1 font-sans text-[10px] text-ink-mute">题</span>
                      </p>
                      <div className="mt-2.5 flex items-center justify-between text-[10.5px]">
                        <span className="text-ink-mute">正确率</span>
                        <span
                          className={`font-mono ${
                            (row?.accuracy ?? 0) >= 70 ? "text-correct" : "text-wrong"
                          }`}
                        >
                          {row ? `${row.accuracy}%` : "—"}
                        </span>
                      </div>
                      <div
                        style={{
                          marginTop: 6,
                          height: 5,
                          borderRadius: 99,
                          background: "var(--color-line-soft)",
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            height: "100%",
                            width: `${row?.accuracy ?? 0}%`,
                            borderRadius: 99,
                            background:
                              (row?.accuracy ?? 0) >= 70
                                ? "var(--color-correct)"
                                : "var(--color-accent)",
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 排名四格 */}
            <div className="glass-card p-5">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="font-serif text-[16px] text-ink">当前排名</h2>
                <Link href="/leaderboard" className="text-[11px] text-accent hover:underline">
                  去排行榜 →
                </Link>
              </div>
              <p className="mt-1 text-[11px] text-ink-mute">周榜 / 月榜分开计分，未上榜显示 —</p>
              <div className="mt-4 grid grid-cols-2 gap-3">
                {insight.rank.map((r) => {
                  const name = `${r.level === "CET4" ? "四级" : "六级"}${
                    r.period === "week" ? "周榜" : "月榜"
                  }`;
                  return (
                    <div
                      key={`${r.level}-${r.period}`}
                      className="flex items-baseline justify-between rounded-[10px] border border-line-soft px-3 py-2.5"
                    >
                      <span className="text-[11px] text-ink-mute">{name}</span>
                      <span className="font-mono text-[13px] text-ink">
                        {r.rank != null ? `#${r.rank}` : "—"}
                        {r.rank != null && (
                          <span className="ml-1 text-[10px] text-ink-mute">/{r.total}</span>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        <AccountSecurity
          email={user?.email ?? ""}
          phone={user?.phone ?? null}
          passwordSet={user?.passwordSet ?? true}
          syntheticEmail={Boolean(user?.email?.endsWith("@phone.local"))}
        />

        <section className="mt-10">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-serif text-[18px] text-ink">最近的作答</h2>
            <span className="flex items-center gap-2 text-[10.5px] text-ink-mute">
              近 7 日
              <Sparkline values={insight.weekSpark} width={72} height={20} />
            </span>
          </div>
          <ul className="mt-3 border-t border-line">
            {insight.latest.length === 0 && (
              <li className="py-14 text-center text-[13px] text-ink-mute">
                还没有作答记录，去首页挑一套卷子开始吧
              </li>
            )}
            {insight.latest.map((item, index) => (
              <li
                key={`${item.number}-${index}`}
                className="flex items-center gap-3 border-b border-line py-3.5 text-[12.5px]"
              >
                <span
                  className={`grid h-5 w-5 shrink-0 place-items-center rounded-[5px] font-mono text-[10px] ${
                    item.isCorrect ? "bg-correct text-white" : "bg-wrong text-white"
                  }`}
                >
                  {item.isCorrect ? "✓" : "✕"}
                </span>
                <span className="min-w-0 flex-1 truncate text-ink-soft">
                  {item.paperTitle} · 第 {item.number} 题
                </span>
                <span className="font-mono text-[11px] text-ink-mute">
                  {new Date(item.createdAt).toLocaleDateString("zh-CN")}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <p className="mt-10 text-[11.5px] leading-relaxed text-ink-mute">
          账号创建于 {user?.createdAt ? new Date(user.createdAt).toLocaleDateString("zh-CN") : "—"}。
          所有作答、生词与笔记都只属于这个账号，私密笔记对其他账号不可见。
        </p>
      </main>
    </div>
  );
}