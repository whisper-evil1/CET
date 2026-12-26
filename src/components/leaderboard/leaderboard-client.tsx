"use client";

import { useMemo, useState } from "react";
import { Link } from "next-view-transitions";
import { IconMedal } from "@/components/icons";
import useSWR from "swr";
import { swrFetcher } from "@/lib/api-client";
import type { CheckinData, LeaderboardEntry } from "@/lib/types";
import { CalendarHeat, CompareBars, Histogram } from "@/components/charts/plot";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

type Level = "CET4" | "CET6";
type Period = "week" | "month";

/** 首页榜单只展示前十：前三上领奖台（带奖牌），4–10 名列在下面；完整名单去 /leaderboard/all 看 */
const TOP_N = 10;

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
        {/*
          两个分段控件改成 Radix Tabs：原来是一对 <button>，没有 role=tablist / aria-selected，
          切换后焦点也不会跟着走（键盘用不了）。Tabs 自带 roving tabindex 与左右方向键。
          外形仍是原来的药丸：TabsList 覆写默认灰底+32px 高，Trigger 覆写激活态为 ink 底。
        */}
        <Tabs value={level} onValueChange={(v) => setLevel(v as Level)} className="flex-none">
          <TabsList className="flex h-auto min-h-0 gap-0 rounded-full border border-line bg-paper p-1 group-data-horizontal/tabs:h-auto">
            <TabsTrigger
              value="CET4"
              className="min-h-11 flex-none rounded-full px-4 py-1.5 text-[13px] text-ink-soft data-active:bg-ink data-active:text-paper hover:text-ink"
            >
              四级
            </TabsTrigger>
            <TabsTrigger
              value="CET6"
              className="min-h-11 flex-none rounded-full px-4 py-1.5 text-[13px] text-ink-soft data-active:bg-ink data-active:text-paper hover:text-ink"
            >
              六级
            </TabsTrigger>
          </TabsList>
        </Tabs>
        <Tabs value={period} onValueChange={(v) => setPeriod(v as Period)} className="flex-none">
          <TabsList className="flex h-auto min-h-0 gap-0 rounded-full border border-line bg-paper p-1 group-data-horizontal/tabs:h-auto">
            <TabsTrigger
              value="week"
              className="min-h-11 flex-none rounded-full px-4 py-1.5 text-[13px] text-ink-soft data-active:bg-ink data-active:text-paper hover:text-ink"
            >
              周榜
            </TabsTrigger>
            <TabsTrigger
              value="month"
              className="min-h-11 flex-none rounded-full px-4 py-1.5 text-[13px] text-ink-soft data-active:bg-ink data-active:text-paper hover:text-ink"
            >
              月榜
            </TabsTrigger>
          </TabsList>
        </Tabs>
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
                {/* 三项相等时只留一个并在旁边说明，不并排三个相同数字。
                    3 人同分是常见情形，「最高 2 / 中位 2 / 均值 2」读下来
                    像页面在重复，还会让人以为其中两项坏了。 */}
                {insight.top === insight.median && insight.median === insight.avg ? (
                  <div>
                    <p className="font-serif text-[18px] leading-none text-ink">
                      {insight.top}
                      <span className="ml-1 font-sans text-[10px] text-ink-mute">分</span>
                    </p>
                    <p className="mt-1 text-[10px] text-ink-mute">全员同分</p>
                  </div>
                ) : (
                  <>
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
                  </>
                )}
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
              /*
                未上榜时原来只有两行字，卡片却和左边那张分布图等高（288px），
                实测内容只占 100px，下面空出 188px —— 三分之二是个空洞。
                空着不如把这一档的群体基准摆出来：最高、中位、均值、上榜人数
                都是 insight 里已有的真实数字，正好回答「我还差多远」。
                不给「你需要 X 分」这种推算 —— 门槛是答满 5 题，不是分数。
              */
              <>
                <p className="mt-3 text-[12px] leading-relaxed text-ink-mute">
                  {period === "week" ? "本周" : "本月"}你还没有进入榜单。答满 5 题就会有分数，
                  去刷一套卷子就能出现在这里。
                </p>
                <div className="mt-4 space-y-2.5 border-t border-line-soft pt-3">
                  {/*
                    三项都相等时不能照排三行 —— 实测这一档 3 人全是 2 分，
                    「最高 2 / 中位 2 / 均值 2」读下来像页面在重复同一句话，
                    还会让人以为其中某两项坏了。这种时候合并成一句反而说得更多：
                    大家分数一样，差别只在答对题和打卡。
                  */}
                  {insight.top === insight.median && insight.median === insight.avg ? (
                    <MiniStat
                      label="本档分数"
                      value={insight.top}
                      sub={`分（${insight.total} 人全部相同）`}
                    />
                  ) : (
                    <>
                      <MiniStat label="本档最高" value={insight.top} sub="分" />
                      <MiniStat label="中位" value={insight.median} sub="分" />
                      <MiniStat label="均值" value={insight.avg} sub="分" />
                    </>
                  )}
                  <MiniStat
                    label="参与人数"
                    value={insight.total}
                    sub={`人（${insight.activeUsers} 人有作答）`}
                  />
                </div>
                <p className="mt-3 border-t border-line-soft pt-3 text-[10.5px] leading-relaxed text-ink-mute">
                  上榜门槛是「答满 5 题」，不是分数。先答满 5 题，名次自然就有了。
                </p>
                {/*
                  这张卡和左边那张分布图同高，内容却少。与其留白，
                  不如把直方图那几档摊成文字：哪一档几个人，直接数得出来。
                  数据来自 insight.bins，和左边那根柱子是同一份 —— 不另算。
                */}
                {insight.bins.some((b) => b.count > 0) && (
                  <div className="mt-3 border-t border-line-soft pt-3">
                    <p className="mb-2 text-[10px] tracking-[0.14em] text-ink-mute uppercase">
                      分数档分布
                    </p>
                    <div className="space-y-1.5">
                      {insight.bins
                        .filter((b) => b.count > 0)
                        .map((b) => (
                          <div
                            key={b.key}
                            className="flex items-baseline justify-between gap-2 text-[11px]"
                          >
                            <span className={b.mine ? "text-accent" : "text-ink-soft"}>
                              {b.label}
                              {b.mine && <span className="ml-1 text-[10px]">（我在这一档）</span>}
                            </span>
                            <span className="font-mono text-[10.5px] text-ink-mute">
                              {b.count} 人
                            </span>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </section>
      )}

      {/* 打卡 */}
      <CheckinCard data={checkin} />

      {/* 榜单：只展示前 10 名（前三领奖台带奖牌，4–10 名逐行列出），完整名单进总排名子页 */}
      <section className="glass-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3.5">
          <h2 className="font-serif text-[16px] text-ink">
            {level === "CET4" ? "四级" : "六级"}
            {period === "week" ? "周榜" : "月榜"}
          </h2>
          <div className="flex items-center gap-3">
            <span className="text-[10.5px] text-ink-mute">
              {list.length > TOP_N
                ? `共 ${insight?.total ?? list.length} 人上榜 · 仅展示前 ${TOP_N} 名`
                : `共 ${list.length} 人上榜`}
            </span>
            <Link
              href={`/leaderboard/all?level=${level}&period=${period}`}
              className="rounded-full border border-accent/30 bg-accent-soft/50 px-3 py-1 text-[11.5px] text-accent transition-colors hover:border-accent/60 hover:bg-accent-soft"
            >
              总排名 →
            </Link>
          </div>
        </div>

        {isLoading ? (
          <div className="py-16 text-center text-[13px] text-ink-mute">加载中…</div>
        ) : list.length === 0 ? (
          <div className="py-16 text-center text-[13px] text-ink-mute">
            还没有人上榜，去刷 5 道题抢占榜首吧
          </div>
        ) : (
          <>
            <Podium list={list.slice(0, TOP_N)} />
            {list.length > 3 && (
              <div className="divide-y divide-line">
                {list.slice(3, TOP_N).map((entry) => (
                  <RankRow key={entry.userId} entry={entry} />
                ))}
              </div>
            )}
            <div className="border-t border-line px-5 py-3 text-center">
              <Link
                href={`/leaderboard/all?level=${level}&period=${period}`}
                className="text-[12px] text-accent underline-offset-4 transition-colors hover:underline"
              >
                查看完整总排名（共 {insight?.total ?? list.length} 人） →
              </Link>
            </div>
          </>
        )}
      </section>

      {/* 前三名的能力对比：只有拿得到前 3 时才有意义 */}
      {list.length >= 3 && (() => {
        /*
          前三名三项指标全一样时，这张卡说的不是「靠什么领先」。
          2026-12 实测演示榜是三个人各 1 题、0%、0 天、2 分 ——
          三条对比全部是「0 差值」，标题承诺的差距一个字都不存在，
          读者会以为这张卡没加载出来。
          积分相同时名次只由提交先后决定，这里就直说这件事，
          不硬凑三条并列的相同数字。判定用第一与第三名的三项指标是否全等：
          只要有一项不同，图就有话可说，照原样画。
        */
        const [a, b2, c] = list;
        const tieAll =
          a.accuracy === c.accuracy &&
          a.questionCount === c.questionCount &&
          a.checkinDays === c.checkinDays;
        return (
        <section className="glass-card p-5">
          <h2 className="font-serif text-[16px] text-ink">
            {tieAll ? "前三名并列，凭什么分的名次" : "前三名靠什么领先"}
          </h2>
          <p className="mt-1 text-[11px] text-ink-mute">
            {tieAll
              ? "三项指标都相同，名次只由最后一次作答的先后决定"
              : "积分之外，正确率与打卡天数才是真正拉开差距的因素"}
          </p>
          {tieAll ? (
            /*
              两栏：左边说清为什么同分，右边把三行明细摆出来。
              原先上下堆，正文只占左侧一半、下面三行又只占 520，
              1040 宽的卡右侧空出 478px，整张卡像写了一半。
              分成两栏后左右各有内容，说明和证据并排，正好对着读。
            */
            <div className="mt-4 grid gap-x-8 gap-y-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,440px)]">
              <p className="text-[12.5px] leading-[1.9] text-ink-soft">
                前三名的正确率、答题量、打卡天数完全一致
                （各 {a.questionCount} 题 · {Math.round(a.accuracy)}% · {a.checkinDays} 天），
                积分都是 {Math.round(a.totalScore)} 分。这种情况下名次按作答时间排：
                先答满 5 题的人在前。想真正拉开差距，得在题量和正确率上同时往前走 ——
                只多答几题但答错，积分反而可能被拉低。
              </p>
              <div className="border-t border-line-soft pt-3 sm:border-0 sm:pt-0">
                {/* 右栏固定 440：给四个短数字列留够宽度，
                    又不至于把名字拉到几百像素宽、数字飘到另一头。 */}
                <div className="mb-1.5 flex items-center gap-2 pl-7 text-[9.5px] text-ink-mute">
                  <span className="min-w-0 flex-1" />
                  <span className="w-11 shrink-0 text-right">正确率</span>
                  <span className="w-9 shrink-0 text-right">答题</span>
                  <span className="w-9 shrink-0 text-right">打卡</span>
                  <span className="w-10 shrink-0 text-right">积分</span>
                </div>
                <ul className="space-y-2">
                  {list.slice(0, 3).map((e, i) => (
                    <li key={e.userId} className="flex items-center gap-2">
                      <span className="w-5 shrink-0">
                        <IconMedal rank={MEDAL_RANK[i] ?? 3} size={17} />
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[12px] text-ink">
                        {e.userName ?? "匿名"}
                      </span>
                      <span className="w-11 shrink-0 text-right font-mono text-[10.5px] text-ink-mute">
                        {Math.round(e.accuracy)}%
                      </span>
                      <span className="w-9 shrink-0 text-right font-mono text-[10.5px] text-ink-mute">
                        {e.questionCount}
                      </span>
                      <span className="w-9 shrink-0 text-right font-mono text-[10.5px] text-ink-mute">
                        {e.checkinDays}
                      </span>
                      <span className="w-10 shrink-0 text-right font-mono text-[12px] text-ink">
                        {Math.round(e.totalScore)}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-[10.5px] leading-relaxed text-ink-mute">
                  积分 = 答题 × 2 + 答对 × 3 + 打卡 × 10 + 生词 × 1。
                  三项指标相同就必然同分，这是公式的必然结果，不是排名出错。
                </p>
              </div>
            </div>
          ) : (
          <div className="mt-4 grid gap-x-8 gap-y-4 sm:grid-cols-2">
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
              {/*
                原来是一行 flex：名字 flex-1、后面挤一段「对 0% · 题 1 · 卡 0」。
                实测这一行宽 536px，名字占 274px，中间空出 40 多像素，
                三个数字挤在右边 112px 里，扫一眼读不出哪列是哪列。
                改成定宽列：三项指标各占固定宽、各自右对齐、表头对齐，
                纵向能对着读。
              */}
              <div className="mb-1.5 flex items-center gap-2 pl-7 text-[9.5px] text-ink-mute">
                <span className="min-w-0 flex-1" />
                <span className="w-11 shrink-0 text-right">正确率</span>
                <span className="w-9 shrink-0 text-right">答题</span>
                <span className="w-9 shrink-0 text-right">打卡</span>
                <span className="w-10 shrink-0 text-right">积分</span>
              </div>
              <ul className="space-y-2">
                {list.slice(0, 3).map((e, i) => (
                  <li key={e.userId} className="flex items-center gap-2">
                    <span className="w-5 shrink-0">
                      <IconMedal rank={MEDAL_RANK[i] ?? 3} size={17} />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[12px] text-ink">
                      {e.userName ?? "匿名"}
                    </span>
                    <span className="w-11 shrink-0 text-right font-mono text-[10.5px] text-ink-mute">
                      {Math.round(e.accuracy)}%
                    </span>
                    <span className="w-9 shrink-0 text-right font-mono text-[10.5px] text-ink-mute">
                      {e.questionCount}
                    </span>
                    <span className="w-9 shrink-0 text-right font-mono text-[10.5px] text-ink-mute">
                      {e.checkinDays}
                    </span>
                    <span className="w-10 shrink-0 text-right font-mono text-[12px] text-ink">
                      {Math.round(e.totalScore)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          )}
        </section>
        );
      })()}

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
  /*
   * 台阶按名次排成「亚军 · 冠军 · 季军」三列；奖牌、高度、配色都按真实名次取，
   * 不再用数组下标硬套 —— 只有 1–2 人上榜时下标会错位（唯一那个人会被发成银牌）。
   */
  const slots = [
    { entry: list[1], rank: 2 as const },
    { entry: list[0], rank: 1 as const },
    { entry: list[2], rank: 3 as const },
  ].filter((s): s is { entry: LeaderboardEntry; rank: 1 | 2 | 3 } => Boolean(s.entry));

  /*
   * 这块先后试了两版，都不对，记一下为什么：
   *
   * 第一版：三列各 112px、居中摆在 1038px 的卡里，左右各空 340px ——
   * 看着像图没画完。问题是「太窄」。
   *
   * 第二版：三列 flex-1 撑满，每列 319px，台阶高固定 76/104/60 ——
   * 台阶变成 319×104 的地砖，宽高比 3:1，完全不是领奖台。
   * 问题是「台阶和列宽绑在了一起」。
   *
   * 所以分开：外层用等分网格把整块铺满（不留那 340px 空），
   * 台阶本身给固定最大宽度、在列内居中，高度才和宽度成比例。
   * 台阶上限 200、高 104/76/60 —— 152 时三根柱子之间空出约 170px，
   * 三块散开像三个独立卡片；200 之后间隙收到合理范围，还读得出是一个台子。
   */
  const heights: Record<1 | 2 | 3, number> = { 1: 104, 2: 76, 3: 60 };
  /*
   * 台阶配色从原来的纸灰（bg-paper-deep）加深成朱砂三档渐变：
   * 冠军最深、亚军次之、季军略浅，柱子一眼有高下之分；
   * 台面字改白，和加深后的柱底对比够；顶部留一道高光边，像有厚度的台子。
   */
  const tones: Record<1 | 2 | 3, { bg: string; shadow: string }> = {
    1: {
      bg: "linear-gradient(180deg, #b13a2a 0%, #74231a 100%)",
      shadow: "inset 0 1px 0 rgba(255,255,255,.32), 0 8px 18px -8px rgba(110,32,22,.55)",
    },
    2: {
      bg: "linear-gradient(180deg, #bb5a4a 0%, #8a3326 100%)",
      shadow: "inset 0 1px 0 rgba(255,255,255,.26), 0 6px 14px -8px rgba(110,32,22,.45)",
    },
    3: {
      bg: "linear-gradient(180deg, #c47b6b 0%, #9c4435 100%)",
      shadow: "inset 0 1px 0 rgba(255,255,255,.22), 0 5px 12px -8px rgba(110,32,22,.38)",
    },
  };

  return (
    <div className="grid grid-cols-3 items-end gap-2 px-5 pt-8 pb-6">
      {slots.map(({ entry, rank }) => {
        const tone = tones[rank];
        return (
          <div key={entry.userId} className="flex min-w-0 flex-col items-center gap-2">
            <IconMedal rank={rank} size={26} />
            <p className="w-full truncate text-center text-[12.5px] text-ink">
              {entry.userName ?? "匿名"}
            </p>
            <p className="font-serif text-[19px] leading-none text-ink">
              {Math.round(entry.totalScore)}
            </p>
            <div
              className="mt-1 flex w-full max-w-[200px] items-start justify-center rounded-t-md pt-2"
              style={{ height: heights[rank], background: tone.bg, boxShadow: tone.shadow }}
            >
              {/* 台子上写名次，不再重复分数 —— 分数上面已经给过了，
                  同一列里出现两次同一个数字，读者会以为其中一个是别的指标 */}
              <span className="font-mono text-[11px] font-semibold text-white/95">
                第 {entry.rank} 名
              </span>
            </div>
          </div>
        );
      })}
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

                  宽度要封顶：右列实测 642px 宽，五格平分会把每格拉到 98px，
                  而格高只有 9 —— 98×9 是十比一的长条，读不出「五格」这件事，
                  又变成了一条进度条。封到 300 之后每格约 56px，格子才成立。
                */}
                {/*
                  间隙要跟着格子宽度走。
                  原先 gap-1（4px）配 13px 的格子还算分得开，格子放宽到 73px 之后
                  4px 只占宽度的 5%，2 倍图下几乎看不出分隔，整条读成一根灰长条 ——
                  而这条要表达的恰恰是「五格」。改成 gap-2（8px）并在格宽收一点，
                  每格约 66px、间隙 8px，五个格子各自成立。
                */}
                <span className="flex w-full max-w-[380px] gap-2">
                  {[1, 2, 3, 4, 5].map((i) => (
                    <span
                      key={i}
                      style={{
                        flex: "1 1 0",
                        height: 10,
                        borderRadius: 2,
                        background: i <= done ? "var(--color-accent)" : "var(--color-line-soft)",
                      }}
                      title={`第 ${i} 题`}
                    />
                  ))}
                </span>
                <span
                  className={`ml-auto w-[74px] shrink-0 text-right font-mono text-[10.5px] ${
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
            {/*
              本月零打卡时不再画两条空轨道。
              实测这一档（演示账号）是四级 0 天、六级 0 天，两条 380×6 的轨道
              全是底色，下面再跟一句「本月还没有打卡记录」—— 轨道什么都没说，
              却占了这块的一半高度，读起来像两条坏掉的进度条。
              没量就不画轨道，把两行压成一行文字把话说清；
              一旦有天数就恢复成轨道，那时长度才有意义。
            */}
            {data.monthByLevel.CET4 === 0 && data.monthByLevel.CET6 === 0 ? (
              <p className="text-[11px] leading-relaxed text-ink-mute">
                本月两个级别都还没有打卡。答满 5 题当天即自动打卡，四级和六级分开记。
              </p>
            ) : (
              <>
                {(["CET4", "CET6"] as const).map((lv) => {
                  const n = data.monthByLevel[lv];
                  // 按「占本月总打卡天数的比例」铺色；不设最小宽度，否则 1 天会被画成好几天
                  const w = monthDays ? Math.round((n / monthDays) * 100) : 0;
                  return (
                    <div key={lv} className="mb-2 flex items-center gap-2.5 last:mb-0">
                      <span className="w-9 shrink-0 text-[10.5px] text-ink-soft">
                        {lv === "CET4" ? "四级" : "六级"}
                      </span>
                      {/*
                        轨道要封顶。右列实测 642px 宽，轨道 flex-1 会拉到 580px，
                        而这条轨道量的是「本月打卡几天」—— 最多 31 天、通常十几天的量，
                        580px 的长度没有对应的信息量，0 天时就是一条横贯整卡的空轨道，
                        看着像卡片裂了。收到 380，和上面的五格步进条同宽，右列也齐。
                      */}
                      <span
                        style={{
                          flex: "0 1 380px",
                          height: 6,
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
                  {data.monthByLevel.CET4 === 0 || data.monthByLevel.CET6 === 0
                    ? "只有一个级别有打卡，另一个还没开始。"
                    : "两个级别都有打卡。"}
                </p>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}