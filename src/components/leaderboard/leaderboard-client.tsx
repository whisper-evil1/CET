"use client";

import { useMemo, useState } from "react";
import { IconMedal } from "@/components/icons";
import useSWR from "swr";
import { swrFetcher } from "@/lib/api-client";
import type { CheckinData, LeaderboardEntry } from "@/lib/types";
import { CalendarHeat, CompareBars, Histogram } from "@/components/charts/plot";

type Level = "CET4" | "CET6";
type Period = "week" | "month";

type LeaderboardInsight = {
  total: number;
  top: number;
  avg: number;
  median: number;
  bins: { key: string; label: string; count: number; mine: boolean }[];
  percentile: number | null;
  gapToUp: number | null;
  avgAccuracy: number;
  avgCheckin: number;
  activeUsers: number;
};

type LeaderboardPayload = {
  list: LeaderboardEntry[];
  me: (LeaderboardEntry & { rank: number | null }) | null;
  insight?: LeaderboardInsight;
};

/** 奖牌名次。渲染交给自绘的 IconMedal —— 原先的 🥇🥈🥉 跨系统字形不一，
    在 Linux 容器里还可能整块缺字，而前三名是最需要一眼看清的位置。 */
const MEDAL_RANK = [1, 2, 3] as const;

export function LeaderboardClient() {
  const [level, setLevel] = useState<Level>("CET4");
  const [period, setPeriod] = useState<Period>("week");

  const { data, isLoading } = useSWR<LeaderboardPayload>(
    `/api/leaderboard?level=${level}&period=${period}`,
    swrFetcher,
  );
  const { data: checkin } = useSWR<CheckinData>("/api/checkin", swrFetcher);

  const list = data?.list ?? [];
  const me = data?.me ?? null;
  const insight = data?.insight;

  return (
    <div className="space-y-5">
      {/* 切换条 */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-full border border-line bg-paper p-1">
          {(["CET4", "CET6"] as Level[]).map((lv) => (
            <button
              key={lv}
              onClick={() => setLevel(lv)}
              className={`min-h-11 rounded-full px-4 py-1.5 text-[13px] transition-colors ${
                level === lv ? "bg-ink text-paper" : "text-ink-soft hover:text-ink"
              }`}
            >
              {lv === "CET4" ? "四级" : "六级"}
            </button>
          ))}
        </div>
        <div className="flex rounded-full border border-line bg-paper p-1">
          {(["week", "month"] as Period[]).map((p) => (
            <button
              key={p}
              onClick={() => setPeriod(p)}
              className={`min-h-11 rounded-full px-4 py-1.5 text-[13px] transition-colors ${
                period === p ? "bg-ink text-paper" : "text-ink-soft hover:text-ink"
              }`}
            >
              {p === "week" ? "周榜" : "月榜"}
            </button>
          ))}
        </div>
        <span className="ml-auto text-[10.5px] leading-relaxed text-ink-mute">
          积分 = 答题×2 + 答对×3 + 打卡×10 + 生词×1
        </span>
      </div>

      {/*
        分布概览：分位 + 直方图 + 与榜首对比。
        total === 0 时不能整块消失 —— 那样页面会突然塌成一张空榜单，
        看起来像功能坏了。保留卡片骨架并说明「为什么还没有分布」。
      */}
      {insight && insight.total === 0 && (
        <section className="glass-card p-5">
          <h2 className="font-serif text-[16px] text-ink">积分分布</h2>
          <p className="mt-1 text-[11px] text-ink-mute">
            {period === "week" ? "本周" : "本月"}还没有人上榜，所以还没有分布可看
          </p>
          <div className="mt-4 rounded-[10px] border border-dashed border-line-soft bg-paper px-4 py-6 text-center">
            <p className="text-[12.5px] text-ink-soft">
              {level === "CET4" ? "四级" : "六级"}答题满 5 题即可上榜，积分 =
              答题×2 + 答对×3 + 打卡×10 + 生词×1
            </p>
            <p className="mt-1.5 text-[10.5px] text-ink-mute">
              有 2 人以上时，这里会画出分数直方图、中位数与你的分位
            </p>
          </div>
        </section>
      )}

      {insight && insight.total > 0 && (
        <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,300px)]">
          <div className="glass-card p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="font-serif text-[16px] text-ink">积分分布</h2>
                <p className="mt-1 text-[11px] text-ink-mute">
                  横轴是积分区间，纵轴是人数；描边那一档是你所在的分数段
                </p>
              </div>
              <div className="flex gap-4 text-right">
                <div>
                  <p className="font-serif text-[18px] leading-none text-ink">{insight.top}</p>
                  <p className="mt-1 text-[10px] text-ink-mute">最高</p>
                </div>
                <div>
                  <p className="font-serif text-[18px] leading-none text-ink">{insight.median}</p>
                  <p className="mt-1 text-[10px] text-ink-mute">中位</p>
                </div>
                <div>
                  <p className="font-serif text-[18px] leading-none text-ink">{insight.avg}</p>
                  <p className="mt-1 text-[10px] text-ink-mute">均值</p>
                </div>
              </div>
            </div>
            <div className="mt-5">
              <Histogram bins={insight.bins} height={124} />
            </div>
            <p className="mt-3 text-[10.5px] text-ink-mute">
              共 {insight.total} 人参与{period === "week" ? "本周" : "本月"}排行，其中{" "}
              {insight.activeUsers} 人有实际作答
            </p>
          </div>

          <div className="glass-card p-5">
            <h2 className="font-serif text-[16px] text-ink">我在这群人的哪一档</h2>
            {me && insight.percentile != null ? (
              <>
                {/*
                  末位时 percentile 算出来是 0% ——数字没错，但一个大号 0% 贴在
                  最显眼的位置，读者只会觉得「我什么都不是」。末位改用名次表达，
                  并且把重点放到「反超上一名差多少分」上，那才是可执行的下一步。
                */}
                {insight.percentile > 0 ? (
                  <div className="mt-3 flex items-baseline gap-1.5">
                    <span className="font-serif text-[38px] leading-none text-accent">
                      {insight.percentile}
                    </span>
                    <span className="text-[12px] text-ink-mute">%</span>
                  </div>
                ) : (
                  <div className="mt-3 flex items-baseline gap-1">
                    <span className="font-serif text-[30px] leading-none text-ink">
                      第 {me.rank}
                    </span>
                    <span className="text-[12px] text-ink-mute">名 / 共 {insight.total} 人</span>
                  </div>
                )}
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink-soft">
                  {insight.gapToUp === 0
                    ? "你已经是榜首。"
                    : insight.percentile > 0
                      ? `你超过了 ${insight.percentile}% 的参与者，距离上一名还差 ${insight.gapToUp} 分。`
                      : `目前排在末位，反超上一名还差 ${insight.gapToUp} 分。`}
                </p>
                <div className="mt-4 space-y-3 border-t border-line-soft pt-3">
                  <MiniStat label="我的积分" value={Math.round(me.totalScore)} />
                  <MiniStat label="正确率" value={`${me.accuracy}%`} sub={`均 ${insight.avgAccuracy}%`} />
                  <MiniStat
                    label="打卡"
                    value={`${me.checkinDays} 天`}
                    sub={`均 ${insight.avgCheckin} 天`}
                  />
                  <MiniStat label="答题量" value={`${me.questionCount} 题`} />
                </div>
              </>
            ) : (
              <p className="mt-4 text-[12px] leading-relaxed text-ink-mute">
                {period === "week" ? "本周" : "本月"}你还没有进入榜单。答 5 道题以上就会有分数，
                去刷一套卷子就能出现在这里。
              </p>
            )}
          </div>
        </section>
      )}

      {/* 打卡 */}
      <CheckinCard data={checkin} />

      {/* 榜单 */}
      <section className="glass-card">
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <h2 className="font-serif text-[16px] text-ink">
            {level === "CET4" ? "四级" : "六级"}
            {period === "week" ? "周榜" : "月榜"}
          </h2>
          <span className="text-[10.5px] text-ink-mute">
            {list.length >= 50 ? "前 50 名" : `共 ${list.length} 人上榜`}
          </span>
        </div>

        {isLoading ? (
          <div className="py-16 text-center text-[13px] text-ink-mute">加载中…</div>
        ) : list.length === 0 ? (
          <div className="py-16 text-center text-[13px] text-ink-mute">
            还没有人上榜，去刷 5 道题抢占榜首吧
          </div>
        ) : (
          <>
            <Podium list={list} />
            <div className="divide-y divide-line">
              {list.slice(3).map((entry) => (
                <RankRow key={entry.userId} entry={entry} />
              ))}
            </div>
          </>
        )}
      </section>

      {/* 前三名的能力对比：只有拿得到前 3 时才有意义 */}
      {list.length >= 3 && (
        <section className="glass-card p-5">
          <h2 className="font-serif text-[16px] text-ink">前三名靠什么领先</h2>
          <p className="mt-1 text-[11px] text-ink-mute">
            积分之外，正确率与打卡天数才是真正拉开差距的因素
          </p>
          <div className="mt-4 grid gap-5 sm:grid-cols-2">
            <div>
              {/*
                我不在榜时不能拿「我 0」跟榜首比 —— 那是三条全零的空条，
                读者会以为是图坏了。改成用第二名对榜首，比较对象始终有数据。
              */}
              <p className="mb-2 text-[10px] tracking-[0.14em] text-ink-mute uppercase">
                {me ? "我的成绩 vs 榜首" : "第二名 vs 榜首"}
              </p>
              <CompareBars
                rows={[
                  {
                    key: "acc",
                    label: "正确率",
                    mine: me ? me.accuracy : list[1].accuracy,
                    ref: list[0].accuracy,
                    format: (n) => `${Math.round(n)}%`,
                  },
                  {
                    key: "q",
                    label: "答题量",
                    mine: me ? me.questionCount : list[1].questionCount,
                    ref: list[0].questionCount,
                    format: (n) => `${Math.round(n)}`,
                  },
                  {
                    key: "c",
                    label: "打卡天数",
                    mine: me ? me.checkinDays : list[1].checkinDays,
                    ref: list[0].checkinDays,
                    format: (n) => `${Math.round(n)} 天`,
                  },
                ]}
                mineLabel={me ? "我" : "第二名"}
                refLabel="榜首"
              />
              {!me && (
                <p className="mt-3 text-[10.5px] leading-relaxed text-ink-mute">
                  你本周还没上榜，这里先拿第二名的数据跟榜首对照。答满 5 题就能加入比较。
                </p>
              )}
            </div>
            <div className="h-full">
              <p className="mb-2 text-[10px] tracking-[0.14em] text-ink-mute uppercase">
                前三名明细
              </p>
              <ul className="space-y-2.5">
                {list.slice(0, 3).map((e, i) => (
                  <li key={e.userId} className="flex items-center gap-3">
                    <span className="w-5 shrink-0">
                      <IconMedal rank={MEDAL_RANK[i] ?? 3} size={17} />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[12px] text-ink">
                      {e.userName ?? "匿名"}
                    </span>
                    <span className="shrink-0 font-mono text-[10.5px] text-ink-mute">
                      对 {e.accuracy}% · 题 {e.questionCount} · 卡 {e.checkinDays}
                    </span>
                    <span className="w-12 shrink-0 text-right font-mono text-[12px] text-ink">
                      {Math.round(e.totalScore)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* 我的排名：贴底 */}
      {me && (
        <section className="sticky bottom-4 rounded-[14px] border border-accent/40 bg-accent/5 shadow-sm backdrop-blur-sm">
          <div className="flex items-center gap-4 px-5 py-3.5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-accent text-[13px] font-bold text-white">
              {me.rank ?? "—"}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] text-ink">我的排名</p>
              <p className="text-[10.5px] text-ink-mute">
                答题 {me.questionCount} · 正确率 {me.accuracy}% · 打卡 {me.checkinDays} 天 · 生词{" "}
                {me.newVocab}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="font-serif text-[20px] leading-none text-ink">
                {Math.round(me.totalScore)}
              </p>
              <p className="mt-0.5 text-[10px] tracking-[0.14em] text-ink-mute">积分</p>
            </div>
          </div>
          {/* 进度条：我的积分占榜首的比例。必须有文字说明，
              否则一条 3px 的线读者猜不出它在量什么。 */}
          {insight?.gapToUp != null && insight.top > 0 && (
            <>
              <div
                style={{
                  height: 3,
                  background: "var(--color-line-soft)",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    height: "100%",
                    width: `${Math.min(100, Math.round((me.totalScore / insight.top) * 100))}%`,
                    background: "var(--color-accent)",
                  }}
                />
              </div>
              <p className="px-5 pt-1.5 pb-2 text-[10px] text-ink-mute">
                我的积分是榜首的 {Math.min(100, Math.round((me.totalScore / insight.top) * 100))}%
              </p>
            </>
          )}
        </section>
      )}
    </div>
  );
}

function MiniStat({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2 text-[11.5px]">
      <span className="text-ink-mute">{label}</span>
      <span className="font-mono text-ink">
        {value}
        {sub && <span className="ml-1.5 text-[10px] text-ink-mute">{sub}</span>}
      </span>
    </div>
  );
}

function Podium({ list }: { list: LeaderboardEntry[] }) {
  const [first, second, third] = list;
  const items = [second, first, third].filter(Boolean) as LeaderboardEntry[];
  const heights = ["h-16", "h-24", "h-12"];
  const order = [1, 0, 2]; // 2nd, 1st, 3rd

  return (
    <div className="flex items-end justify-center gap-3 px-5 py-8">
      {items.map((entry, i) => (
        <div key={entry.userId} className="flex w-28 flex-col items-center gap-2">
          <IconMedal rank={MEDAL_RANK[order[i]] ?? 3} size={26} />
          <p className="max-w-full truncate text-[12px] text-ink">{entry.userName ?? "匿名"}</p>
          <p className="font-serif text-[15px] text-ink">{Math.round(entry.totalScore)}</p>
          <div
            className={`flex w-full ${heights[i]} items-start justify-center rounded-t-md bg-paper-deep pt-2`}
          >
            <span className="text-[11px] text-ink-mute">{entry.rank}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

function RankRow({ entry }: { entry: LeaderboardEntry }) {
  const acc = Math.round(entry.accuracy);
  return (
    <div className="flex items-center gap-3 px-5 py-3">
      <span className="w-6 shrink-0 text-center font-mono text-[12px] text-ink-mute">
        {entry.rank}
      </span>
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-paper-deep text-[11px] text-ink">
        {(entry.userName ?? "?").slice(0, 1).toUpperCase()}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[12.5px] text-ink">{entry.userName ?? "匿名"}</p>
        <div className="mt-1 flex items-center gap-2">
          {/* 正确率微条：一眼看出高分是刷量还是准 */}
          <span
            style={{
              height: 3,
              width: 46,
              borderRadius: 99,
              background: "var(--color-line-soft)",
              overflow: "hidden",
              flex: "0 0 auto",
            }}
          >
            <span
              style={{
                display: "block",
                height: "100%",
                width: `${acc}%`,
                background: acc >= 70 ? "var(--color-correct)" : "var(--color-accent)",
              }}
            />
          </span>
          <span className="truncate text-[10px] text-ink-mute">
            {acc}% · {entry.questionCount} 题 · {entry.checkinDays} 天
          </span>
        </div>
      </div>
      <span className="shrink-0 font-serif text-[14px] text-ink">
        {Math.round(entry.totalScore)}
      </span>
    </div>
  );
}

function CheckinCard({ data }: { data: CheckinData | undefined }) {
  const heat = useMemo(() => {
    if (!data) return { cells: [], lead: 0 };
    const first = data.calendar[0]?.date;
    // date 形如 2026-12-01；周一=0
    let lead = 0;
    if (first) {
      const d = new Date(`${first}T00:00:00`);
      const wd = d.getDay();
      lead = wd === 0 ? 6 : wd - 1;
    }
    return {
      lead,
      cells: data.calendar.map((day) => ({
        key: day.date,
        day: Number(day.date.slice(-2)),
        level: day.levels.length === 2 ? 4 : day.levels.length === 1 ? 3 : 0,
        title: `${day.date}${day.levels.length ? ` · ${day.levels.join("、")}` : " · 未打卡"}`,
      })),
    };
  }, [data]);

  if (!data) {
    return (
      <section className="glass-card px-5 py-8 text-center text-[13px] text-ink-mute">
        加载打卡数据…
      </section>
    );
  }

  const monthDays = data.monthDays;
  const todayTotal = data.today.CET4 + data.today.CET6;
  // 本月已过天数：用日历长度与前缀推算「还有几天可补」
  const elapsed = data.calendar.filter((d) => new Date(`${d.date}T23:59:59`) <= new Date()).length;
  const rate = elapsed ? Math.round((monthDays / elapsed) * 100) : 0;

  return (
    <section className="glass-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-serif text-[16px] text-ink">本月打卡</h2>
          <p className="mt-1 text-[11px] text-ink-mute">
            当天任一级别答题满 5 题即打卡，无需手动点击
          </p>
        </div>
        <div className="flex gap-5 text-right">
          <div>
            <p className="font-serif text-[21px] leading-none text-ink">{monthDays}</p>
            <p className="mt-1 text-[10px] text-ink-mute">本月天数</p>
          </div>
          <div>
            <p className="font-serif text-[21px] leading-none text-accent">{data.streak}</p>
            <p className="mt-1 text-[10px] text-ink-mute">连续天数</p>
          </div>
          <div>
            <p className="font-serif text-[21px] leading-none text-ink">{rate}%</p>
            <p className="mt-1 text-[10px] text-ink-mute">月度出勤</p>
          </div>
        </div>
      </div>

      {/* 今日进度条：距 5 题的差距一眼可见 */}
      <div className="mt-4 grid gap-5 sm:grid-cols-[minmax(0,336px)_minmax(0,1fr)]">
        <div>
          <CalendarHeat cells={heat.cells} lead={heat.lead} />
          <div className="mt-2.5 flex items-center gap-2 text-[10px] text-ink-mute">
            <span>少</span>
            {[
              "var(--color-line-soft)",
              "rgba(166,57,43,0.24)",
              "rgba(166,57,43,0.48)",
              "rgba(166,57,43,0.72)",
              "var(--color-accent)",
            ].map((c) => (
              <span key={c} style={{ width: 10, height: 10, borderRadius: 3, background: c }} />
            ))}
            <span>多</span>
          </div>
        </div>

        <div className="space-y-2.5">
          {(["CET4", "CET6"] as const).map((lv) => {
            const done = data.today[lv];
            const ok = data.checkedIn[lv];
            return (
              <div key={lv} className="flex items-center gap-3">
                <span className="w-9 shrink-0 text-[11px] text-ink-soft">
                  {lv === "CET4" ? "四级" : "六级"}
                </span>
                {/*
                  五格步进条而不是连续进度条：目标是「答 5 题」，
                  格数本身就是刻度，0 题时也能读出「一格都没点亮」，
                  连续条在 0% 时是一条空轨道，看不出上限在哪。
                */}
                <span className="flex min-w-0 flex-1 gap-1">
                  {[1, 2, 3, 4, 5].map((i) => (
                    <span
                      key={i}
                      style={{
                        flex: "1 1 0",
                        height: 9,
                        borderRadius: 2,
                        background: i <= done ? "var(--color-accent)" : "var(--color-line-soft)",
                      }}
                      title={`第 ${i} 题`}
                    />
                  ))}
                </span>
                <span
                  className={`w-[74px] shrink-0 text-right font-mono text-[10.5px] ${
                    ok ? "text-correct" : "text-ink-mute"
                  }`}
                >
                  {done}/5{ok ? " ✓" : ""}
                </span>
              </div>
            );
          })}
          <p className="pt-1 text-[10.5px] leading-relaxed text-ink-mute">
            今日合计 {todayTotal} 题
            {todayTotal === 0
              ? "，答满 5 题即自动打卡"
              : todayTotal < 5
                ? `，再答 ${5 - todayTotal} 题即可打卡`
                : "，已达打卡线"}
          </p>
          <p className="text-[10.5px] leading-relaxed text-ink-mute">
            深色 = 当日已打卡，越深代表四级与六级都完成
          </p>

          {/*
            右栏下半截原本是空的。本月两个级别各打了几天，是卡片里唯一还没用上的
            真实数字，也正好回答「我是不是只刷了一个级别」。
          */}
          <div className="!mt-4 border-t border-line-soft pt-3">
            <p className="mb-2.5 text-[10px] tracking-[0.14em] text-ink-mute uppercase">
              本月级别分布
            </p>
            {(["CET4", "CET6"] as const).map((lv) => {
              const n = data.monthByLevel[lv];
              // 按「占本月总打卡天数的比例」铺色；不设最小宽度，否则 1 天会被画成好几天
              const w = monthDays ? Math.round((n / monthDays) * 100) : 0;
              return (
                <div key={lv} className="mb-2 flex items-center gap-2.5 last:mb-0">
                  <span className="w-9 shrink-0 text-[10.5px] text-ink-soft">
                    {lv === "CET4" ? "四级" : "六级"}
                  </span>
                  <span
                    style={{
                      flex: "1 1 auto",
                      height: 5,
                      borderRadius: 99,
                      background: "var(--color-line-soft)",
                      overflow: "hidden",
                      minWidth: 0,
                      display: "block",
                    }}
                  >
                    {/* 0 天不铺色，也不要 3% 的「保底一眼可见」——那会谎报有一天 */}
                    {n > 0 && (
                      <span
                        style={{
                          display: "block",
                          height: "100%",
                          width: `${w}%`,
                          borderRadius: 99,
                          background: "var(--color-accent)",
                        }}
                      />
                    )}
                  </span>
                  <span className="w-12 shrink-0 text-right font-mono text-[10.5px] text-ink-mute">
                    {n} 天
                  </span>
                </div>
              );
            })}
            <p className="mt-2 text-[10px] leading-relaxed text-ink-mute">
              {data.monthByLevel.CET4 === 0 && data.monthByLevel.CET6 === 0
                ? "本月还没有打卡记录。"
                : data.monthByLevel.CET4 === 0 || data.monthByLevel.CET6 === 0
                  ? "只有一个级别有打卡，另一个还没开始。"
                  : "两个级别都有打卡。"}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}