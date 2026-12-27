import { Link } from "next-view-transitions";
import { auth } from "@/lib/auth";
import { SiteHeader } from "@/components/site-header";
import { ReadingGame } from "@/components/arcade/reading-game";

export const dynamic = "force-dynamic";

export default async function ArcadeReadingPage() {
  const session = await auth();

  return (
    <div className="min-h-screen">
      <SiteHeader active="arcade" />
      <main className="arcade-skin mx-auto w-full max-w-[1180px] px-4 pb-20 sm:px-6">
        <section className="pt-7 sm:pt-9">
          <div className="flex flex-wrap items-center gap-3">
            <span className="arc-chip">Arcade</span>
            <span className="arc-pill">限时 45 秒/题</span>
          </div>
          <h1 className="mt-3 font-serif text-[26px] leading-tight g-ink sm:text-[32px]">趣味阅读闯关</h1>
          <p className="mt-2 max-w-[86ch] text-[12.5px] leading-[1.85] g-mute sm:text-[13.5px]">
            从卷库里随机抽 5 道客观题，先读原文再作答。答完立刻给对错与解析；
            超时只在本关计错，不会替你交空答案污染错题本。
          </p>
          <div
            className="mt-5 h-[3px] w-full rounded-full"
            style={{
              background:
                "linear-gradient(90deg, var(--glow-amber), var(--glow-coral) 40%, var(--glow-violet) 75%, transparent)",
              opacity: 0.75,
            }}
            aria-hidden="true"
          />
        </section>

        {session?.user ? (
          <ReadingGame />
        ) : (
          <div className="card-soft mt-6 p-10 text-center">
            <p className="font-serif text-[19px] g-ink">登录后才能开局</p>
            <p className="mx-auto mt-2.5 max-w-[34ch] text-[12.5px] leading-[1.8] g-mute">
              答题成绩要写进错题本与正确率统计，所以需要先登录。
            </p>
            <Link
              href="/login"
              className="btn-tact mt-6 inline-flex"
            >
              去登录
            </Link>
          </div>
        )}
      </main>
    </div>
  );
}
