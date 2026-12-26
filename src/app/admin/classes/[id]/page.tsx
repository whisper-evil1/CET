import { Link } from "next-view-transitions";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { AdminHudHeader } from "@/components/admin-hud-header";
import { ANALYTICS_CSS, ANALYTICS_FONTS } from "@/components/admin-analytics-dark";
import { accuracyOf, requireAdminPage } from "@/lib/admin";
import {
  CLASS_RANGE_OPTIONS,
  classAccuracyTone,
  loadClassSnapshot,
  parseClassRange,
  type ClassSnapshot,
} from "@/lib/class-analytics";
import { loadLatestReport, type StoredClassReport } from "@/lib/class-agent";
import { ClassMembers, type MemberItem } from "@/components/class-members";
import { ClassAgentPanel, type StoredReport } from "@/components/class-agent-panel";
import { AbilityRadar } from "@/components/charts/insight-charts";
import { ColumnChart, RankedBars } from "@/components/charts/plot";

export const dynamic = "force-dynamic";

type Search = { range?: string };

function fmt(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** KPI 格：班级页的 5 个核心数字（暗色 HUD 卡片，与「用户数据」页同一套） */
function Kpi({
  label,
  value,
  unit,
  hint,
  tone = "ink",
}: {
  label: string;
  value: string;
  unit?: string;
  hint: string;
  tone?: "ink" | "correct" | "accent" | "wrong";
}) {
  const cls =
    tone === "correct"
      ? "c-green"
      : tone === "accent"
        ? "c-cyan"
        : tone === "wrong"
          ? "c-red"
          : "";
  const color =
    tone === "correct"
      ? "var(--an-green)"
      : tone === "accent"
        ? "var(--an-cyan)"
        : tone === "wrong"
          ? "var(--an-red)"
          : "var(--an-ink)";
  return (
    <div className={`an-panel no-corner an-kpi an-kpi-card ${cls}`}>
      <div className="lb">{label}</div>
      <div className="v" style={{ color }}>
        {value}
        {unit && <small className="ml-1">{unit}</small>}
      </div>
      <div className="hint">{hint}</div>
    </div>
  );
}

export default async function AdminClassDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Search>;
}) {
  const admin = await requireAdminPage();
  const { id } = await params;
  const sp = await searchParams;
  const range = parseClassRange(sp.range);

  const snapshot = await loadClassSnapshot(id, range);
  if (!snapshot) notFound();
  const s: ClassSnapshot = snapshot;

  const [latest, allClassCount] = await Promise.all([
    loadLatestReport(id),
    prisma.classRoom.count(),
  ]);

  const rangeHref = (r: number) => (r === 30 ? `/admin/classes/${id}` : `/admin/classes/${id}?range=${r}`);
  const participation = s.memberCount ? Math.round((s.answeredMembers / s.memberCount) * 100) : 0;
  const accTone = classAccuracyTone(s.accuracy);

  const members: MemberItem[] = s.members.map((m) => ({
    userId: m.userId,
    email: m.email,
    name: m.name,
    joinedAt: m.joinedAt,
    answered: m.answered,
    correct: m.correct,
    accuracy: m.accuracy,
    activeDays: m.activeDays,
    newVocab: m.newVocab,
    lastAt: m.lastAt,
  }));

  // 图表数据
  const trendPoints = s.trend.map((p) => ({
    key: p.day,
    label: p.day.slice(5),
    total: p.answered,
    part: p.correct,
  }));
  const typeRows = s.byType.map((t) => ({
    key: t.type,
    label: t.type,
    value: t.answered,
    hint: `正确率 ${t.accuracy}% · ${t.correct}/${t.answered}`,
    color:
      t.accuracy >= 70
        ? "var(--color-correct)"
        : t.accuracy >= 50
          ? "var(--color-accent)"
          : "var(--color-wrong)",
  }));
  const radarAxes = s.byType.filter((t) => t.answered >= 5).slice(0, 6).map((t) => ({ label: t.type, value: t.accuracy }));

  const latestStored: StoredReport | null = latest
    ? ({
        id: latest.id,
        rangeDays: latest.rangeDays,
        mode: latest.mode,
        model: latest.model,
        createdAt: latest.createdAt,
        report: latest.report,
        trace: latest.trace,
      } as StoredReport)
    : null;

  return (
    <div className="hud-root">
      <style dangerouslySetInnerHTML={{ __html: ANALYTICS_FONTS + ANALYTICS_CSS }} />

      <div className="an-shell">
        <AdminHudHeader active="classes" />

        {/* 页头 */}
        <section className="an-head">
          <div className="left">
            <div className="an-eyebrow">Class Learning</div>
            <h1>
              {s.name}
            </h1>
            <p>
              <Link href="/admin/classes" className="an-inline-link">← 班级学情</Link>
              {" · "}共 {allClassCount} 个班级
              {s.grade && ` · ${s.grade}`}
              {` · ${s.memberCount} 人`}
              {s.note && ` · ${s.note}`}
            </p>
          </div>

          {/* 统计窗口切换 */}
          <div className="right">
            <div className="an-seg" role="tablist" aria-label="统计窗口">
              {CLASS_RANGE_OPTIONS.map((r) => (
                <Link
                  key={r}
                  href={rangeHref(r)}
                  className={r === range ? "on" : ""}
                  role="tab"
                  aria-selected={r === range}
                  title={`切换到近 ${r} 天窗口`}
                >
                  近 {r} 天
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* KPI */}
        <section className="an-row0 an-row5">
          <Kpi
            label="班级人数"
            value={String(s.memberCount)}
            unit="人"
            hint={
              s.memberCount
                ? `窗口内作答 ${s.answeredMembers} 人 · 参与率 ${participation}%`
                : "还没有成员，先在下方添加学生"
            }
            tone={s.memberCount ? "ink" : "accent"}
          />
          <Kpi
            label={`近 ${range} 天作答`}
            value={String(s.answered)}
            unit="题"
            hint={s.answered ? `答对 ${s.correct} 题 · 人均 ${s.avgPerMember} 题` : "窗口内暂无作答"}
          />
          <Kpi
            label="全班正确率"
            value={s.accuracy === null ? "—" : `${s.accuracy}%`}
            hint={
              s.accuracy === null
                ? "没有作答，暂无法计算"
                : s.sufficientSample
                  ? "样本充足，可支撑判断"
                  : `样本 ${s.answered} 题，偏少`
            }
            tone={accTone}
          />
          <Kpi
            label="学习活跃"
            value={String(s.activeDaysInWindow)}
            unit={`/ ${range} 天`}
            hint={`连续 ${s.streakDays} 天 · 人均活跃 ${s.avgActiveDays} 天`}
            tone={s.activeDaysInWindow >= Math.floor(range * 0.5) ? "correct" : "accent"}
          />
          <Kpi
            label="词库待复习"
            value={String(s.dueToday)}
            unit="词"
            hint={`生词 ${s.vocabTotal} 个 · 已掌握 ${s.vocabMastered}`}
            tone={s.dueToday > 0 ? "accent" : "ink"}
          />
        </section>

        {/* 空态引导 */}
        {s.memberCount === 0 && (
          <section className="an-panel mt-3 no-corner">
            <p className="text-[12.5px] leading-relaxed text-ink-soft">
              这个班还没有成员。在下面的「成员列表」里输入学生的<strong className="font-normal">注册邮箱</strong>并点「加入班级」；
              学生之前做过的题、背过的词会自动统计进来，不需要他们重新注册或重新做题。
            </p>
          </section>
        )}

        {/* 图表区：趋势 + 题型 */}
        {s.memberCount > 0 && (
          <section className="mt-3 grid gap-3 lg:grid-cols-[1.55fr_1fr]">
            <div className="an-panel">
              <div className="an-ptitle">
                <h3>近 {range} 天作答走势</h3>
                <div className="tail">共 {s.answered} 题 · 峰值 {s.peakDay} 题/天</div>
              </div>
              {s.answered === 0 ? (
                <p className="mt-4 text-[12px] leading-relaxed text-ink-mute">
                  窗口内还没有作答记录。等学生开始刷题，这里会按天画出全班作答量（深色段 = 答对）。
                </p>
              ) : (
                <div className="mt-2">
                  <ColumnChart
                    points={trendPoints}
                    height={160}
                    barColor="var(--color-accent)"
                    partColor="var(--color-correct)"
                    partLabel="答对"
                    totalLabel="答错"
                    valueFormat={(n) => `${n} 题`}
                  />
                </div>
              )}
            </div>

            <div className="an-panel">
              <div className="an-ptitle">
                <h3>题型分布</h3>
                <div className="tail">{s.byType.length} 类</div>
              </div>
              {s.byType.length === 0 ? (
                <p className="mt-4 text-[12px] leading-relaxed text-ink-mute">还没有作答记录，暂无法分题型统计。</p>
              ) : (
                <div className="mt-2">
                  <RankedBars rows={typeRows} unit="题" compact showPct total={s.answered} />
                </div>
              )}
            </div>
          </section>
        )}

        {/* 能力轮廓 + 分级表现 */}
        {s.memberCount > 0 && s.answered > 0 && (
          <section className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
            <div className="an-panel">
              <div className="an-ptitle">
                <h3>班级能力轮廓</h3>
              </div>
              <p className="-mt-2 text-[11px] leading-relaxed text-ink-mute">
                按题型正确率画轮廓，样本不足 5 题的题型不参与
              </p>
              <div className="mt-2 flex justify-center">
                <AbilityRadar axes={radarAxes} size={250} />
              </div>
            </div>

            <div className="an-panel">
              <div className="an-ptitle">
                <h3>分级与结构</h3>
              </div>
              <div className="mt-2 space-y-4">
                {s.byLevel.length > 0 && (
                  <div>
                    <p className="text-[11px] tracking-[0.1em] text-ink-mute">按试卷级别</p>
                    <ul className="mt-2 space-y-1.5">
                      {s.byLevel.map((l) => (
                        <li key={l.level} className="flex items-center justify-between text-[12px]">
                          <span className="text-ink-soft">
                            {l.level}
                            <span className="ml-2 font-mono text-[10.5px] text-ink-mute">{l.answered} 题</span>
                          </span>
                          <span className="font-mono text-ink">
                            {l.accuracy}%
                            <span className="ml-1.5 text-[10.5px] text-ink-mute">
                              {l.correct}/{l.answered}
                            </span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="border-t border-line-soft pt-3">
                  <p className="text-[11px] tracking-[0.1em] text-ink-mute">参与结构</p>
                  <ul className="mt-2 space-y-1.5 text-[12px]">
                    <li className="flex justify-between">
                      <span className="text-ink-soft">有作答</span>
                      <span className="font-mono text-ink">{s.answeredMembers} 人</span>
                    </li>
                    <li className="flex justify-between">
                      <span className="text-ink-soft">入班后零作答</span>
                      <span className={`font-mono ${s.neverAnsweredMembers > 0 ? "text-accent" : "text-ink"}`}>
                        {s.neverAnsweredMembers} 人
                      </span>
                    </li>
                    <li className="flex justify-between">
                      <span className="text-ink-soft">浅度参与（活跃 &lt; 3 天）</span>
                      <span className={`font-mono ${s.shallowLearners > 0 ? "text-accent" : "text-ink"}`}>
                        {s.shallowLearners} 人
                      </span>
                    </li>
                    <li className="flex justify-between">
                      <span className="text-ink-soft">答过题的人均作答</span>
                      <span className="font-mono text-ink">{s.avgPerAnsweredMember} 题</span>
                    </li>
                  </ul>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Agent 面板 */}
        <div className="mt-3">
          <ClassAgentPanel classId={id} initial={latestStored} rangeDays={range} />
        </div>

        {/* 成员管理 */}
        <section className="mt-3">
          <div className="an-panel">
            <div className="an-ptitle">
              <h3>成员列表</h3>
              <div className="sub">{s.memberCount} 人</div>
              <div className="tail">
                窗口：{fmt(s.generatedAt)} 之前 {range} 天
                {s.sufficientSample ? " · 样本充足" : " · 样本偏少"}
              </div>
            </div>
            <div className="mt-1">
              <ClassMembers classId={id} members={members} rangeDays={range} />
            </div>
          </div>
        </section>

        {/* 口径说明 */}
        <p className="mt-4 border-t border-line pt-3 text-[10.5px] leading-relaxed text-ink-mute">
          口径说明：作答与正确率取窗口内该班成员的全部作答记录；活跃 = 窗口内有作答 / 签到 / 生词 / 收藏 / 创作任一行为；
          「浅度参与」指作答过但活跃不足 3 天；「入班后零作答」指成员窗口内与历史上都没有作答。
          全班数字与 AI 报告里的数字来自同一份快照，报告生成后不会随数据变化而改写。
        </p>
      </div>
    </div>
  );
}
