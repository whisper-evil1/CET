import { Link } from "next-view-transitions";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  BookOpen,
  CalendarCheck,
  Database,
  Download,
  FileText,
  Gauge,
  GraduationCap,
  Info,
  Layers,
  ListChecks,
  PenLine,
  SlidersHorizontal,
  Target,
  TrendingUp,
  UserPlus,
  Users,
} from "lucide-react";
import { requireAdminPage } from "@/lib/admin";
import { parseRange, RANGE_OPTIONS, STATE_LABEL, type UserState } from "@/lib/admin-stats";
import { loadPlatformSnapshot } from "@/lib/platform-analytics";
import { loadLatestPlatformReport } from "@/lib/platform-agent";
import {
  ANALYTICS_CSS,
  ANALYTICS_FONTS,
} from "@/components/admin-analytics-dark";
import { AdminAnalyticsAiPanel, type StoredPlatformReport } from "@/components/admin-analytics-ai-panel";
import { AdminHudHeader } from "@/components/admin-hud-header";

/**
 * 管理后台 · 数据分析（平台级 HUD 大屏，暗色）。
 *
 * 三个硬约束（与现有后台其他页面一致）：
 *   1. 服务端直出、零客户端图表 JS：几何尺寸走内联 style / SVG 属性，
 *      不依赖 Tailwind 类（微信 / 老内核不认 Tailwind v4 @layer）。
 *   2. 颜色只用 CSS 变量（--an-*），不写死色值。
 *   3. 不画假数据：样本不足就写「样本不足（n=…）」，空数据给空态。
 *
 * 唯一的客户端组件是 AI 分析面板（AdminAnalyticsAiPanel）——因为它要发 POST / 走 SSE。
 * 图标走 lucide-react（内联 SVG，不产生额外请求；服务端组件里也能直接渲染）。
 */

export const dynamic = "force-dynamic";
export const metadata = { title: "数据分析 · 阅栈 AI" };

type Search = Record<string, string | string[] | undefined>;

const pct = (part: number, whole: number): number => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);
const ICON_STROKE = 1.7;

/* ---------- 小图形（纯 SVG，无 JS） ---------- */

/** 带刻度的环形仪表：value 0~100，center 显示值，caption 下方说明 */
function Ring({
  value,
  size = 196,
  thickness = 14,
  color = "var(--an-cyan)",
  center,
  caption,
  track = "rgba(120,170,220,.13)",
}: {
  value: number;
  size?: number;
  thickness?: number;
  color?: string;
  center: React.ReactNode;
  caption?: string;
  track?: string;
}) {
  const r = (size - thickness) / 2 - 2;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, value));
  const offset = c * (1 - clamped / 100);
  return (
    <div className="ringwrap" style={{ position: "relative", width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} style={{ width: size, height: size, display: "block" }} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={thickness} />
        <g stroke="rgba(120,170,220,.32)" strokeWidth="1.5">
          <line x1={size / 2} y1={1} x2={size / 2} y2={9} />
          <line x1={size - 1} y1={size / 2} x2={size - 9} y2={size / 2} />
          <line x1={size / 2} y1={size - 1} x2={size / 2} y2={size - 9} />
          <line x1={1} y1={size / 2} x2={9} y2={size / 2} />
        </g>
        {/* 进度弧：入场时从 0 扫到当前值（CSS 变量 + .an-ring-anim） */}
        <circle
          className="an-ring-anim an-ring-glow"
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={thickness}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ "--an-c": c, "--an-o": offset, filter: "drop-shadow(0 0 7px rgba(63,224,208,.45))" } as React.CSSProperties}
        />
        {/* 端点光点：弧末端的呼吸点，让「指针停在哪」一眼可见 */}
        {clamped > 0.5 && (
          <circle
            className="an-ring-tip"
            cx={size / 2}
            cy={size / 2 - r}
            r={3.2}
            fill={color}
            transform={`rotate(${(clamped / 100) * 360} ${size / 2} ${size / 2})`}
          />
        )}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r - thickness + 2}
          fill="none"
          stroke="rgba(78,168,255,.18)"
          strokeWidth="1"
          strokeDasharray="2 6"
        />
      </svg>
      <div className="center" style={{ position: "absolute", inset: 0 }}>
        {center}
        {caption && <div className="t">{caption}</div>}
      </div>
    </div>
  );
}

