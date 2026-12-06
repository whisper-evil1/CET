import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { getAdminEmails } from "@/lib/admin";
import { SiteHeader } from "@/components/site-header";
import { PaperLibrary } from "@/components/paper-library";
import { PaperFilterBar } from "@/components/papers/paper-filter-bar";

export const dynamic = "force-dynamic";

/**
 * 首页 = 学习台。
 *
 * v3 简洁化重排：一屏之内把「今天做什么」和「三条路怎么走」讲完，
 * 试卷库不再平铺 66 条，改为按年份折叠（默认只展开最近一年）。
 * 仍然全部服务端渲染，除顶部导航外零客户端 JS。
 */
export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ level?: string; year?: string; q?: string; full?: string }>;
}) {
  const session = await auth();
  const userId = session?.user?.id ?? null;
  const { level, year, q, full } = await searchParams;

  /**
   * 只有管理员账号被收敛到「用户数据 / 我的」两页；学生与游客照常看学习台。
   *
   * 判定用服务端白名单（ADMIN_EMAILS），前端拿不到名单。
   * 跳转必须带上 sharecode：平台网关按查询参数校验分享码，丢了就是 403。
   */
  const isAdmin = getAdminEmails().has((session?.user?.email ?? "").trim().toLowerCase());
  if (isAdmin) {
    const sp = (await searchParams) as Record<string, string | string[] | undefined>;
    const qs = new URLSearchParams();
    for (const [key, value] of Object.entries(sp ?? {})) {
      if (typeof value === "string") qs.set(key, value);
      else if (Array.isArray(value)) value.forEach((v) => qs.append(key, v));
    }
    const tail = qs.toString();
    redirect(tail ? `/admin?${tail}` : "/admin");
  }

  // 只认 CET4 / CET6，其余当全部
  const activeLevel = level === "CET4" || level === "CET6" ? level : null;

  const papers = await prisma.paper.findMany({
    where: { hidden: false, ...(activeLevel ? { level: activeLevel } : {}) },
    orderBy: { sort: "asc" },
    include: {
      passages: {
        orderBy: { order: "asc" },
        select: {
          id: true,
          title: true,
          section: { select: { type: true } },
          _count: { select: { questions: true } },
        },
      },
    },
  });

  /**
   * 筛选在内存里做：卷库就 66 套，一次取回后过滤比拼十条 where 条件更直观，
   * 也能同时按「题量是否齐全」「年份」「关键词」三个维度叠着筛。
   */
  const questionCountOf = (paper: (typeof papers)[number]) =>
    paper.passages.reduce((sum, p) => sum + p._count.questions, 0);

  /** 副标题按板块汇总：列八段材料名会把一屏塞满，用户其实只关心「有没有听力、多少题」 */
  const sectionsOf = (paper: (typeof papers)[number]) => {
    const by = new Map<string, number>();
    for (const passage of paper.passages) {
      const type = passage.section?.type ?? "reading";
      by.set(type, (by.get(type) ?? 0) + passage._count.questions);
    }
    return by;
  };
  const keyword = (q ?? "").trim().toLowerCase();
  const yearWanted = year && /^\d{4}$/.test(year) ? Number(year) : null;
  const onlyFull = full === "1";

  const visiblePapers = papers.filter((paper) => {
    if (yearWanted && paper.year !== yearWanted) return false;
    if (onlyFull && questionCountOf(paper) < 57) return false;
    if (!keyword) return true;
    const haystack = [
      paper.title,
      paper.level,
      paper.level === "CET4" ? "四级" : "六级",
      paper.year ? `${paper.year}年${paper.month ?? ""}月` : "",
      ...paper.passages.map((p) => p.title ?? ""),
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(keyword);
  });

  const availableYears = Array.from(
    new Set(papers.map((p) => p.year).filter((y): y is number => typeof y === "number")),
  ).sort((a, b) => b - a);

  // 两级各自的卷子数，给 Tab 显示徽标。与列表同口径，排除 hidden 卷。
  const [cet4Count, cet6Count] = await Promise.all([
    prisma.paper.count({ where: { level: "CET4", hidden: false } }),
    prisma.paper.count({ where: { level: "CET6", hidden: false } }),
  ]);

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const [answers, vocabTotal, vocabMastered, favoriteCount] = await Promise.all([
    userId
      ? prisma.answer.findMany({
          where: { userId },
          select: {
            isCorrect: true,
            createdAt: true,
            question: { select: { passage: { select: { paperId: true } } } },
          },
        })
      : Promise.resolve([]),
    userId ? prisma.vocabWord.count({ where: { userId } }) : Promise.resolve(0),
    userId ? prisma.vocabWord.count({ where: { userId, status: "mastered" } }) : Promise.resolve(0),
    userId ? prisma.favorite.count({ where: { userId } }) : Promise.resolve(0),
  ]);

  const answeredByPaper = new Map<string, { answered: number; correct: number }>();
  let todayAnswered = 0;
  for (const answer of answers) {
    const paperId = answer.question.passage.paperId;
    const stat = answeredByPaper.get(paperId) ?? { answered: 0, correct: 0 };
    stat.answered += 1;
    if (answer.isCorrect) stat.correct += 1;
    answeredByPaper.set(paperId, stat);
    if (answer.createdAt >= startOfToday) todayAnswered += 1;
  }

  const totalAnswered = answers.length;
  const totalCorrect = answers.filter((a) => a.isCorrect).length;
  const accuracy = totalAnswered ? Math.round((totalCorrect / totalAnswered) * 100) : 0;

  const [dueVocab, todayCreations, creationCount] = await Promise.all([
    userId
      ? prisma.vocabWord.count({
          where: {
            userId,
            status: "learning",
            OR: [{ dueAt: null }, { dueAt: { lte: new Date() } }],
          },
        })
      : Promise.resolve(0),
    userId
      ? prisma.creation.count({ where: { userId, createdAt: { gte: startOfToday } } })
      : Promise.resolve(0),
    userId ? prisma.creation.count({ where: { userId } }) : Promise.resolve(0),
  ]);

  // 今日任务：背 / 读 / 写各一件
  const tasks = [
    {
      label: dueVocab > 0 ? `复习 ${dueVocab} 个词` : "背单词",
      href: dueVocab > 0 ? "/arcade/vocab" : "/vocab",
      done: dueVocab === 0 && vocabTotal > 0,
    },
    {
      label: todayAnswered > 0 ? `阅读已答 ${todayAnswered} 题` : "限时阅读 5 题",
      href: "/arcade/reading",
      done: todayAnswered >= 5,
    },
    {
      label: todayCreations > 0 ? `今日创作 ${todayCreations} 件` : "改写或创作一次",
      href: "/create",
      done: todayCreations > 0,
    },
  ];
  const doneCount = tasks.filter((t) => t.done).length;

  return (
    <div className="min-h-screen">
      <SiteHeader active="home" />

      <main className="mx-auto max-w-[1180px] px-4 pb-16 sm:px-5">
        {/* ============ Hero：一句话主张 + 三个入口 + 今日进度 ============ */}
        <section className="hero-paper mt-5 rounded-[16px] px-5 py-6 sm:mt-6 sm:px-8 sm:py-8">
          <div className="grid gap-7 lg:grid-cols-[minmax(0,1fr)_248px] lg:gap-10">
            <div className="min-w-0">
              <p className="text-[10px] tracking-[0.24em] text-accent uppercase">
                Read · Write · Tell it in English
              </p>
              <h1 className="mt-3 font-serif text-[28px] leading-[1.22] tracking-tight text-ink sm:text-[36px]">
                用英语，讲好中国故事
              </h1>
              <p className="mt-3 max-w-[42ch] text-[14px] leading-[1.8] text-ink-soft">
                66 套四六级真题，左边读原文、右边答题。背词、闯关、写作三条路并排，哪条短就先补哪条。
              </p>

              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                <Link
                  href="#papers"
                  className="rounded-full bg-ink px-5 py-2.5 text-[14px] text-paper transition-opacity hover:opacity-85"
                >
                  开始刷题
                </Link>
                <Link
                  href="/arcade"
                  className="rounded-full border border-line-soft px-5 py-2.5 text-[14px] text-ink-soft transition-colors hover:border-accent hover:bg-surface hover:text-accent"
                >
                  趣味闯关
                </Link>
                <Link
                  href="/create"
                  className="rounded-full border border-line-soft px-5 py-2.5 text-[14px] text-ink-soft transition-colors hover:border-accent hover:bg-surface hover:text-accent"
                >
                  作品库
                </Link>
              </div>

              {/* 今日进度：三个点，比进度环轻，也更容易一眼扫完 */}
              <div className="mt-6 border-t border-line-soft pt-4">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] tracking-[0.06em] text-ink-mute">今日</span>
                  <span className="font-mono text-[10px] text-ink-mute">{doneCount}/3</span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1.5">
                  {tasks.map((task) => (
                    <Link
                      key={task.label}
                      href={task.href}
                      className="group flex items-center gap-1.5 text-[12px] text-ink-soft transition-colors hover:text-ink"
                    >
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                          task.done ? "bg-correct" : "bg-line"
                        }`}
                        aria-hidden="true"
                      />
                      {task.label}
                    </Link>
                  ))}
                </div>
              </div>
            </div>

            {/* 右栏：登录看自己，未登录看规模 —— 两侧都有内容，卡片不偏沉 */}
            <aside className="flex flex-col rounded-[12px] border border-line bg-surface/75 px-4 py-4">
              {userId ? (
                <>
                  <p className="text-[12px] tracking-[0.14em] text-ink-mute">我的进度</p>
                  <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 lg:grid-cols-1">
                    {[
                      { k: "已作答", v: totalAnswered, u: "题" },
                      { k: "正确率", v: accuracy, u: "%" },
                      { k: "生词", v: vocabTotal, u: "词" },
                      { k: "已掌握", v: vocabMastered, u: "词" },
                    ].map((row) => (
                      <div key={row.k} className="flex items-baseline justify-between">
                        <dt className="text-[12px] text-ink-soft">{row.k}</dt>
                        <dd className="font-serif text-[14px] text-ink">
                          {row.v}
                          <span className="ml-0.5 text-[12px] text-ink-mute">{row.u}</span>
                        </dd>
                      </div>
                    ))}
                  </dl>
                </>
              ) : (
                <>
                  <p className="text-[12px] tracking-[0.14em] text-ink-mute">题库规模</p>
                  <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 lg:grid-cols-1">
                    {[
                      { k: "真题卷", v: `${papers.length || 66}`, u: "套" },
                      { k: "时间跨度", v: "5", u: "年" },
                      { k: "内置词书", v: "3800", u: "词" },
                      { k: "闯关", v: "14", u: "个" },
                    ].map((row) => (
                      <div key={row.k} className="flex items-baseline justify-between">
                        <dt className="text-[12px] text-ink-soft">{row.k}</dt>
                        <dd className="font-serif text-[14px] text-ink">
                          {row.v}
                          <span className="ml-0.5 text-[12px] text-ink-mute">{row.u}</span>
                        </dd>
                      </div>
                    ))}
                  </dl>
                </>
              )}
              <Link
                href={userId ? "/vocab/stats" : "/login"}
                className="mt-auto block border-t border-line-soft pt-3 text-[12px] text-accent transition-opacity hover:opacity-80"
              >
                {userId ? "数据面板 →" : "登录记录进度 →"}
              </Link>
            </aside>
          </div>
        </section>

        {/* ============ 三条学习线 ============ */}
        <section className="mt-8">
          <div className="mb-2.5 flex items-baseline justify-between">
            <h2 className="font-serif text-[20px] text-ink">三条学习线</h2>
            <Link
              href="/arcade"
              className="text-[12px] text-ink-mute transition-colors hover:text-accent"
            >
              全部闯关 →
            </Link>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-3">
            {[
              { href: "/arcade/vocab", seal: "词", name: "背单词", desc: "四选一 · 连对 3 次过关", tint: "tile-jade" },
              { href: "/arcade/reading", seal: "读", name: "阅读闯关", desc: "每题限时 · 答完即判", tint: "tile-amber" },
              { href: "/arcade/writing", seal: "写", name: "写作 / 翻译", desc: "逐句点评 · 附参考译本", tint: "tile-indigo" },
            ].map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="card-soft flex items-center gap-2.5 px-3.5 py-3 transition-colors hover:border-accent/40"
              >
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] font-serif text-[14px] ${item.tint}`}
                >
                  {item.seal}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-serif text-[14px] text-ink">{item.name}</span>
                  <span className="mt-0.5 block truncate text-[12px] text-ink-mute">
                    {item.desc}
                  </span>
                </span>
              </Link>
            ))}
          </div>
        </section>

        {/* ============ 功能板块：与顶部导航同源的入口，卡片形态对齐「背单词」 ============ */}
        <section className="mt-8">
          <div className="mb-2.5 flex items-baseline justify-between">
            <h2 className="font-serif text-[20px] text-ink">功能板块</h2>
            <span className="text-[12px] text-ink-mute">共 9 个入口</span>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-3">
            {[
              { href: "/vocab", seal: "本", name: "生词本", desc: "收藏生词 · 按遗忘曲线复习", tint: "tile-jade" },
              { href: "/solve/photo", seal: "搜", name: "搜题", desc: "拍照或粘贴原文 · 逐句拆解", tint: "tile-amber" },
              { href: "/papers", seal: "卷", name: "试卷库", desc: "66 套真题 · 按年份折叠", tint: "tile-sky" },
              { href: "/mistakes", seal: "错", name: "错题", desc: "做错的自动归档 · 可重练", tint: "tile-rose" },
              { href: "/favorites", seal: "藏", name: "收藏", desc: "句子与题目 · 随时回看", tint: "tile-indigo" },
              { href: "/leaderboard", seal: "榜", name: "排行", desc: "连对榜 · 本周活跃", tint: "tile-sky" },
              { href: "/create/novel", seal: "译", name: "创作 · 小说英译改编", desc: "中文小说 → 英文可读的改编稿", tint: "tile-indigo" },
              { href: "/create/video", seal: "影", name: "创作 · 短视频出海", desc: "中文口播 → Shorts / TikTok 版", tint: "tile-amber" },
              { href: "/profile", seal: "我", name: "我的", desc: "作答记录 · 账号与安全", tint: "tile-jade" },
            ].map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="card-soft flex items-center gap-2.5 px-3.5 py-3 transition-colors hover:border-accent/40"
              >
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] font-serif text-[14px] ${item.tint}`}
                >
                  {item.seal}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-serif text-[14px] text-ink">{item.name}</span>
                  <span className="mt-0.5 block truncate text-[12px] text-ink-mute">{item.desc}</span>
                </span>
              </Link>
            ))}
          </div>
        </section>

        {/* ============ 试卷库：按年份折叠 ============ */}
        <section className="mt-8">
          <PaperLibrary
            papers={visiblePapers}
            answeredByPaper={answeredByPaper}
            cet4Count={cet4Count}
            cet6Count={cet6Count}
            activeLevel={activeLevel}
            basePath="/"
            sectionId="papers"
            years={availableYears}
            totalPapers={papers.length}
          />
        </section>

        {/* ============ 页脚信息：一行收口 ============ */}
        <footer className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-line-soft pt-4 text-[12px] text-ink-mute">
          <span>收藏 {favoriteCount} 题</span>
          <span className="text-line">·</span>
          <span>作品 {creationCount} 件</span>
          <span className="text-line">·</span>
          <span>2021.6 — 2026.6 共 {papers.length} 套</span>
          <Link href="/vocab/stats" className="ml-auto transition-colors hover:text-accent">
            单词数据面板 →
          </Link>
        </footer>
      </main>
    </div>
  );
}
