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
    <div className="ds-skin min-h-screen">
      <SiteHeader active="leaderboard" />
      <header className="ds-hero">
        <div className="ds-hero-inner mx-auto max-w-[1080px] px-5">
          <div className="ds-rise">
            <p className="ds-kicker">Full Ranking</p>
            <h1 className="ds-title">总排名 · <em>全部参与者</em></h1>
            <p className="ds-sub">
              名次、正确率、答题量、打卡天数与积分逐行列出。前三名用奖牌标出，你自己那一行会高亮显示。
            </p>
          </div>
          <div className="ds-hero-pills ds-rise">
            <Link href="/leaderboard" className="ds-chip" style={{ textDecoration: "none" }}>
              ← 返回排行榜
            </Link>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[1080px] px-5 pb-24 pt-6">
        <LeaderboardAllClient initialLevel={initialLevel} initialPeriod={initialPeriod} />
      </main>
    </div>
  );
}
