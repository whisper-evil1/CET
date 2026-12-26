"use client";

import { useMemo, useState } from "react";
import { Link } from "next-view-transitions";
import useSWR from "swr";
import { IconMedal } from "@/components/icons";
import { swrFetcher } from "@/lib/api-client";
import type { LeaderboardEntry } from "@/lib/types";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

type Level = "CET4" | "CET6";
type Period = "week" | "month";

type LeaderboardPayload = {
  list: LeaderboardEntry[];
  me: (LeaderboardEntry & { rank: number | null }) | null;
  insight?: {
    total: number;
    top: number;
    avg: number;
    median: number;
  };
};

/**
 * 总排名（完整榜单）客户端组件。
 *
 * - 走同一个 /api/leaderboard，多带 full=1 拿全部上榜者（默认接口只回前 50）；
 * - 四级/六级、周/月四组切换，切换即重新取数；
 * - 前三名带奖牌（与首页领奖台同一套 IconMedal），自己那一行整行浅朱砂高亮并带「我」标；
 * - 顶部按昵称即时筛选（客户端内存过滤，不重新请求）。
 */
export function LeaderboardAllClient({
  initialLevel = "CET4",
  initialPeriod = "week",
}: {
  initialLevel?: Level;
  initialPeriod?: Period;
}) {
  const [level, setLevel] = useState<Level>(initialLevel);
  const [period, setPeriod] = useState<Period>(initialPeriod);
  const [kw, setKw] = useState("");

  const { data, isLoading } = useSWR<LeaderboardPayload>(
    `/api/leaderboard?level=${level}&period=${period}&full=1`,
    swrFetcher,
  );

  const list = data?.list ?? [];
  const me = data?.me ?? null;
  const top = data?.insight?.top ?? (list[0] ? Math.round(list[0].totalScore) : 0);

  const rows = useMemo(() => {
    const k = kw.trim().toLowerCase();
    if (!k) return list;
    return list.filter((e) => (e.userName ?? "匿名").toLowerCase().includes(k));
  }, [list, kw]);

  return (
    <div className="space-y-5">
      {/* 切换条：与 /leaderboard 首页同一套药丸 Tabs */}
      <div className="flex flex-wrap items-center gap-2">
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

      <section className="glass-card overflow-hidden">
        {/* 头部：榜单名称 + 人数 + 昵称筛选 */}
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <h2 className="font-serif text-[16px] text-ink">
              {level === "CET4" ? "四级" : "六级"}
              {period === "week" ? "周榜" : "月榜"} · 总排名
            </h2>
            <p className="mt-1 text-[11px] text-ink-mute">
              {isLoading
                ? "加载中…"
                : `共 ${list.length} 人上榜${
                    me?.rank ? `，你排在第 ${me.rank} 名` : "，你还没有上榜"
                  }`}
            </p>
          </div>
          <label className="flex items-center gap-2">
            <input
              type="search"
              value={kw}
              onChange={(e) => setKw(e.target.value)}
              placeholder="按昵称筛选…"
              aria-label="按昵称筛选上榜者"
              className="h-8 w-[168px] rounded-full border border-line bg-paper px-3.5 text-[12px] text-ink outline-none placeholder:text-ink-mute focus:border-accent/60"
            />
            {kw.trim() && !isLoading && (
              <span className="whitespace-nowrap text-[10.5px] text-ink-mute">
                显示 {rows.length} / {list.length}
              </span>
            )}
          </label>
        </div>

        {isLoading ? (
          <div className="py-16 text-center text-[13px] text-ink-mute">加载中…</div>
        ) : list.length === 0 ? (
          <div className="px-5 py-14 text-center">
            <p className="text-[13px] text-ink-soft">
              {period === "week" ? "本周" : "本月"}还没有人上榜，答满 5 题就能成为第一个。
            </p>
            <Link
              href="/cet4"
              className="mt-4 inline-block rounded-full bg-accent px-4 py-1.5 text-[12.5px] text-white transition-opacity hover:opacity-90"
            >
              去刷题 →
            </Link>
          </div>
        ) : rows.length === 0 ? (
          <div className="px-5 py-14 text-center text-[12.5px] text-ink-mute">
            没有找到昵称包含「{kw.trim()}」的参与者
            <button
              type="button"
              onClick={() => setKw("")}
              className="ml-2 text-accent underline underline-offset-2"
            >
              清空筛选
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[340px] border-collapse text-left">
              <thead>
                <tr className="border-b border-line-soft bg-paper/60 text-[10px] tracking-[0.12em] text-ink-mute">
                  <th className="w-16 px-5 py-2.5 font-normal">名次</th>
                  <th className="px-2 py-2.5 font-normal">同学</th>
                  <th className="w-[76px] px-2 py-2.5 text-right font-normal">正确率</th>
                  <th className="hidden w-[68px] px-2 py-2.5 text-right font-normal sm:table-cell">
                    答题
                  </th>
                  <th className="hidden w-[74px] px-2 py-2.5 text-right font-normal md:table-cell">
                    打卡
                  </th>
                  <th className="hidden w-[68px] px-2 py-2.5 text-right font-normal lg:table-cell">
                    生词
                  </th>
                  <th className="w-[68px] px-2 py-2.5 text-right font-normal">积分</th>
                  <th className="hidden w-[84px] px-5 py-2.5 text-right font-normal sm:table-cell">
                    距榜首
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((e) => {
                  const isMe = me?.userId === e.userId;
                  const medal = e.rank >= 1 && e.rank <= 3 ? (e.rank as 1 | 2 | 3) : null;
                  const gap = Math.max(0, top - Math.round(e.totalScore));
                  return (
                    <tr
                      key={e.userId}
                      className={`border-b border-line-soft transition-colors last:border-0 ${
                        isMe ? "bg-accent-soft/70" : "hover:bg-paper/70"
                      }`}
                    >
                      <td className="px-5 py-2.5">
                        {medal ? (
                          <IconMedal rank={medal} size={18} />
                        ) : (
                          <span className="font-mono text-[12px] text-ink-mute">
                            {e.rank}
                          </span>
                        )}
                      </td>
                      <td className="max-w-0 px-2 py-2.5">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-paper-deep text-[10px] text-ink-soft">
                            {(e.userName ?? "?").slice(0, 1).toUpperCase()}
                          </span>
                          <span className="min-w-0 truncate text-[12.5px] text-ink">
                            {e.userName ?? "匿名"}
                          </span>
                          {isMe && (
                            <span className="shrink-0 rounded-full bg-accent px-1.5 py-0.5 text-[9px] leading-none text-white">
                              我
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-2 py-2.5 text-right font-mono text-[11.5px] text-ink-soft">
                        {Math.round(e.accuracy)}%
                      </td>
                      <td className="hidden whitespace-nowrap px-2 py-2.5 text-right font-mono text-[11.5px] text-ink-soft sm:table-cell">
                        {e.questionCount}
                      </td>
                      <td className="hidden whitespace-nowrap px-2 py-2.5 text-right font-mono text-[11.5px] text-ink-soft md:table-cell">
                        {e.checkinDays} 天
                      </td>
                      <td className="hidden whitespace-nowrap px-2 py-2.5 text-right font-mono text-[11.5px] text-ink-soft lg:table-cell">
                        {e.newVocab}
                      </td>
                      <td className="whitespace-nowrap px-2 py-2.5 text-right font-serif text-[14px] text-ink">
                        {Math.round(e.totalScore)}
                      </td>
                      <td className="hidden whitespace-nowrap px-5 py-2.5 text-right font-mono text-[11px] text-ink-mute sm:table-cell">
                        {gap === 0 ? "—" : `-${gap}`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="text-[10.5px] leading-relaxed text-ink-mute">
        上榜门槛：{level === "CET4" ? "四级" : "六级"}答满 5 题。积分 = 答题×2 + 答对×3 + 打卡×10 +
        生词×1；分数相同时名次按达到该分数的先后排序。「距榜首」为与当前榜首积分的差值。
      </p>
    </div>
  );
}
