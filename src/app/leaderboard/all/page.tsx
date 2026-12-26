import { Link } from "next-view-transitions";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { SiteHeader } from "@/components/site-header";
import { LeaderboardAllClient } from "@/components/leaderboard/leaderboard-all-client";

export const dynamic = "force-dynamic";

export const metadata = { title: "总排名 · 阅栈 AI" };

type Search = Record<string, string | string[] | undefined>;

/**
 * 总排名子页面（/leaderboard/all）
 *
 * 首页排行榜只展示前 10 名，这里承接「完整名单」：所有上榜者逐行列出，
 * 前三名带奖牌、自己那一行高亮，可按昵称筛选，四级/六级与周/月可切换。
 * 初始级别与周期从 URL 带入，方便首页「总排名 →」跳过来保持一致。
 */
export default async function LeaderboardAllPage({ searchParams }: { searchParams: Promise<Search> }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login?next=/leaderboard/all");

  const sp = await searchParams;
  const rawLevel = typeof sp.level === "string" ? sp.level : "";
  const rawPeriod = typeof sp.period === "string" ? sp.period : "";
  const initialLevel = rawLevel === "CET6" ? "CET6" : "CET4";
  const initialPeriod = rawPeriod === "month" ? "month" : "week";

  return (
    <div className="min-h-screen">
      <SiteHeader active="leaderboard" />
      <main className="glass-scope glass-scope--paper mx-auto max-w-[1080px] px-5 py-8">
        <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[10.5px] tracking-[0.24em] text-accent uppercase">Full Ranking</p>
            <h1 className="mt-1.5 font-serif text-[28px] text-ink">总排名</h1>
            <p className="mt-2 max-w-[62ch] text-[12.5px] leading-[1.8] text-ink-soft">
              这里是这个榜单上的全部参与者：名次、正确率、答题量、打卡天数与积分逐行列出。
              前三名用奖牌标出，你自己那一行会高亮显示；想换级别或周期，就在下面切换。
            </p>
          </div>
          <Link
            href="/leaderboard"
            className="shrink-0 rounded-full border border-accent/30 bg-accent-soft/50 px-3.5 py-1.5 text-[12.5px] text-accent transition-colors hover:border-accent/60 hover:bg-accent-soft"
          >
            ← 返回排行榜
          </Link>
        </div>
        <LeaderboardAllClient initialLevel={initialLevel} initialPeriod={initialPeriod} />
      </main>
    </div>
  );
}
