import { Link } from "next-view-transitions";
import { Activity, ArrowRight, CalendarCheck, Database, Download, FileText, PenLine, TrendingUp, UserPlus, Users } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { AdminHudHeader } from "@/components/admin-hud-header";
import { ANALYTICS_CSS, ANALYTICS_FONTS } from "@/components/admin-analytics-theme";
import { ResetPasswordButton } from "@/components/reset-password-button";
import { ADMIN_PAGE_SIZE, accuracyOf, getAdminEmails, requireAdminPage } from "@/lib/admin";
import {
  RANGE_OPTIONS,
  STATE_LABEL,
  activeUserIds,
  classifyUser,
  dailySeries,
  dayKey,
  daysAgoStart,
  delta,
  parseRange,
  retentionD7,
  startOfDay,
  type DailyPoint,
  type UserState,
} from "@/lib/admin-stats";

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
export const dynamic = "force-dynamic";

/** 这一页就是站点首页，标签页名字也据实写「用户数据」 */
export const metadata = { title: "用户数据 · 阅栈 AI" };

/** 图标线宽：与「数据分析」页共用同一视觉语言 */
const ICON_STROKE = 1.7;

type Search = {
  q?: string;
  page?: string;
  range?: string;
  status?: string;
  sort?: string;
};

const STATUS_TABS: { key: string; label: string }[] = [
  { key: "all", label: "全部" },
  { key: "active", label: "活跃" },
  { key: "dormant", label: "沉默" },
  { key: "churned", label: "流失" },
  { key: "never", label: "未激活" },
];

const STATE_STYLE: Record<UserState, string> = {
  active: "border-correct/40 bg-correct-soft text-correct",
  dormant: "border-line bg-paper-deep text-ink-soft",
  churned: "border-line bg-transparent text-ink-mute",
  never: "border-accent/30 bg-accent-soft text-accent",
};

