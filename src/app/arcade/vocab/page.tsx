import { Link } from "next-view-transitions";
import { auth } from "@/lib/auth";
import { SiteHeader } from "@/components/site-header";
import { VocabGame } from "@/components/arcade/vocab-game";

export const dynamic = "force-dynamic";

export default async function ArcadeVocabPage() {
  const session = await auth();

  return (
    <div className="min-h-screen">
      <SiteHeader active="arcade" />
      <main className="arcade-skin mx-auto w-full max-w-[1180px] px-4 pb-20 sm:px-6">
        <section className="pt-7 sm:pt-9">
          <div className="flex flex-wrap items-center gap-3">
            <span className="arc-chip">Arcade</span>
            <span className="arc-pill-jade arc-pill">释义四选一</span>
          </div>
          <h1 className="mt-3 font-serif text-[26px] leading-tight g-ink sm:text-[32px]">趣味背单词</h1>
          <p className="mt-2 max-w-[86ch] text-[12.5px] leading-[1.85] g-mute sm:text-[13.5px]">
            题目优先来自你的生词本，生词本不足一局时自动用四级词书高频词补齐，新用户也能直接开局。
            答对 → 间隔拉长；答错或超时 → 10 分钟后再来一遍。一轮 10 词，每题 20 秒，连击有额外加分。
          </p>
          <div
            className="mt-5 h-[3px] w-full rounded-full"
            style={{
              background:
                "linear-gradient(90deg, var(--glow-jade), var(--glow-sky) 45%, var(--glow-violet) 78%, transparent)",
              opacity: 0.75,
            }}
            aria-hidden="true"
          />
        </section>

        {session?.user ? (
          <VocabGame />
        ) : (
          <div className="card-soft mt-6 p-10 text-center">
            <p className="font-serif text-[19px] g-ink">登录后才能开局</p>
            <p className="mx-auto mt-2.5 max-w-[34ch] text-[12.5px] leading-[1.8] g-mute">
              闯关成绩要写回你的生词本记忆曲线，所以需要先登录。
            </p>
            <Link
              href="/login"
              className="btn-tact mt-6 inline-flex"
            >
              去登录
            </Link>
          </div>
        )}

        <p className="mt-5 text-[11.5px] text-ink-mute">
          想换词？<Link href="/vocab" className="text-accent underline-offset-2 hover:underline">去词书导词</Link>
          ，或去
          <Link href="/vocab?tab=import" className="mx-1 text-accent underline-offset-2 hover:underline">
            导入
          </Link>
          自己的词表。
        </p>
      </main>
    </div>
  );
}
