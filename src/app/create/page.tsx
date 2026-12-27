import { Link } from "next-view-transitions";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { SiteHeader } from "@/components/site-header";
import { CreateHub, type HubWork } from "@/components/create/create-hub";
import { CreationShowcase } from "@/components/create/creation-showcase";

export const dynamic = "force-dynamic";

function previewOf(kind: string, output: string): string {
  try {
    const data = JSON.parse(output) as Record<string, unknown>;
    if (kind === "novel") {
      const paragraphs = Array.isArray(data.paragraphs) ? data.paragraphs : [];
      const first = paragraphs[0] as { en?: string; zh?: string } | undefined;
      return ((first?.en || first?.zh || "") as string).slice(0, 90);
    }
    const hooks = Array.isArray(data.hooks) ? data.hooks : [];
    const first = typeof hooks[0] === "string" ? (hooks[0] as string) : "";
    return first.slice(0, 90) || String(data.coverText ?? "").slice(0, 90);
  } catch {
    return "";
  }
}

/**
 * 创作中心首页。
 *
 * 视觉：温纸学术光带 v3「创作台」（与生词本「词典编纂室」、学子课桌同族），
 * 大字水印 + 转化台叠纸 + 入口门预览条，整页纸感统一。
 * 文案与功能不变；能力标注是真实能力，不是编造的指标。
 */
