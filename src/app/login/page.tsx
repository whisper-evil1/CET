import { Suspense } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { StarTrail } from "@/components/auth/star-trail";
import { HeroTagline } from "@/components/auth/hero-tagline";
import { WordGalaxy } from "@/components/auth/word-galaxy";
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
      {/* 全屏氛围层：星点闪烁铺满整屏（右栏透过玻璃卡看是柔化星斑），
          指针划过留流星拖尾，双击任意位置划过流星 */}
      <StarTrail />
      {/* 单词银河：斜放的椭圆轨道上两圈英文单词缓慢自转，停在某个词上 1.5s
          该词加粗变红褐并停转；位于文案与玻璃卡之下，不遮挡它们 */}
      <WordGalaxy />

      {/* 左侧：说清楚这个产品是什么，登录页也不浪费。 */}
      <section className="auth-stage hidden border-r border-line p-12 md:flex">

        <div className="auth-content flex w-full flex-col justify-between">
          <div>
            <p className="font-serif text-[21px] leading-none tracking-tight text-ink">左文右题</p>
            <p className="mt-2 text-[12px] tracking-[0.26em] text-ink-mute uppercase">
              CET Reading Practice
            </p>
          </div>

          <div>
            <HeroTagline />
            <p className="mt-4 max-w-[42ch] text-[13.5px] leading-[1.9] text-ink-soft">
              阅读让我们理解语言，也让我们理解世界。从一篇篇真题出发，在词句中积累，在思考中沉淀，让每一次练习都有迹可循。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {["两栏独立滚动", "生词自动复习", "词书自建", "私密笔记"].map((tag) => (
              <span key={tag} className="auth-tag">
                {tag}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* 右侧：暖色光晕上浮一张透明视窗玻璃卡，表单与切换都收在里面；
          演示账号链接由 LoginForm 压在卡片下方 */}
      <section className="auth-right flex flex-col items-center justify-center px-4 py-8 sm:px-6">
        <Suspense fallback={null}>
          <LoginForm nextPath={next ?? "/"} initialMode={wantsCloudSession ? "otp" : "login"} />
        </Suspense>
      </section>
    </main>
  );
}
