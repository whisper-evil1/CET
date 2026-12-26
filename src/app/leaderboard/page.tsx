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
    <div className="min-h-screen">
      <SiteHeader active="leaderboard" />
      <main className="glass-scope glass-scope--paper mx-auto max-w-[1080px] px-5 py-8">
        <div className="mb-6">
          <p className="text-[10.5px] tracking-[0.24em] text-accent uppercase">Leaderboard</p>
          <h1 className="mt-1.5 font-serif text-[28px] text-ink">排行榜</h1>
          <p className="mt-2 max-w-[62ch] text-[12.5px] leading-[1.8] text-ink-soft">
            四级、六级分开排行，周榜与月榜实时更新。分数之外，这里还标出你在全体参与者里的分位、
            与榜首的差距，以及本月打卡的实际出勤率 —— 名次是结果，这些才是过程。
          </p>
        </div>
        <LeaderboardClient />
      </main>
    </div>
  );
}