/** 迷你环：无文字中心，只画弧。value 0~1 直接决定弧长（人均最大值做满环） */
function MiniRing({ ratio, color, delayMs = 0 }: { ratio: number; color: string; delayMs?: number }) {
  const r = 30;
  const c = 2 * Math.PI * r;
  const clamp = Math.max(0, Math.min(1, ratio));
  return (
    <svg viewBox="0 0 74 74" aria-hidden="true">
      <circle cx="37" cy="37" r={r} fill="none" stroke="rgba(120,170,220,.13)" strokeWidth="8" />
      <circle
        className="an-ring-anim"
        cx="37"
        cy="37"
        r={r}
        fill="none"
        stroke={color}
        strokeWidth="8"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - clamp)}
        transform="rotate(-90 37 37)"
        style={{ "--an-c": c, "--an-o": c * (1 - clamp), animationDelay: `${delayMs}ms` } as React.CSSProperties}
      />
    </svg>
  );
}

/** 趋势：柱=每日新增注册，竖线+点=每日活跃。稀疏数据不做平滑插值，缺日留空 */
function TrendSvg({ series, rangeDays }: { series: { day: string; registered: number; active: number }[]; rangeDays: number }) {
  const W = 720;
  const H = 190;
  const left = 40;
  const right = W - 8;
  const top = 24;
  const bottom = 164;
  const n = series.length;
  const step = (right - left) / Math.max(1, n - 1);
  const cx = (i: number) => left + i * step;
  const maxV = Math.max(1, ...series.map((d) => Math.max(d.registered, d.active)));
  const yOf = (v: number) => bottom - (v / maxV) * (bottom - top);
  const activeIdx = series.map((d, i) => (d.active > 0 ? i : -1)).filter((i) => i >= 0);
  const regIdx = series.map((d, i) => (d.registered > 0 ? i : -1)).filter((i) => i >= 0);
  const xLabels = [0, Math.round((n - 1) / 4), Math.round((n - 1) / 2), Math.round(((n - 1) * 3) / 4), n - 1];

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }} role="img"
      aria-label={`近 ${rangeDays} 天新增注册与活跃趋势`}>
      <defs>
        {/* 柱体纵向渐变：底部透明 → 顶部亮蓝，柱根不再「齐刷刷」截断 */}
        <linearGradient id="an-bar-g" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#96c4f0" stopOpacity=".82" />
          <stop offset="100%" stopColor="#4ea8ff" stopOpacity=".30" />
        </linearGradient>
        <linearGradient id="an-act-g" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#4ea8ff" stopOpacity=".42" />
          <stop offset="100%" stopColor="#4ea8ff" stopOpacity=".06" />
        </linearGradient>
        <radialGradient id="an-dot-g" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#9ad2ff" />
          <stop offset="100%" stopColor="#4ea8ff" />
        </radialGradient>
      </defs>
      <g stroke="rgba(78,140,190,.14)" strokeWidth="1">
        <line x1={left} y1={top} x2={right} y2={top} />
        <line x1={left} y1={bottom} x2={right} y2={bottom} />
      </g>
      {/* 网格：中间两条淡线，读高度有个参照 */}
      <g stroke="rgba(78,140,190,.09)" strokeWidth="1">
        <line x1={left} y1={(top + bottom) / 2} x2={right} y2={(top + bottom) / 2} />
        <line x1={left} y1={top + (bottom - top) * 0.25} x2={right} y2={top + (bottom - top) * 0.25} strokeDasharray="2 5" />
      </g>
      <g fill="#4a6076" fontFamily="Rajdhani" fontSize="11" textAnchor="end">
        <text x={left - 8} y={top + 4}>{maxV}</text>
        <text x={left - 8} y={(top + bottom) / 2 + 4}>{maxV / 2}</text>
        <text x={left - 8} y={bottom + 4}>0</text>
      </g>
      {/* 活跃竖线 + 圆点（每点带原生 title，悬浮可见日期与人数） */}
      {activeIdx.map((i, k) => (
        <g key={`a-${i}`} className="an-tv an-tv-act" style={{ animationDelay: `${Math.min(k * 45, 420)}ms` }}>
          <title>{`${series[i].day} · 活跃 ${series[i].active} 人${series[i].registered > 0 ? ` · 注册 ${series[i].registered} 人` : ""}`}</title>
          <rect x={cx(i) - 3} y={yOf(series[i].active)} width="6" height={bottom - yOf(series[i].active)} rx="3" fill="url(#an-act-g)" />
          <circle cx={cx(i)} cy={yOf(series[i].active)} r="4.6" fill="rgba(78,168,255,.22)" className="an-tv-halo" />
          <circle cx={cx(i)} cy={yOf(series[i].active)} r="3.2" fill="url(#an-dot-g)" />
        </g>
      ))}
      {/* 注册柱：宽一些、亮一些，叠在活跃竖线之上 */}
      {regIdx.map((i, k) => (
        <g key={`r-${i}`} className="an-tv an-tv-bar" style={{ animationDelay: `${Math.min(k * 60, 420)}ms` }}>
          <title>{`${series[i].day} · 新增注册 ${series[i].registered} 人${series[i].active > 0 ? ` · 活跃 ${series[i].active} 人` : ""}`}</title>
          <rect x={cx(i) - 5} y={yOf(series[i].registered)} width="10" height={bottom - yOf(series[i].registered)} rx="2" fill="url(#an-bar-g)" />
        </g>
      ))}
      <g fill="#4a6076" fontFamily="Rajdhani" fontSize="10.5" textAnchor="middle">
        {xLabels.map((i, k) => (
          <text key={k} x={cx(i)} y={H - 8}>
            {series[i]?.day.slice(5) ?? ""}
          </text>
        ))}
      </g>
      <g fontFamily="Rajdhani" fontSize="10.5">
        <text x={left} y={16} fill="#6e88a3">● 活跃日（{activeIdx.length} 天）</text>
        <text x={left + 118} y={16} fill="#8fb4d8">▮ 新增注册（{regIdx.length} 天）</text>
      </g>
    </svg>
  );
}