export default async function CreateHubPage() {
  const session = await auth();
  const userId = session?.user?.id ?? null;

  const rows: HubWork[] = userId
    ? (
        await prisma.creation.findMany({
          where: { userId },
          orderBy: { updatedAt: "desc" },
          take: 24,
          select: { id: true, kind: true, title: true, createdAt: true, output: true },
        })
      ).map((row) => ({
        id: row.id,
        kind: row.kind,
        title: row.title,
        createdAt: row.createdAt.toISOString(),
        preview: previewOf(row.kind, row.output),
      }))
    : [];

  return (
    <div className="min-h-screen">
      <SiteHeader active="create" />
      <main className="create-skin">
        {/* ── 创作台 Hero ── */}
        <section className="cs-stage" aria-label="创作台">
          <span className="cs-watermark cs-watermark-a" aria-hidden="true">译</span>
          <span className="cs-watermark cs-watermark-b" aria-hidden="true">影</span>
          <span className="cs-orb cs-orb-a" aria-hidden="true" />
          <span className="cs-orb cs-orb-b" aria-hidden="true" />
          <span className="cs-orb cs-orb-c" aria-hidden="true" />

          <div className="cs-stage-inner cs-stage-grid">
            <div>
              <span className="cs-chip cs-rise">
                <i className="cs-chip-dot" aria-hidden="true" />
                Creation Studio
              </span>
              <h1 className="cs-rise cs-rise-2">
                用英语，
                <br />
                <span className="cs-grad">讲好中国故事</span>
              </h1>
              <span className="cs-kicker-en cs-rise cs-rise-2" aria-hidden>
                Tell China&apos;s stories to the world
              </span>
              <p className="cs-hero-lead cs-rise cs-rise-3">
                学习 × 创作 × 连接世界。把中文小说改成海外读得懂的英文，把国内短视频转成可发布的英文成片。
                生成结果自动存进作品库，随时回来接着改。
              </p>
              <div className="cs-hero-stats cs-rise cs-rise-4" aria-label="创作能力">
                <span className="cs-stat-pill"><b>2</b> 条创作流水线</span>
                <span className="cs-stat-pill"><b>段级</b> 中英对照</span>
                <span className="cs-stat-pill"><b>秒级</b> 分镜脚本</span>
                <span className="cs-stat-pill"><b>一键</b> 导出发布包</span>
              </div>
            </div>

            {/* 转化台：右侧视觉锚点，用叠纸展示「中文 → 英文」形态 */}
            <aside className="cs-hero-side cs-rise cs-rise-3" aria-label="创作转化台">
              <div className="cs-desk">
                <div className="cs-desk-head">
                  <p className="cs-desk-title">转化台 · 实时产出形态</p>
                  <span className="cs-desk-badge">ZH → EN</span>
                </div>

                <div className="cs-desk-stack">
                  <div className="cs-desk-paper cs-desk-zh">
                    <span className="cs-desk-label">ZH · 原稿</span>
                    <p className="cs-desk-line mid" aria-hidden />
                    <p className="cs-desk-line" aria-hidden />
                    <p className="cs-desk-line short" aria-hidden />
                    <p className="cs-desk-line mid" aria-hidden />
                    <p className="cs-desk-line" aria-hidden />
                  </div>
                  <div className="cs-desk-bridge" aria-hidden>
                    <span>→</span>
                    <em>EN</em>
                  </div>
                  <div className="cs-desk-paper cs-desk-en">
                    <span className="cs-desk-label">EN · 改编</span>
                    <p className="cs-desk-line" aria-hidden />
                    <p className="cs-desk-line mid" aria-hidden />
                    <p className="cs-desk-line short" aria-hidden />
                    <p className="cs-desk-line" aria-hidden />
                    <p className="cs-desk-line mid" aria-hidden />
                  </div>
                </div>

                <div className="cs-desk-chips">
                  <span className="cs-desk-chip"><i />段级对照</span>
                  <span className="cs-desk-chip"><i />分镜脚本</span>
                  <span className="cs-desk-chip"><i />发布包导出</span>
                </div>

                <span className="cs-seal" aria-hidden>创</span>
              </div>
            </aside>
          </div>

          {/* 双入口：舞台上的创作大门 */}
          <div className="cs-stage-inner">
            <div className="cs-doors cs-rise cs-rise-4" aria-label="创作平台入口">
              <Link href="/create/novel" className="hub-entry hub-entry-novel">
                <div className="hub-entry-preview" aria-hidden>
                  <div className="pv-paper pv-zh">
                    <span className="pv-tag">ZH</span>
                    <p className="pv-line mid" />
                    <p className="pv-line" />
                    <p className="pv-line short" />
                  </div>
                  <span className="pv-arrow">→</span>
                  <div className="pv-paper pv-en">
                    <span className="pv-tag">EN</span>
                    <p className="pv-line" />
                    <p className="pv-line mid" />
                    <p className="pv-line short" />
                  </div>
                </div>
                <div className="hub-entry-body">
                  <div className="hub-entry-top">
                    <span className="hub-entry-eyebrow">NOVEL · TRANSLATION</span>
                    <span className="hub-entry-mark" aria-hidden>译</span>
                  </div>
                  <div className="hub-entry-main">
                    <h2 className="hub-entry-title">小说翻译创作</h2>
                    <p className="hub-entry-lead">
                      把中国故事翻译成世界语言<br className="hidden sm:block" />让世界读懂中国
                    </p>
                    <div className="hub-entry-chips" aria-hidden>
                      <span>段级对照</span>
                      <span>专名表</span>
                      <span>改编说明</span>
                    </div>
                  </div>
                  <div className="hub-entry-foot">
                    <span className="hub-entry-cta">开始创作 →</span>
                    <span className="hub-entry-deco" aria-hidden>书</span>
                  </div>
                </div>
              </Link>

              <Link href="/create/video" className="hub-entry hub-entry-video">
                <div className="hub-entry-preview" aria-hidden>
                  <div className="pv-paper" style={{ gridColumn: "1 / -1", display: "grid", gap: 8 }}>
                    <span className="pv-tag">STORYBOARD · 30s</span>
                    <div className="pv-story">
                      <div className="pv-frame" data-sec="0-3s" />
                      <div className="pv-frame" data-sec="3-12s"><span className="pv-play" /></div>
                      <div className="pv-frame" data-sec="12-30s" />
                    </div>
                  </div>
                </div>
                <div className="hub-entry-body">
                  <div className="hub-entry-top">
                    <span className="hub-entry-eyebrow">SHORT VIDEO · GLOBAL</span>
                    <span className="hub-entry-mark" aria-hidden>影</span>
                  </div>
                  <div className="hub-entry-main">
                    <h2 className="hub-entry-title">短视频出海创作</h2>
                    <p className="hub-entry-lead">
                      把精彩的中国内容<br className="hidden sm:block" />制作成全球可发布的视频
                    </p>
                    <div className="hub-entry-chips hub-entry-chips-video" aria-hidden>
                      <span>开场钩子</span>
                      <span>秒级分镜</span>
                      <span>发布包</span>
                    </div>
                  </div>
                  <div className="hub-entry-foot">
                    <span className="hub-entry-cta">开始创作 →</span>
                    <span className="hub-entry-deco" aria-hidden>影</span>
                  </div>
                </div>
              </Link>
            </div>
          </div>
        </section>

        {/* 纸感内容区 */}
        <div className="mx-auto max-w-[1180px] px-4 pb-20 sm:px-5">
          <CreationShowcase
            heading="做出来是什么样"
            note="效果示例 + 创作教程 · 不用点进工作台就能看懂产出长什么样"
          />
          <CreateHub works={rows} signedIn={Boolean(userId)} />
        </div>
      </main>
    </div>
  );
}
