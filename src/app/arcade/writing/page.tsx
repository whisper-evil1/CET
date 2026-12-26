import { Link } from "next-view-transitions";
import { auth } from "@/lib/auth";
import { SiteHeader } from "@/components/site-header";
import { WritingGame } from "@/components/arcade/writing-game";

export const dynamic = "force-dynamic";

export default async function ArcadeWritingPage() {
  const session = await auth();

  return (
    <div className="min-h-screen">
      <SiteHeader active="arcade" />
      <main className="arcade-skin mx-auto w-full max-w-[1180px] px-4 pb-20 sm:px-6">
        <section className="pt-7 sm:pt-9">
          <div className="flex flex-wrap items-center gap-3">
            <span className="arc-chip">Arcade</span>
            <span className="arc-pill-violet arc-pill">逐句点评</span>
          </div>
          <h1 className="mt-3 font-serif text-[26px] leading-tight g-ink sm:text-[32px]">趣味写作 / 翻译</h1>
          <p className="mt-2 max-w-[86ch] text-[12.5px] leading-[1.85] g-mute sm:text-[13.5px]">
            题目取自卷库里的写作与翻译部分。写完点「让 AI 批改」：先给分档，再逐项指出问题，
            最后列出可以直接替换的句子。模型没连通时也会按字数、句长、衔接词、中文标点残留检查。
          </p>
          <div
            className="mt-5 h-[3px] w-full rounded-full"
            style={{
              background:
                "linear-gradient(90deg, var(--glow-violet), var(--glow-coral) 45%, var(--glow-amber) 78%, transparent)",
              opacity: 0.75,
            }}
            aria-hidden="true"
          />
        </section>

        {session?.user ? (
          <WritingGame />
        ) : (
          <div className="card-soft mt-6 p-10 text-center">
            <p className="font-serif text-[19px] g-ink">登录后才能提交批改</p>
            <p className="mx-auto mt-2.5 max-w-[34ch] text-[12.5px] leading-[1.8] g-mute">
              批改按人限流，需要先登录。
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
