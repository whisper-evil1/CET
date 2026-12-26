import { Link } from "next-view-transitions";
import { SiteHeader } from "@/components/site-header";

/**
 * 配对四连的外壳页（服务端组件）。
 *
 * 四个游戏页除了标题、标签、一句说明之外完全一样（顶栏 + 页头 + 游戏区 + 页脚提示），
 * 写四遍就会四处漂移。这里收成一处，页面文件只留「这一关是什么」。
 *
 * 不用 "use client"：这里没有任何交互，套上客户端指令会把它变成 client bundle 的一部分，
 * 白白多打一份 SiteHeader。
 */
export function GamePage({
  title,
  tag,
  desc,
  footer,
  children,
}: {
  title: string;
  tag: string;
  desc: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen">
      <SiteHeader active="arcade" />
      <main className="arcade-skin mx-auto w-full max-w-[1180px] px-4 pb-20 sm:px-6">
        <section className="pt-7 sm:pt-9">
          <div className="flex flex-wrap items-center gap-3">
            <span className="arc-chip">Arcade</span>
            <span className="arc-pill">{tag}</span>
          </div>
          <h1 className="mt-3 font-serif text-[26px] leading-tight g-ink sm:text-[32px]">{title}</h1>
          <p className="mt-2 max-w-[56ch] text-[12.5px] leading-[1.85] g-mute sm:text-[13.5px]">{desc}</p>
          {/* 页头下方一道暖色光带，把「游戏区」和导航分开 */}
          <div
            className="mt-5 h-[3px] w-full rounded-full"
            style={{
              background:
                "linear-gradient(90deg, var(--glow-coral), var(--glow-amber) 40%, var(--glow-violet) 75%, transparent)",
              opacity: 0.75,
            }}
            aria-hidden="true"
          />
        </section>

        {children}

        <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] g-mute">
          <Link href="/arcade" className="g-blue font-medium hover:underline">
            ← 回游戏厅
          </Link>
          {footer}
        </div>
      </main>
    </div>
  );
}

/** 未登录时的统一挡板：四个游戏都要写回记忆曲线，所以都需要账号 */
export function LoginGate({ what }: { what: string }) {
  return (
    <div className="card-soft mt-6 p-10 text-center">
      <p className="font-serif text-[19px] g-ink">登录后才能开局</p>
      <p className="mx-auto mt-2.5 max-w-[38ch] text-[12.5px] leading-[1.8] g-mute">
        {what}的成绩要写回你的生词本记忆曲线，所以需要先登录。
      </p>
      <Link href="/login?next=/arcade" className="btn-tact mt-6 inline-flex">
        去登录
      </Link>
    </div>
  );
}
