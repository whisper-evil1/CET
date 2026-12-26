import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { SiteHeader } from "@/components/site-header";
import { PhotoSolver } from "@/components/solve/photo-solver";

export const dynamic = "force-dynamic";

/** 拍照搜题：用户遇到不会的题，拍照上传由 Agent 识别并解答（不是刷题）。 */
export default async function PhotoSolvePage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login?next=/solve/photo");

  return (
    <div className="ds-skin min-h-screen">
      <SiteHeader active="solve" />
      <header className="ds-hero">
        <div className="ds-hero-inner mx-auto max-w-[1080px] px-5">
          <div className="ds-rise">
            <p className="ds-kicker">Photo Solve</p>
            <h1 className="ds-title">
              不会的题，<em>拍下来讲给你听</em>
            </h1>
            <p className="ds-sub">
              拍照或上传题目截图，Agent 会识别题干、分步解答并标出易错点。
              看不清时会请你补拍，不会硬猜答案。图片只用于本次识别，不留存。
            </p>
          </div>
          <div className="ds-hero-pills ds-rise">
            <span className="ds-pill is-accent"><b>AI</b>分步讲解</span>
            <span className="ds-pill is-jade"><b>不硬猜</b>低置信补拍</span>
            <span className="ds-pill is-sky"><b>不留存</b>仅本次识别</span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1080px] px-5 pb-24">
        <PhotoSolver />
      </main>
    </div>
  );
}
