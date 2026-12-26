import { Link } from "next-view-transitions";
import { auth } from "@/lib/auth";
import { SiteHeader } from "@/components/site-header";
import { VideoStudio } from "@/components/create/video-studio";

export const dynamic = "force-dynamic";

export default async function CreateVideoPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  const session = await auth();
  const { id } = await searchParams;

  return (
    <div className="min-h-screen">
      <SiteHeader active="create" />
      <main className="create-skin">
        <section className="cs-page-head" aria-label="短视频出海">
          <span className="cs-watermark cs-watermark-b" aria-hidden="true">影</span>
          <div className="cs-page-head-inner">
            <div className="flex flex-wrap items-center gap-2.5">
              <Link href="/create" className="cs-back">← 创作平台</Link>
              <span className="cs-tag-pill cs-tag-sky">短视频出海</span>
            </div>
            <h1>
              一条中文口播，
              <span className="cs-grad">两种海外平台</span>
            </h1>
            <p className="cs-hero-lead">
              按平台的节奏重写：TikTok 前三秒就要给钩子，YouTube Shorts 的标题还得带检索词。
              产出是可拍可剪的英文发布包，不是视频文件。
            </p>
            <div className="cs-band cs-band-video" aria-hidden="true" />
          </div>
        </section>

        <div className="mx-auto max-w-[1180px] px-4 pb-20 sm:px-5">
          {session?.user ? (
            <VideoStudio workId={id} />
          ) : (
            <div className="cs-panel mt-6 p-10 text-center">
              <p className="font-serif text-[19px] text-ink">登录后才能生成与保存</p>
              <p className="mx-auto mt-2.5 max-w-[34ch] text-[12.5px] leading-[1.8] text-ink-mute">
                生成按人限流，作品存在你自己的作品库里。
              </p>
              <Link href="/login" className="cs-generate mt-6 inline-flex" style={{ width: "auto", padding: "10px 28px" }}>
                去登录
              </Link>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
