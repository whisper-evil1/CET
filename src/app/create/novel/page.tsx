import { Link } from "next-view-transitions";
import { auth } from "@/lib/auth";
import { SiteHeader } from "@/components/site-header";
import { NovelStudio } from "@/components/create/novel-studio";

export const dynamic = "force-dynamic";

export default async function CreateNovelPage({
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
        <section className="cs-page-head" aria-label="小说英译改编">
          <span className="cs-watermark cs-watermark-a" aria-hidden="true">译</span>
          <div className="cs-page-head-inner">
            <div className="flex flex-wrap items-center gap-2.5">
              <Link href="/create" className="cs-back">← 创作平台</Link>
              <span className="cs-tag-pill cs-tag-rose">小说英译改编</span>
            </div>
            <h1>
              中文一段，
              <span className="cs-grad">英文一段</span>
            </h1>
            <p className="cs-hero-lead">
              不是逐字直译，是按英语读者的阅读习惯改写：保留情节与人物关系，
              处理称谓、节令、俗语，把中文的长句拆成英语能读下去的节奏。
            </p>
            <div className="cs-band" aria-hidden="true" />
          </div>
        </section>

        <div className="mx-auto max-w-[1180px] px-4 pb-20 sm:px-5">
          {session?.user ? (
            <NovelStudio workId={id} />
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
