import { Link } from "next-view-transitions";
import { auth } from "@/lib/auth";
import { SiteHeader } from "@/components/site-header";
import { LeaderboardClient } from "@/components/leaderboard/leaderboard-client";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export const metadata = { title: "排行榜 · 阅栈 AI" };

// 排行榜 + 打卡页
export default async function LeaderboardPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login?next=/leaderboard");

  return (
    <div className="ds-skin min-h-screen">
      <SiteHeader active="leaderboard" />
      <header className="ds-hero">
        <div className="ds-hero-inner mx-auto max-w-[1080px] px-5">
          <div className="ds-rise">
            <p className="ds-kicker">Leaderboard</p>
            <h1 className="ds-title">排行榜 · <em>名次是结果，过程才是路</em></h1>
            <p className="ds-sub">
              四级、六级分开排行，周榜与月榜实时更新。分数之外，这里还标出你在全体参与者里的分位、
              与榜首的差距，以及本月打卡的实际出勤率。
            </p>
          </div>
          <div className="ds-hero-pills ds-rise">
            <span className="ds-pill is-accent"><b>周榜</b>实时</span>
            <span className="ds-pill is-gold"><b>月榜</b>出勤率</span>
            <Link href="/leaderboard/all" className="ds-chip is-on" style={{ textDecoration: "none" }}>
              总排名 →
            </Link>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[1080px] px-5 pb-24 pt-6">
        <LeaderboardClient />
      </main>
    </div>
  );
}