function fmt(iso: Date | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** 相对时间：后台最常问的是「他多久没来了」，绝对时间要心算 */
function ago(iso: Date | null | undefined): string {
  if (!iso) return "从未";
  const ms = Date.now() - new Date(iso).getTime();
  const min = Math.floor(ms / 60000);
  if (min < 1) return "刚刚";
  if (min < 60) return `${min} 分钟前`;
  const hour = Math.floor(min / 60);
  if (hour < 24) return `${hour} 小时前`;
  const day = Math.floor(hour / 24);
  if (day < 30) return `${day} 天前`;
  return `${Math.floor(day / 30)} 个月前`;
}

/** 手机号脱敏：后台要看行为，不需要完整号码 */
function maskPhone(phone: string | null): string {
  if (!phone) return "";
  if (phone.length < 7) return phone;
  return `${phone.slice(0, 3)}****${phone.slice(-4)}`;
}

/**
 * 30 天双系列趋势图（服务端直出 SVG）。
 *
 * 不引图表库的理由：这里只有「每日新增」和「每日活跃」两条序列，
 * 引一个 recharts 要多 200KB JS，而这张图不需要交互。
 * 固定 viewBox + w-full，宽度随容器伸缩，不产生布局抖动。
 */
function TrendChart({ series }: { series: DailyPoint[] }) {
  const W = 720;
  const H = 186;
  const padL = 34;
  const padR = 10;
  const padT = 14;
  const padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const maxV = Math.max(1, ...series.map((d) => Math.max(d.registered, d.active)));
  const stepX = plotW / Math.max(1, series.length);
  const barW = Math.max(3, stepX * 0.46);
  const yOf = (v: number) => padT + plotH * (1 - v / maxV);
  const xOf = (i: number) => padL + stepX * (i + 0.5);

  const linePoints = series.map((d, i) => `${xOf(i).toFixed(1)},${yOf(d.active).toFixed(1)}`).join(" ");
  const hasData = series.some((d) => d.registered > 0 || d.active > 0);

  return (
    <div>
      <div className="flex items-center gap-5 text-[11px] text-ink-mute">
        <span className="flex items-center gap-1.5">
          <span
            className="inline-block h-2.5 w-2.5 rounded-[2px]"
            style={{ background: "var(--color-line)" }}
          />
          每日新增注册
        </span>
        <span className="flex items-center gap-1.5">
          <span
            className="inline-block h-[2px] w-4 rounded-full"
            style={{ background: "var(--color-accent)" }}
          />
          每日活跃用户
        </span>
        {!hasData && <span className="text-ink-mute">（这段时间还没有行为记录）</span>}
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full" role="img" aria-label="近 30 天新增注册与活跃用户趋势">
        {/* 基线 */}
        <line
          x1={padL}
          y1={padT + plotH}
          x2={W - padR}
          y2={padT + plotH}
          style={{ stroke: "var(--color-line)" }}
          strokeWidth="1"
        />
        {/* 中线，只画一条，给读数一个参照 */}
        <line
          x1={padL}
          y1={yOf(maxV / 2)}
          x2={W - padR}
          y2={yOf(maxV / 2)}
          style={{ stroke: "var(--color-line-soft)" }}
          strokeWidth="1"
          strokeDasharray="3 4"
        />
        <text x={padL - 6} y={yOf(maxV) + 4} textAnchor="end" fontSize="10" style={{ fill: "var(--color-ink-mute)" }}>
          {maxV}
        </text>
        <text x={padL - 6} y={padT + plotH + 4} textAnchor="end" fontSize="10" style={{ fill: "var(--color-ink-mute)" }}>
          0
        </text>

        {series.map((d, i) => {
          const h = plotH * (d.registered / maxV);
          return (
            <rect
              key={d.day}
              x={xOf(i) - barW / 2}
              y={padT + plotH - h}
              width={barW}
              height={Math.max(d.registered ? 1.5 : 0, h)}
              rx="1.5"
              style={{ fill: "var(--color-line)" }}
            >
              <title>{`${d.day} 新增 ${d.registered} 人`}</title>
            </rect>
          );
        })}

        <polyline
          points={linePoints}
          fill="none"
          strokeWidth="1.8"
          strokeLinejoin="round"
          strokeLinecap="round"
          style={{ stroke: "var(--color-accent)" }}
        />
        {series.map((d, i) => (
          <circle key={`${d.day}-p`} cx={xOf(i)} cy={yOf(d.active)} r="2.2" style={{ fill: "var(--color-accent)" }}>
            <title>{`${d.day} 活跃 ${d.active} 人`}</title>
          </circle>
        ))}

        {series.map((d, i) =>
          i % 5 === 0 || i === series.length - 1 ? (
            <text
              key={`${d.day}-x`}
              x={xOf(i)}
              y={H - 8}
              textAnchor="middle"
              fontSize="10"
              style={{ fill: "var(--color-ink-mute)" }}
            >
              {d.day.slice(5)}
            </text>
          ) : null,
        )}
      </svg>
    </div>
  );
}

export default async function AdminPage({ searchParams }: { searchParams: Promise<Search> }) {
  const admin = await requireAdminPage();

  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const range = parseRange(sp.range);
  const status = STATUS_TABS.some((t) => t.key === sp.status) ? (sp.status as string) : "all";
  const sort = sp.sort === "answers" ? "answers" : "registered";
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);

  const now = new Date();
  const todayStart = startOfDay(now);
  const periodStart = daysAgoStart(range);
  const prevStart = daysAgoStart(range * 2);

  const [totalUsers, todayNew, periodNew, prevNew, active7, active30, series, retention, todaySignIn, users] =
    await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { createdAt: { gte: todayStart } } }),
      prisma.user.count({ where: { createdAt: { gte: periodStart } } }),
      prisma.user.count({ where: { createdAt: { gte: prevStart, lt: periodStart } } }),
      activeUserIds(daysAgoStart(7)),
      activeUserIds(daysAgoStart(30)),
      dailySeries(30),
      retentionD7(),
      /**
       * 今日签到人数。口径上排除管理员：管理员不参与签到（api/signin 也拦了），
       * 若历史数据里留下过他的签到，算进「学生签到率」会让分母没错、分子虚高。
       */
      prisma.signIn.count({
        where: { day: dayKey(now), NOT: { user: { email: { in: [...getAdminEmails()] } } } },
      }),
      prisma.user.findMany({
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          email: true,
          name: true,
          phone: true,
          // 密码列要显示「已设 / 未设」。取的是这个布尔标记，
          // 不是 password 字段 —— 摘要对后台没有任何用处，不该出现在列表查询里。
          passwordSet: true,
          createdAt: true,
          _count: {
            select: {
              answers: true,
              vocab: true,
              favorites: true,
              signIns: true,
              creations: true,
            },
          },
        },
      }),
    ]);

  /** 一个用户「有没有用过产品」：五种行为任一即可，和 admin-stats 的活跃口径同源 */
  const behaviorOf = (u: (typeof users)[number]) =>
    u._count.answers + u._count.vocab + u._count.favorites + u._count.signIns + u._count.creations;

  const stateOf = (u: (typeof users)[number]) =>
    classifyUser(behaviorOf(u), active7, active30, u.id);

  // 状态分布始终按全量算，不随搜索变化：它回答的是「整体健康度」
  const stateCount: Record<UserState, number> = { active: 0, dormant: 0, churned: 0, never: 0 };
  for (const u of users) stateCount[stateOf(u)] += 1;

  const keyword = q.toLowerCase();
  const filtered = users.filter((u) => {
    if (status !== "all" && stateOf(u) !== status) return false;
    if (!keyword) return true;
    return (
      u.email.toLowerCase().includes(keyword) ||
      (u.name ?? "").toLowerCase().includes(keyword) ||
      (u.phone ?? "").includes(keyword)
    );
  });

  const sorted =
    sort === "answers"
      ? [...filtered].sort((a, b) => b._count.answers - a._count.answers)
      : filtered; // users 本身已按 createdAt 倒序

  const totalPages = Math.max(1, Math.ceil(sorted.length / ADMIN_PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageUsers = sorted.slice((currentPage - 1) * ADMIN_PAGE_SIZE, currentPage * ADMIN_PAGE_SIZE);

  // 最近活跃与正确率只针对当前页这 20 人，避免为整表做全量聚合
  const ids = pageUsers.map((u) => u.id);
  const [answerRows, activeAt] = ids.length
    ? await Promise.all([
        prisma.answer.groupBy({
          by: ["userId", "isCorrect"],
          where: { userId: { in: ids } },
          _count: { _all: true },
        }),
        prisma.answer.groupBy({
          by: ["userId"],
          where: { userId: { in: ids } },
          _max: { createdAt: true },
        }),
      ])
    : [[], []];

  const accuracyMap = new Map<string, { right: number; total: number }>();
  for (const row of answerRows) {
    const e = accuracyMap.get(row.userId) ?? { right: 0, total: 0 };
    if (row.isCorrect) e.right += row._count._all;
    e.total += row._count._all;
    accuracyMap.set(row.userId, e);
  }
  const lastActiveMap = new Map(activeAt.map((r) => [r.userId, r._max.createdAt]));

  const activeRate = totalUsers ? Math.round((active7.size / totalUsers) * 100) : 0;
  const newDelta = delta(periodNew, prevNew);

  /** 判断某行是不是当前管理员自己：自己那行不给「重置密码」 */
  const isSelf = (uid: string) => uid === admin.userId;

  const href = (patch: Partial<Record<keyof Search, string>>) => {
    const params = new URLSearchParams();
    const merged = { q, range: String(range), status, sort, page: String(currentPage), ...patch };
    if (merged.q) params.set("q", merged.q);
    if (merged.range !== "7") params.set("range", merged.range);
    if (merged.status !== "all") params.set("status", merged.status);
    if (merged.sort !== "registered") params.set("sort", merged.sort);
    if (Number(merged.page) > 1) params.set("page", merged.page);
    const qs = params.toString();
    return qs ? `/admin?${qs}` : "/admin";
  };

  const kpis = [
    {
      label: "注册用户总数",
      value: String(totalUsers),
      hint: `今日新增 ${todayNew} 人`,
    },
    {
      label: `近 ${range} 天新增`,
      value: String(periodNew),
      hint:
        newDelta === null
          ? `上期 ${prevNew} 人`
          : `较前 ${range} 天 ${newDelta >= 0 ? "+" : ""}${newDelta}%`,
    },
    {
      label: "近 7 天活跃",
      value: String(active7.size),
      hint: `活跃率 ${activeRate}% · 近 30 天 ${active30.size} 人`,
    },
    {
      label: "今日签到",
      value: String(todaySignIn),
      hint: `占近 7 天活跃 ${active7.size} 人的 ${active7.size ? Math.round((todaySignIn / active7.size) * 100) : 0}%`,
    },
    {
      label: "D7 留存",
      value: retention.rate === null ? "—" : `${retention.rate}%`,
      hint:
        retention.cohort === 0
          ? "暂无满足 7 天观察期的用户"
          : `${retention.returned} / ${retention.cohort} 人（7~14 天前注册）`,
    },
  ];

  const stateBar: { key: UserState; value: number }[] = [
    { key: "active", value: stateCount.active },
    { key: "dormant", value: stateCount.dormant },
    { key: "churned", value: stateCount.churned },
    { key: "never", value: stateCount.never },
  ];

  /** KPI 图标与配色：与「数据分析」页的 KPI 卡同一套视觉语言 */
  const kpiMeta: { icon: typeof Users; cls: string; accent: string }[] = [
    { icon: Users, cls: "c-cyan", accent: "var(--an-cyan)" },
    { icon: UserPlus, cls: "c-blue", accent: "var(--an-blue)" },
    { icon: Activity, cls: "c-green", accent: "var(--an-green)" },
    { icon: CalendarCheck, cls: "c-amber", accent: "var(--an-amber)" },
    { icon: TrendingUp, cls: "c-cyan", accent: "var(--an-cyan)" },
  ];

  return (
    <div className="hud-root">
      <style dangerouslySetInnerHTML={{ __html: ANALYTICS_FONTS + ANALYTICS_CSS }} />

      <div className="an-shell">
        <AdminHudHeader active="users" />

        <section className="an-head">
          <div className="left">
            <div className="an-eyebrow">Platform Overview</div>
            <h1>用户数据</h1>
            <p>当前账号 {admin.email} · 活跃 = 期间有作答 / 签到 / 生词 / 收藏 / 创作</p>
          </div>
          <div className="right">
            {/* 时间窗：只影响「新增」类指标与图表，活跃固定给 7 天口径 */}
            <div className="an-seg" role="tablist" aria-label="统计窗口">
              {RANGE_OPTIONS.map((r) => (
                <Link
                  key={r}
                  href={href({ range: String(r), page: "1" })}
                  className={r === range ? "on" : ""}
                  role="tab"
                  aria-selected={r === range}
                  title={`切换到近 ${r} 天窗口`}
                >
                  近 {r} 天
                </Link>
              ))}
            </div>
            <a className="an-linkbtn" href="/api/admin/export?type=users" title="导出注册用户明细为 CSV">
              <Download size={13} strokeWidth={ICON_STROKE} aria-hidden="true" />
              导出用户 CSV
              <ArrowRight size={12} strokeWidth={2} className="ar" aria-hidden="true" />
            </a>
          </div>
        </section>

        <div className="an-row0 an-row5">
          {kpis.map((kpi, i) => {
            const meta = kpiMeta[i] ?? kpiMeta[1];
            const Icon = meta.icon;
            return (
              <div
                key={kpi.label}
                className={`an-panel no-corner an-kpi an-kpi-card ${meta.cls}`}
                style={{ "--an-k": meta.accent, animationDelay: `${i * 50}ms` } as React.CSSProperties}
                title={`${kpi.label}：${kpi.value}（${kpi.hint}）`}
              >
                <div className="lb">
                  <span className="an-kic" aria-hidden="true"><Icon size={14} strokeWidth={ICON_STROKE} /></span>
                  {kpi.label}
                </div>
                <div className="v">{kpi.value}</div>
                <div className="hint">{kpi.hint}</div>
              </div>
            );
          })}
        </div>

        <section className="mt-3 grid gap-3 lg:grid-cols-[1.65fr_1fr]">
          <div className="an-panel">
            <div className="an-ptitle">
              <h3>近 30 天走势</h3>
              <div className="tail">{dayKey(now)}</div>
            </div>
            <TrendChart series={series} />
          </div>

          <div className="an-panel">
            <div className="an-ptitle">
              <h3>用户状态分布</h3>
            </div>
            <div className="mt-1 flex h-2.5 w-full overflow-hidden rounded-full bg-paper-deep">
              {stateBar.map((s) => (
                <span
                  key={s.key}
                  style={{
                    width: `${totalUsers ? (s.value / totalUsers) * 100 : 0}%`,
                    background:
                      s.key === "active"
                        ? "var(--color-correct)"
                        : s.key === "dormant"
                          ? "var(--color-line)"
                          : s.key === "churned"
                            ? "var(--color-ink-mute)"
                            : "var(--color-accent)",
                    opacity: s.key === "churned" ? 0.35 : 1,
                  }}
                />
              ))}
            </div>
            <dl className="mt-4 space-y-2 text-[12px]">
              {stateBar.map((s) => (
                <div key={s.key} className="flex items-center justify-between">
                  <dt className="flex items-center gap-2 text-ink-soft">
                    <span
                      className="inline-block h-2 w-2 rounded-full"
                      style={{
                        background:
                          s.key === "active"
                            ? "var(--color-correct)"
                            : s.key === "dormant"
                              ? "var(--color-line)"
                              : s.key === "churned"
                                ? "var(--color-ink-mute)"
                                : "var(--color-accent)",
                        opacity: s.key === "churned" ? 0.35 : 1,
                      }}
                    />
                    {STATE_LABEL[s.key]}
                    <span className="text-[10.5px] text-ink-mute">
                      {s.key === "active"
                        ? "7 天内有行为"
                        : s.key === "dormant"
                          ? "30 天内"
                          : s.key === "churned"
                            ? "超过 30 天"
                            : "从未使用"}
                    </span>
                  </dt>
                  <dd className="font-mono text-ink">
                    {s.value}
                    <span className="ml-1 text-[10.5px] text-ink-mute">
                      {totalUsers ? Math.round((s.value / totalUsers) * 100) : 0}%
                    </span>
                  </dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 border-t border-line pt-3 text-[10.5px] leading-relaxed text-ink-mute">
              未激活单独拿出来，是因为「注册了但一次没用」和「用过后流失」是两种问题，
              混在沉默里会掩盖注册流程之后的转化断点。
            </p>
          </div>
        </section>

        <section className="mt-3">
          <div className="an-panel">
            <div className="an-ptitle">
              <h3>用户明细</h3>
              <div className="sub">
                {filtered.length === users.length ? users.length : `${filtered.length} / ${users.length}`}
              </div>

              <form action="/admin" method="get" className="ml-auto flex items-center gap-2">
                <input type="hidden" name="range" value={range} />
                {status !== "all" && <input type="hidden" name="status" value={status} />}
                {sort !== "registered" && <input type="hidden" name="sort" value={sort} />}
                <Input
                  type="search"
                  name="q"
                  defaultValue={q}
                  placeholder="搜邮箱 / 昵称 / 手机号"
                  className="h-auto w-[220px] rounded-full border border-line bg-transparent px-3.5 py-1.5 text-[12.5px] text-ink outline-none placeholder:text-ink-mute focus:border-ink-mute"
                />
                <Button variant="bare" size="auto"
                  type="submit"
                  className="rounded-full bg-ink px-4 py-1.5 text-[12px] text-paper transition hover:opacity-85"
                >
                  搜索
                </Button>
                {q && (
                  <Link href={href({ q: "", page: "1" })} className="text-[12px] text-ink-mute underline-offset-2 hover:underline">
                    清除
                  </Link>
                )}
              </form>
            </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
              {STATUS_TABS.map((t) => (
                <Link
                  key={t.key}
                  href={href({ status: t.key, page: "1" })}
                  className={`rounded-full border px-3 py-1 transition ${
                    status === t.key
                      ? "border-ink bg-ink text-paper"
                      : "border-line text-ink-soft hover:border-ink-mute"
                  }`}
                >
                  {t.label}
                  <span className="ml-1.5 font-mono text-[10.5px] opacity-70">
                    {t.key === "all" ? users.length : stateCount[t.key as UserState]}
                  </span>
                </Link>
              ))}
            </div>
            <div className="flex items-center gap-1.5 text-[12px] text-ink-mute">
              排序
              <Link
                href={href({ sort: "registered", page: "1" })}
                className={sort === "registered" ? "text-ink underline underline-offset-4" : "hover:text-ink"}
              >
                注册时间
              </Link>
              <Link
                href={href({ sort: "answers", page: "1" })}
                className={sort === "answers" ? "text-ink underline underline-offset-4" : "hover:text-ink"}
              >
                做题数
              </Link>
            </div>
          </div>

          <div className="mt-3 overflow-x-auto border-t border-line">
            <table className="w-full text-left text-[12.5px]">
              <thead className="text-[11px] tracking-wider text-ink-mute">
                <tr className="border-b border-line">
                  <th className="py-2 pr-4 font-normal">用户</th>
                  <th className="py-2 pr-4 font-normal">注册</th>
                  <th className="py-2 pr-4 font-normal">最近活跃</th>
                  <th className="py-2 pr-4 font-normal text-right">做题</th>
                  <th className="py-2 pr-4 font-normal text-right">正确率</th>
                  <th className="py-2 pr-4 font-normal text-right">生词</th>
                  <th className="py-2 pr-4 font-normal text-right">签到</th>
                  <th className="py-2 pr-4 font-normal">状态</th>
                </tr>
              </thead>
              <tbody>
                {pageUsers.map((u) => {
                  const acc = accuracyMap.get(u.id);
                  const accuracy = accuracyOf(acc?.right ?? 0, acc?.total ?? 0);
                  const state = stateOf(u);
                  const last = lastActiveMap.get(u.id) ?? null;
                  return (
                    <tr key={u.id} className="hud-row border-b border-line/60">
                      <td className="py-2.5 pr-4">
                        {/* 详情页入口恢复（2026-12）：后台的职责是「看清每个学生」，
                            只给一行汇总会让「他到底错在哪类题」无处可查。
                            这个页一直存在、一直有 requireAdminPage 守着，
                            此前只是链接被收回，现在接回来。 */}
                        <Link
                          href={`/admin/users/${u.id}`}
                          className="font-mono text-[12px] text-ink underline-offset-2 hover:text-accent hover:underline"
                        >
                          {u.email}
                        </Link>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10.5px] text-ink-mute">
                          {u.name && <span>{u.name}</span>}
                          {u.phone && <span className="font-mono">{maskPhone(u.phone)}</span>}
                          {/* 密码状态：只报「有没有设」，不涉及任何摘要内容。
                              验证码账号显示为「未设密码」，这类账号本来就没有密码，
                              和「设过但忘了」是两件事，不能混成一个灰点。 */}
                          <span
                            className={
                              u.passwordSet
                                ? "rounded-full border border-line px-1.5 py-px"
                                : "rounded-full border border-accent/30 bg-accent-soft px-1.5 py-px text-accent"
                            }
                          >
                            {u.passwordSet ? "已设密码" : "未设密码"}
                          </span>
                          {!isSelf(u.id) && (
                            <ResetPasswordButton userId={u.id} email={u.email} />
                          )}
                          {isSelf(u.id) && (
                            <span className="text-ink-mute" title="自己的密码请走「我的 → 账号安全」">
                              本人账号
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 pr-4 text-ink-mute">{fmt(u.createdAt)}</td>
                      <td className="py-2.5 pr-4">
                        <span className="text-ink-soft">{ago(last)}</span>
                        {last && (
                          <span className="ml-1.5 font-mono text-[10px] text-ink-mute">
                            {new Date(last).toLocaleDateString("zh-CN", { month: "2-digit", day: "2-digit" })}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-4 text-right font-mono text-ink-soft">{u._count.answers}</td>
                      <td className="py-2.5 pr-4 text-right font-mono text-ink-soft">
                        {accuracy === null ? "—" : `${accuracy}%`}
                      </td>
                      <td className="py-2.5 pr-4 text-right font-mono text-ink-soft">{u._count.vocab}</td>
                      <td className="py-2.5 pr-4 text-right font-mono text-ink-soft">{u._count.signIns}</td>
                      <td className="py-2.5 pr-4">
                        <span
                          className={`inline-block rounded-full border px-2 py-0.5 text-[10.5px] ${STATE_STYLE[state]}`}
                        >
                          {STATE_LABEL[state]}
                        </span>
                      </td>
                    </tr>
                  );
                })}
                {pageUsers.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-ink-mute">
                      {q
                        ? `没有匹配「${q}」的用户`
                        : status !== "all"
                          ? `当前没有「${STATUS_TABS.find((t) => t.key === status)?.label}」状态的用户`
                          : "还没有注册用户"}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="mt-4 flex items-center justify-between text-[12px] text-ink-mute">
              <span>
                第 {currentPage} / {totalPages} 页 · 共 {filtered.length} 人
              </span>
              <div className="flex items-center gap-3">
                {currentPage > 1 ? (
                  <Link href={href({ page: String(currentPage - 1) })} className="hover:text-ink">
                    ← 上一页
                  </Link>
                ) : (
                  <span className="opacity-40">← 上一页</span>
                )}
                {currentPage < totalPages ? (
                  <Link href={href({ page: String(currentPage + 1) })} className="hover:text-ink">
                    下一页 →
                  </Link>
                ) : (
                  <span className="opacity-40">下一页 →</span>
                )}
              </div>
            </div>
          )}

          <p className="mt-5 text-[10.5px] leading-relaxed text-ink-mute">
            口径说明：活跃按「窗口内产生过作答 / 签到 / 生词 / 收藏 / 创作」统计。
            站内会话是 JWT，登录不落库，所以没有「登录次数」这一项；用行为代替登录，
            是这里唯一可靠的口径。D7 留存只算注册后 1~7 天的回访，注册当天不计。
          </p>
          </div>
        </section>
      </div>
    </div>
  );
}