/* ---------- 页面 ---------- */

export default async function AdminAnalyticsPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const range = parseRange(typeof sp.range === "string" ? sp.range : undefined);

  const [snap, latest] = await Promise.all([loadPlatformSnapshot(range), loadLatestPlatformReport()]);
  const thin = snap.thinData;

  const accNow = snap.answers.accuracyAll;
  const activeDays = snap.series.filter((d) => d.active > 0).length;
  const regDays = snap.series.filter((d) => d.registered > 0).length;
  const accTone = accNow === null ? "var(--an-mute)" : accNow >= 65 ? "var(--an-green)" : accNow >= 45 ? "var(--an-cyan)" : "var(--an-amber)";
  const states: { key: UserState; label: string }[] = [
    { key: "active", label: STATE_LABEL.active },
    { key: "dormant", label: STATE_LABEL.dormant },
    { key: "churned", label: STATE_LABEL.churned },
    { key: "never", label: STATE_LABEL.never },
  ];

  // 结论条：全部由真实数字拼出，不做模型推断（规则结论）。
  // 图标与 tone 对应：ok=Target(命中)、warn=AlertTriangle、info=Info
  const insights: { tone: "ok" | "warn" | "info"; tag: string; text: React.ReactNode }[] = [];
  const TONE_ICON = { ok: Target, warn: AlertTriangle, info: Info };

  insights.push({
    tone: snap.question.top3Share >= 60 ? "ok" : "info",
    tag: "结构",
    text: (
      <>
        题库 {snap.question.total} 题覆盖 {snap.question.typeCount} 类题型，细节 / 推断 / 词义三类合计占{" "}
        <b>{snap.question.top3Share}%</b>，与四级阅读常见分布基本一致。
      </>
    ),
  });
  if (snap.users.activeInRange === 0) {
    insights.push({
      tone: "warn",
      tag: "促活",
      text: (
        <>
          近 {snap.rangeDays} 天活跃 <b>0</b> 人（注册 {snap.users.total} 人），窗口内没有任何可分析的作答行为 —— 第一步不是优化内容，而是把人拉回来。
        </>
      ),
    });
  } else {
    insights.push({
      tone: snap.users.activeRate < 30 ? "warn" : "ok",
      tag: "促活",
      text: (
        <>
          近 {snap.rangeDays} 天活跃 <b>{snap.users.activeInRange}</b> 人，活跃率 <b>{snap.users.activeRate}%</b>
          {thin ? "；样本偏少，比例仅供参考。" : "。"}
        </>
      ),
    });
  }
  insights.push(
    snap.classes.count === 0
      ? {
          tone: "info",
          tag: "结构",
          text: (
            <>
              尚未建立班级 —— 先到 <Link href="/admin/classes" className="an-inline-link">班级学情</Link>{" "}
              建班并加入注册邮箱，平台分析才会有可对比的班级维度。
            </>
          ),
        }
      : {
          tone: "info",
          tag: "结构",
          text: (
            <>
              已建班级 <b>{snap.classes.count}</b> 个、成员 <b>{snap.classes.members}</b> 人，班级维度的数据已可用。
            </>
          ),
        },
  );

  const initial: StoredPlatformReport | null = latest
    ? {
        id: latest.id,
        rangeDays: latest.rangeDays,
        mode: latest.mode,
        model: latest.model,
        createdAt: latest.createdAt,
        report: latest.report,
        trace: latest.trace,
      }
    : null;

  const KPIS = [
    { lb: "注册用户", v: snap.users.total, unit: "人", hint: "全站累计", cls: "c-cyan", icon: Users, accent: "var(--an-cyan)" },
    { lb: `近 ${range} 天新增`, v: snap.users.newInRange, unit: "人", hint: `上期 ${snap.users.prevNew} 人`, cls: "c-blue", icon: UserPlus, accent: "var(--an-blue)" },
    { lb: "近 7 天活跃", v: snap.users.active7, unit: "人", hint: `近 30 天 ${snap.users.active30} 人`, cls: "", icon: Activity, accent: snap.users.active7 > 0 ? "var(--an-green)" : "var(--an-mute)" },
    { lb: "窗口作答", v: snap.answers.inRange, unit: "题", hint: `累计 ${snap.answers.total} 题`, cls: "c-amber", icon: PenLine, accent: "var(--an-amber)" },
    { lb: "题库总量", v: snap.question.total, unit: "题", hint: `${snap.question.typeCount} 个题型`, cls: "c-cyan", icon: Database, accent: "var(--an-cyan)" },
    { lb: "试卷总量", v: snap.papers.total, unit: "套", hint: `CET4 ${snap.papers.cet4} / CET6 ${snap.papers.cet6}`, cls: "c-blue", icon: FileText, accent: "var(--an-blue)" },
  ];

  const MINIS = [
    { label: "签到", val: snap.perUser.signIn, total: snap.behaviors.signIn, color: "var(--an-cyan)", unit: "次", max: 5, icon: CalendarCheck },
    { label: "生词", val: snap.perUser.vocab, total: snap.behaviors.vocab, color: "var(--an-blue)", unit: "词", max: 60, icon: BookOpen },
    { label: "收藏", val: snap.perUser.favorite, total: snap.behaviors.favorite, color: "var(--an-amber)", unit: "条", max: 10, icon: ListChecks },
    { label: "创作", val: snap.perUser.creation, total: snap.behaviors.creation, color: "var(--an-green)", unit: "篇", max: 6, icon: PenLine },
  ];

  return (
    <div className="analytics-root">
      <style dangerouslySetInnerHTML={{ __html: ANALYTICS_FONTS + ANALYTICS_CSS }} />

      <div className="an-shell">
        <AdminHudHeader active="analytics" />

        {/* 页头 */}
        <section className="an-head">
          <div className="left">
            <div className="an-eyebrow">Platform Analytics</div>
            <h1>数据分析</h1>
            <p>
              全站学习行为与资源结构的统一视角 · 口径与「用户数据」页共用 admin-stats.ts · 每格数字均可追溯到一条查询
            </p>
          </div>
          <div className="right">
            <div className="an-seg" role="tablist" aria-label="统计窗口">
              {RANGE_OPTIONS.map((d) => (
                <Link key={d} href={`/admin/analytics?range=${d}`} className={d === range ? "on" : ""} role="tab"
                  aria-selected={d === range} aria-current={d === range ? "page" : undefined} title={`切换到近 ${d} 天窗口`}>
                  近 {d} 天
                </Link>
              ))}
            </div>
            <Link className="an-linkbtn" href="/api/admin/export?type=users" title="导出注册用户明细为 CSV">
              <Download size={13} strokeWidth={ICON_STROKE} aria-hidden="true" />
              导出用户 CSV
              <ArrowRight size={12} strokeWidth={2} className="ar" aria-hidden="true" />
            </Link>
          </div>
        </section>

        {/* 第一带：6 KPI */}
        <div className="an-row0">
          {KPIS.map((k, i) => {
            const Icon = k.icon;
            return (
              <div className={`an-panel no-corner an-kpi an-kpi-card${k.cls ? " " + k.cls : ""}`} key={k.lb}
                style={{ "--an-k": k.accent, animationDelay: `${i * 50}ms` } as React.CSSProperties}
                title={`${k.lb}：${k.v} ${k.unit}（${k.hint}）`}>
                <div className="lb">
                  <span className="an-kic" aria-hidden="true"><Icon size={14} strokeWidth={ICON_STROKE} /></span>
                  {k.lb}
                </div>
                <div className="v" style={k.lb === "近 7 天活跃" ? { color: k.accent } : undefined}>
                  {k.v}
                  <small>{k.unit}</small>
                </div>
                <div className="hint">
                  {k.lb === `近 ${range} 天新增` && (
                    <TrendingUp size={10} strokeWidth={2} aria-hidden="true" style={{ marginRight: 4, verticalAlign: "-1px", color: snap.users.newInRange >= snap.users.prevNew ? "var(--an-green)" : "var(--an-amber)" }} />
                  )}
                  {k.hint}
                </div>
              </div>
            );
          })}
        </div>

        {/* 第二带：核心环 + 趋势 + 试卷级别 */}
        <div className="an-row1">
          <div className="an-panel">
            <div className="an-ptitle">
              <h3><Target size={15} strokeWidth={ICON_STROKE} className="an-hic" aria-hidden="true" />全站正确率</h3>
              <span className="sub">累计作答口径</span>
            </div>
            <div className="an-core">
              {accNow === null ? (
                <div className="an-empty" style={{ padding: "40px 10px" }}>
                  <b>暂无作答</b>
                  还没有任何作答记录，无法计算正确率。
                </div>
              ) : (
                <Ring
                  value={accNow}
                  color={accTone}
                  center={
                    <>
                      <div className="lv">Accuracy</div>
                      <div className="n" style={{ fontSize: 44 }}>
                        {accNow}<em style={{ color: accTone }}>%</em>
                      </div>
                    </>
                  }
                  caption={`累计 ${snap.answers.total} 题 · 答对 ${Math.round((accNow / 100) * snap.answers.total)} 题`}
                />
              )}
              {accNow !== null && (
                <div className="legend">
                  <span title="累计答对题数 ÷ 累计作答题数（与上方大环同一口径）"><i style={{ background: accTone }} />答对 <b>{Math.round((accNow / 100) * snap.answers.total)}</b></span>
                  <span title="累计作答题数 − 答对题数"><i style={{ background: "rgba(120,170,220,.35)" }} />答错 <b>{snap.answers.total - Math.round((accNow / 100) * snap.answers.total)}</b></span>
                  <span title={`近 ${snap.rangeDays} 天窗口内的正确率`}><i style={{ background: "#4ea8ff" }} />窗口正确率 <b>{snap.answers.accuracyInRange ?? "—"}%</b></span>
                </div>
              )}
            </div>
            {thin && accNow !== null && (
              <div style={{ marginTop: 10 }}>
                <div className="an-sparse">
                  <AlertTriangle size={12} strokeWidth={ICON_STROKE} aria-hidden="true" style={{ flex: "none", marginTop: 2 }} />
                  <span><b>样本不足</b> 累计作答仅 {snap.answers.total} 题，正确率 {accNow}% 只代表当前有限的用户样本，不构成趋势结论。</span>
                </div>
              </div>
            )}
          </div>

          <div className="an-panel">
            <div className="an-ptitle">
              <h3><Activity size={15} strokeWidth={ICON_STROKE} className="an-hic" aria-hidden="true" />近 {range} 天走势</h3>
              <span className="sub">柱 = 每日新增注册 · 竖线 + 点 = 每日活跃</span>
              <span className="tail">窗口内注册 <b>{snap.users.newInRange}</b> 人</span>
            </div>
            <TrendSvg series={snap.series} rangeDays={range} />
            <div className="an-sparse" style={{ marginTop: 8 }}>
              <AlertTriangle size={12} strokeWidth={ICON_STROKE} aria-hidden="true" style={{ flex: "none", marginTop: 2 }} />
              <span><b>稀疏</b> 窗口内 {activeDays} 天有活跃、{regDays} 天有注册。不画平滑插值，缺日留空 —— 每一格空白都是事实。</span>
            </div>
          </div>

          <div className="an-panel">
            <div className="an-ptitle">
              <h3><Layers size={15} strokeWidth={ICON_STROKE} className="an-hic" aria-hidden="true" />试卷级别</h3>
              <span className="sub">当前资源结构</span>
            </div>
            <div className="an-dual">
              <div className="row" title={`CET4 试卷 ${snap.papers.cet4} 套，占全部 ${snap.papers.total} 套的 ${pct(snap.papers.cet4, snap.papers.total)}%`}>
                <span className="k">CET 4</span>
                <span className="bar"><i className="c4 an-bar-grow" style={{ width: `${pct(snap.papers.cet4, snap.papers.total)}%`, animationDelay: "120ms" }} /></span>
                <span className="n">{snap.papers.cet4}<small>套</small></span>
              </div>
              <div className="row" title={`CET6 试卷 ${snap.papers.cet6} 套，占全部 ${snap.papers.total} 套的 ${pct(snap.papers.cet6, snap.papers.total)}%`}>
                <span className="k">CET 6</span>
                <span className="bar"><i className="c6 an-bar-grow" style={{ width: `${pct(snap.papers.cet6, snap.papers.total)}%`, animationDelay: "200ms" }} /></span>
                <span className="n">{snap.papers.cet6}<small>套</small></span>
              </div>
            </div>
            <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid rgba(78,140,190,.14)" }}>
              <div className="an-kpi-grid">
                <div className="an-kpi">
                  <div className="lb">合计</div>
                  <div className="v" style={{ fontSize: 26 }}>{snap.papers.total}<small>套</small></div>
                </div>
                <div className="an-kpi">
                  <div className="lb">级别配比</div>
                  <div className="v" style={{ fontSize: 26 }}>
                    {snap.papers.cet6 === 0 ? "—" : `1:${(snap.papers.cet6 / Math.max(1, snap.papers.cet4)).toFixed(1)}`}
                  </div>
                </div>
              </div>
            </div>
            <div className="an-sparse blue" style={{ marginTop: 10 }}>
              <Info size={12} strokeWidth={ICON_STROKE} aria-hidden="true" style={{ flex: "none", marginTop: 2 }} />
              <span><b>结构</b> 四级 / 六级{snap.papers.cet4 === snap.papers.cet6 ? "各占一半，资源侧无倾斜。" : "配比不均，需关注薄弱级别。"}</span>
            </div>
          </div>
        </div>

        {/* 第三带：题型结构 + 学习行为 */}
        <div className="an-row2">
          <div className="an-panel">
            <div className="an-ptitle">
              <h3><BarChart3 size={15} strokeWidth={ICON_STROKE} className="an-hic" aria-hidden="true" />题型结构 · TOP 10</h3>
              <span className="sub">题库 {snap.question.total} 题 · {snap.question.typeCount} 类题型</span>
              <span className="tail">头部三类占 <b>{snap.question.top3Share}%</b></span>
            </div>
            <div className="an-tlist">
              {snap.question.top.map((t, i) => (
                <div className="an-trow" key={t.type} title={`${t.type}：${t.count} 题，占题库 ${t.share}%`}>
                  <span className="t">{t.type}</span>
                  <span className="bar">
                    <i className="an-bar-grow" style={{ width: `${snap.question.top[0].count > 0 ? (t.count / snap.question.top[0].count) * 100 : 0}%`, animationDelay: `${Math.min(i * 45, 320)}ms` }} />
                  </span>
                  <span className="n">{t.count}</span>
                  <span className="p">{t.share}%</span>
                </div>
              ))}
            </div>
            <div style={{ marginTop: 10, fontSize: 10.5, color: "var(--an-dim)", lineHeight: 1.7 }}>
              长尾 {snap.question.typeCount - snap.question.top.length} 类合计{" "}
              <b style={{ fontFamily: "var(--an-num)", color: "var(--an-mute)" }}>
                {snap.question.tailCount} 题（{snap.question.tailShare}%）
              </b>
            </div>
          </div>

          <div className="an-panel">
            <div className="an-ptitle">
              <h3><Gauge size={15} strokeWidth={ICON_STROKE} className="an-hic" aria-hidden="true" />学习行为 · 人均</h3>
              <span className="sub">全站累计 ÷ {snap.users.total} 名用户</span>
              <span className="tail">口径 <b>人均</b></span>
            </div>
            <div className="an-minis">
              {MINIS.map((m, i) => {
                const Icon = m.icon;
                return (
                  <div className="an-mini" key={m.label} title={`${m.label}：人均 ${m.val === null ? "—" : m.val} ${m.unit}（全站累计 ${m.total} ${m.unit} ÷ ${snap.users.total} 人）`}>
                    <div className="an-mini-ring">
                      <MiniRing ratio={m.val === null ? 0 : Math.min(1, m.val / m.max)} color={m.color} delayMs={i * 90} />
                      <span className="an-mini-ic" style={{ color: m.color }} aria-hidden="true"><Icon size={13} strokeWidth={ICON_STROKE} /></span>
                    </div>
                    <div className="n">{m.val === null ? "—" : m.val}</div>
                    <div className="t">{m.label}</div>
                    <div className="per">累计 {m.total} {m.unit}</div>
                  </div>
                );
              })}
            </div>
            <div style={{ marginTop: 10, display: "flex", gap: 8, flexWrap: "wrap" }}>
              <span className="an-chip" style={{ height: 24, fontSize: 10.5, padding: "0 9px" }} title="D7 留存：注册后第 7 天仍活跃的用户占比">
                <CalendarCheck size={12} strokeWidth={ICON_STROKE} aria-hidden="true" style={{ color: "var(--an-cyan)" }} />
                D7 留存 <b>{snap.retention.rate === null ? "—" : `${snap.retention.rate}%`}</b>
              </span>
              <span className="an-chip" style={{ height: 24, fontSize: 10.5, padding: "0 9px", borderColor: "rgba(255,162,75,.4)", color: "var(--an-amber)" }} title="留存队列的样本量：分母过小则比例仅供参考">
                <Users size={12} strokeWidth={ICON_STROKE} aria-hidden="true" />
                队列 n={snap.retention.cohort}{thin ? " · 样本不足" : ""}
              </span>
            </div>
            <div className="an-sparse" style={{ marginTop: 10 }}>
              <Info size={12} strokeWidth={ICON_STROKE} aria-hidden="true" style={{ flex: "none", marginTop: 2 }} />
              <span><b>说明</b> 样本为 {snap.users.total} 名用户，人均值波动大；不做百分比仪表（分母过小），改用绝对数 ÷ 人数；四个小环以「人均相对基准」填充。</span>
            </div>
          </div>
        </div>

        {/* 第四带：班级学情 + 口径 */}
        <div className="an-row3">
          <div className="an-panel no-corner" style={{ gridColumn: "span 2" }}>
            <div className="an-ptitle">
              <h3><GraduationCap size={15} strokeWidth={ICON_STROKE} className="an-hic" aria-hidden="true" />班级学情</h3>
              <span className="sub">已建班级 · 成员 · 最近分析</span>
              <span className="tail">
                <Link href="/admin/classes" className="an-inline-link">前往班级学情 <ArrowRight size={11} strokeWidth={2} style={{ verticalAlign: "-1px" }} /></Link>
              </span>
            </div>
            {snap.classes.count === 0 ? (
              <div className="an-empty">
                <b>还没有班级</b>
                在「班级学情」里新建一个班级、把注册邮箱加进去，这里会出现班级的正确率、活跃与 Agent 诊断摘要。
              </div>
            ) : (
              <div className="an-empty" style={{ color: "var(--an-soft)" }}>
                <b>已有 {snap.classes.count} 个班级 · {snap.classes.members} 名成员 · {snap.classes.reports} 份分析报告</b>
                班级层面的正确率、活跃与 Agent 诊断，请到「班级学情」查看详情。
              </div>
            )}
          </div>
          <div className="an-panel no-corner">
            <div className="an-ptitle">
              <h3><SlidersHorizontal size={15} strokeWidth={ICON_STROKE} className="an-hic" aria-hidden="true" />口径说明</h3>
            </div>
            <div style={{ fontSize: 11, color: "var(--an-mute)", lineHeight: 1.9 }}>
              <div><b style={{ color: "var(--an-soft)" }}>· 活跃</b> = 窗口内产生过作答 / 签到 / 新增生词 / 收藏 / 创作之一</div>
              <div><b style={{ color: "var(--an-soft)" }}>· 正确率</b> = 答对题数 ÷ 累计作答题数</div>
              <div><b style={{ color: "var(--an-soft)" }}>· 人均</b> = 全站累计 ÷ 注册用户数（{snap.users.total}）</div>
              <div><b style={{ color: "var(--an-soft)" }}>· 时间窗</b> 与顶部「近 7 / 30 / 90 天」联动</div>
              <div><b style={{ color: "var(--an-soft)" }}>· 状态</b> {states.map((s) => `${s.label} ${snap.states[s.key]}`).join(" · ")}</div>
            </div>
          </div>
        </div>

        {/* 结论条 */}
        <div className="an-panel no-corner an-row4" style={{ padding: 0 }}>
          <div className="an-insights">
            {insights.map((ins, i) => {
              const TIcon = TONE_ICON[ins.tone];
              return (
                <div className="an-insight" key={i}>
                  <span className={`tag ${ins.tone}`} title={{ ok: "结构正常", warn: "需要关注", info: "背景信息" }[ins.tone]}>
                    <TIcon size={10} strokeWidth={2.2} aria-hidden="true" />
                    {ins.tag}
                  </span>
                  <span>{ins.text}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* AI 分析 · 决策 · 建议（唯一客户端组件） */}
        <AdminAnalyticsAiPanel initial={initial} rangeDays={range} />

        <footer className="an-foot">
          <b>数据来源</b> platform-analytics.ts（窗口 {range} 天 · 生成于 {snap.generatedAt.slice(0, 16).replace("T", " ")}）· 所有数字来自本地 dev.db 的真实查询，
          不画假数据；样本不足已在对应模块标注。<b>AI 分析</b> 由平台 Agent 工作流产出（{latest ? (latest.mode === "agent" ? "AI 诊断" : "规则引擎") : "尚未运行"}），
          模型不可用时自动降级为规则引擎并如实标注。{thin && "当前样本偏少，比例类结论仅供参考。"}
        </footer>
      </div>
    </div>
  );
}
