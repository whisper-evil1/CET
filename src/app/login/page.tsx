import { Suspense } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { LoginForm } from "./login-form";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; mode?: string }>;
}) {
  const session = await auth();
  const { next, mode } = await searchParams;

  /**
   * mode=otp 是「已登录用户补建云会话」的入口。
   *
   * 云模型的调用身份来自云服务登录态，而本站的邮箱密码登录不会建立云会话。
   * 已登录的人想用真模型，只能再走一次验证码登录 —— 这种情况下不能把他
   * 重定向回首页，否则永远点不到那个表单。
   */
  const wantsCloudSession = mode === "otp";
  if (session?.user && !wantsCloudSession) redirect(next && next.startsWith("/") ? next : "/");

  return (
    <main className="grid min-h-screen md:grid-cols-[1fr_minmax(420px,46%)]">
      {/* 左侧：说清楚这个产品是什么，登录页也不浪费 */} 
      <section className="hidden flex-col justify-between border-r border-line bg-paper p-12 md:flex">
        <div>
          <p className="font-serif text-[15px] tracking-tight text-ink">左文右题</p>
          <p className="mt-1 text-[10.5px] tracking-[0.24em] text-ink-mute uppercase">
            CET Reading Practice
          </p>
        </div>

        <div>
          <h1 className="max-w-[18ch] font-serif text-[36px] leading-[1.2] text-ink">
            刷题的时候，
            <br />
            别再来回翻页了。
          </h1>
          <p className="mt-5 max-w-[42ch] text-[13.5px] leading-[1.9] text-ink-soft">
            六十六套四六级真题，左边文章、右边题目，各滚各的。点单词即查，查过的自动进生词本，
            按记忆曲线回来找你。读累了换背单词，写累了去做一次中译英——不逼你按顺序来。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-[11.5px] text-ink-mute">
          <span>两栏独立滚动</span>
          <span className="h-3 w-px bg-line" />
          <span>生词自动复习</span>
          <span className="h-3 w-px bg-line" />
          <span>词书自建</span>
          <span className="h-3 w-px bg-line" />
          <span>私密笔记</span>
        </div>
      </section>

      {/* 右侧：表单 */}
      <section className="flex items-center justify-center px-6 py-12">
        <Suspense fallback={null}>
          <LoginForm nextPath={next ?? "/"} initialMode={wantsCloudSession ? "otp" : "login"} />
        </Suspense>
      </section>
    </main>
  );
}
