import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { getAdminEmails } from "@/lib/admin";
import { SiteHeader } from "@/components/site-header";
import { HeroArt } from "@/components/hero-art";

export const dynamic = "force-dynamic";

/**
 * 首页 = 学习台。
 *
 * v4：试卷库从首页撤掉。
 * 顶部导航本来就有「试卷库」独立页（/papers），同一个 66 行列表在首页再铺一遍
 * 既重复又把人往下拖 —— 首页的职责是「今天从哪开始」，不是「把题库背下来」。
 * 撤掉之后腾出来的空间用来把入口做成有主次的三段：
 * 三条学习线（大卡）→ 学习工具（bento，生词本带进度）→ 创作（两张宽卡）。
 */
export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await auth();
  const userId = session?.user?.id ?? null;

  /**
   * 把当前查询参数原样拼回来。
   * 平台网关按查询参数校验分享码（sharecode），任何服务端跳转丢了它就是 403。
   */
  const sp = (await searchParams) ?? {};
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(sp)) {
    if (typeof value === "string") qs.set(key, value);
    else if (Array.isArray(value)) value.forEach((v) => qs.append(key, v));
  }
  const queryTail = qs.toString();

  /**
   * 网站打开默认进登录页：未登录访客访问首页先落到 /login，
   * 登录成功后由登录页再带回首页（管理员带回 /admin）。
   */
  if (!session?.user) {
    redirect(queryTail ? `/login?${queryTail}` : "/login");
  }

  /**
   * 只有管理员账号被收敛到「用户数据 / 我的」两页；学生照常看学习台。
   *
   * 判定用服务端白名单（ADMIN_EMAILS），前端拿不到名单。
   */
  const isAdmin = getAdminEmails().has((session?.user?.email ?? "").trim().toLowerCase());
  if (isAdmin) {
    redirect(queryTail ? `/admin?${queryTail}` : "/admin");
  }

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  /**
   * 首页不再渲染卷库，所以只数一个总数给 Hero / 页脚用，
   * 不再把 66 套卷连 passages 一起拉回内存。
   */
  const [paperTotal, answers, vocabTotal, vocabMastered, favoriteCount] = await Promise.all([
    prisma.paper.count({ where: { hidden: false } }),
    userId
      ? prisma.answer.findMany({
          where: { userId },
          select: { isCorrect: true, createdAt: true },
        })
      : Promise.resolve([]),
    userId ? prisma.vocabWord.count({ where: { userId } }) : Promise.resolve(0),
    userId ? prisma.vocabWord.count({ where: { userId, status: "mastered" } }) : Promise.resolve(0),
    userId ? prisma.favorite.count({ where: { userId } }) : Promise.resolve(0),
  ]);

  let todayAnswered = 0;
  let totalCorrect = 0;
  for (const answer of answers) {
    if (answer.isCorrect) totalCorrect += 1;
    if (answer.createdAt >= startOfToday) todayAnswered += 1;
  }

  const totalAnswered = answers.length;
  const accuracy = totalAnswered ? Math.round((totalCorrect / totalAnswered) * 100) : 0;
  const wrongCount = totalAnswered - totalCorrect;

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
  const vocabRatio = vocabTotal ? Math.round((vocabMastered / vocabTotal) * 100) : 0;

  /**
   * Hero 右栏的四个数：登录看自己，游客看题库规模。
   *
   * 原来是一列四个「标签 ……… 数字」的 dl，在 248px 的窄栏里像一张没填完的表单，
   * 数字右对齐还被挤到框边。改成 2×2 的数据格：数字在上、标签在下，
   * 四个量一眼扫完，不用左右来回跳。
   *
   * ratio 只给「有真实分母」的格：正确率的分母是总作答数，已掌握的分母是词库总量。
   * 已作答 / 生词是绝对计数，硬凑一个分母就是编数据，所以留 null，格子里不画刻度。
   * 刻度色跟着语义走：正确率走朱砂（与错题卡的准确率条同色），已掌握走墨绿。
   */
  const statCells = userId
    ? [
        { k: "已作答", v: totalAnswered, u: "题", ratio: null as number | null, color: "" },
        { k: "正确率", v: accuracy, u: "%", ratio: totalAnswered ? accuracy : null, color: "var(--color-accent)" },
        { k: "生词", v: vocabTotal, u: "词", ratio: null as number | null, color: "" },
        { k: "已掌握", v: vocabMastered, u: "词", ratio: vocabTotal ? vocabRatio : null, color: "var(--color-correct)" },
      ]
    : [
        { k: "真题卷", v: paperTotal, u: "套", ratio: null as number | null, color: "" },
        { k: "时间跨度", v: 5, u: "年", ratio: null as number | null, color: "" },
        { k: "内置词书", v: 3800, u: "词", ratio: null as number | null, color: "" },
        { k: "闯关", v: 14, u: "个", ratio: null as number | null, color: "" },
      ];

  const cardHover =
    "transition duration-300 hover:-translate-y-0.5 hover:border-accent/30 hover:shadow-[0_2px_4px_rgba(40,32,20,0.05),0_20px_44px_-26px_rgba(40,32,20,0.42)]";

  return (
    <div className="min-h-screen">
      <SiteHeader active="home" />

      {/* glass-scope 铺在 main 上而不是单给工具区：::before 是 fixed + z-index:-1，
          挂在后置 section 上会把光斑盖到上面的 Hero 文字上；挂在 main 上才是「整页背后」，
          Hero 自己的 paper 渐变照旧压在上面，只有玻璃卡会把这些光斑折射出来。 */}
      <main className="glass-scope glass-scope--paper mx-auto max-w-[1180px] px-4 pb-16 sm:px-5">
        {/* ============ Hero：一句话主张 + 三个入口 + 今日进度 ============ */}
        <section className="hero-paper glass-card mt-5 rounded-[16px] px-5 py-6 sm:mt-6 sm:px-8 sm:py-8">
          <div className="grid gap-7 lg:grid-cols-[minmax(0,1fr)_248px] lg:gap-10">
            <div className="relative min-w-0">
              {/* 右上的自绘图示：只在 lg 出现。
                  lg 下左栏可用宽度 ≈892px，而正文上限 34rem=544px，右端空出 ≈300px，
                  260px 的图示正好落进去 —— 不用改任何既有排版，也不挤压文字。
                  小于 lg 时左栏被压窄，硬塞会撞标题，直接隐藏。 */}
              <HeroArt className="pointer-events-none absolute -top-1 right-0 hidden w-[260px] text-ink-mute/70 lg:block" />
              <p className="text-[10px] tracking-[0.24em] text-accent uppercase">
                Read · Write · Tell it in English
              </p>
              <h1 className="mt-3 font-serif text-[28px] leading-[1.22] tracking-tight text-ink sm:text-[36px]">
                用英语，讲好中国故事
              </h1>
              {/* Hero 题词：用户指定的两句，按原句断行，不拆句、不改字。
                  行高放到 1.9，两句之间靠 <br /> 留白，读起来像题在扉页上的话。 */}
              <p className="mt-3.5 max-w-[34rem] text-[14px] leading-[1.9] text-ink-soft">
                每一次阅读，都是与世界的一次对话；每一次积累，都是向更远处的一次抵达。
                <br />
                让英语成为看见世界的另一扇窗，让努力拥有通往未来的力量。
              </p>

              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                <Link
                  href="/papers"
                  className="btn-game-lg"
                >
                  开始刷题
                </Link>
                <Link
                  href="/arcade"
                  className="btn-game-ghost-lg"
                >
                  趣味闯关
                </Link>
                <Link
                  href="/create"
                  className="btn-game-ghost-lg"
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

            {/* 右栏：一块「成绩单」。登录看自己，未登录看规模 —— 两侧都有内容，卡片不偏沉。
                这里刻意不用 .glass-card：Hero 已经是玻璃卡，卡里再嵌一层 backdrop-filter
                在手机上会叠两次模糊，滚动直接掉帧。改成「玻璃里挖出来的凹槽」，视觉上更对。 */}
            <aside className="glass-inset flex flex-col self-start p-4 pb-5">
              <div className="flex items-baseline justify-between">
                <p className="text-[11px] tracking-[0.16em] text-ink-mute">
                  {userId ? "我的进度" : "题库规模"}
                </p>
                <span className="font-mono text-[10px] tracking-[0.06em] text-ink-mute/65">
                  {userId ? `今日 ${doneCount}/3` : "2021—2026"}
                </span>
              </div>

              {/* 发丝线用 gap-px + 底色画：一层外框就是一张成绩表，比给每格描四条边干净。
                  窄栏两列，Hero 折成单列的平板宽度四列 —— 四格并排比 2×2 更省高度。 */}
              <div className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-[10px] border border-white/55 bg-[rgba(60,48,40,0.1)] sm:grid-cols-4 lg:grid-cols-2">
                {statCells.map((cell) => (
                  <div key={cell.k} className="bg-white/45 px-3 py-2.5">
                    <p className="flex items-baseline gap-1 font-serif text-[23px] leading-none tracking-tight text-ink tabular-nums sm:text-[26px] lg:text-[23px]">
                      {cell.v}
                      <span className="text-[11px] font-normal tracking-normal text-ink-mute">
                        {cell.u}
                      </span>
                    </p>
                    <p className="mt-1.5 text-[10px] tracking-[0.1em] text-ink-mute">{cell.k}</p>
                    {/* 比例量：一格 2px 的发丝刻度，只在有真实分母时出现。
                        没有它，23px 的数字只是一串读数；有了它，「68%」才知道离满分还有多远。
                        外槽恒定占 2px（哪怕这格不画轨），四格底边才对得齐 ——
                        让空比例格塌掉 10px 会在 2×2 里露出生硬的错位。
                        0% 不画空轨：一根淡灰线在小格里读起来像分隔线，而「0 词」已经说清了。 */}
                    <span className="mt-2 block h-[2px] w-full" aria-hidden="true">
                      {cell.ratio !== null && cell.ratio > 0 && (
                        <span className="block h-full w-full overflow-hidden rounded-full bg-[rgba(60,48,40,0.1)]">
                          <span
                            className="block h-full rounded-full transition-[width] duration-700"
                            style={{ width: `${cell.ratio}%`, background: cell.color }}
                          />
                        </span>
                      )}
                    </span>
                  </div>
                ))}
              </div>

              <Link
                href={userId ? "/insights" : "/login"}
                className="group mt-4 flex items-center justify-between rounded-[9px] border border-accent/20 bg-accent-soft/55 px-3 py-2 text-[11px] text-accent transition-colors hover:border-accent/40 hover:bg-accent-soft"
              >
                <span>{userId ? "学习看板" : "登录记录进度"}</span>
                <span
                  aria-hidden="true"
                  className="transition-transform duration-200 group-hover:translate-x-0.5"
                >
                  →
                </span>
              </Link>
            </aside>
          </div>
        </section>

        {/* ============ 三条学习线：三张竖卡，序号 + 大色块，比原来的一行小条更有分量 ============ */}
        <section className="mt-10">
          <div className="mb-3 flex items-baseline justify-between border-b border-line-soft pb-2.5">
            <div className="flex items-baseline gap-2.5">
              <span className="font-mono text-[10px] tracking-[0.2em] text-ink-mute/55">01</span>
              <h2 className="font-serif text-[20px] text-ink">今天从哪条线开始</h2>
            </div>
            <Link
              href="/arcade"
              className="text-[12px] text-ink-mute transition-colors hover:text-accent"
            >
              全部闯关 →
            </Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              { href: "/arcade/vocab", seal: "词", name: "背单词", desc: "四选一 · 连对 3 次过关", tint: "tile-jade" },
              { href: "/arcade/reading", seal: "读", name: "阅读闯关", desc: "每题限时 · 答完即判", tint: "tile-amber" },
              { href: "/arcade/writing", seal: "写", name: "写作 / 翻译", desc: "逐句点评 · 附参考译本", tint: "tile-indigo" },
            ].map((item, index) => (
              <Link
                key={item.href}
                href={item.href}
                className={`group relative flex flex-col overflow-hidden rounded-[18px] border border-line bg-surface p-5 shadow-soft ${cardHover}`}
              >
                {/* 右下角的淡印：卡片只有三行字，留白靠它压住，不然像没做完 */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-6 -right-1 select-none font-serif text-[88px] leading-none text-ink/[0.045]"
                >
                  {item.seal}
                </span>
                <div className="relative z-[1] flex items-start justify-between">
                  <span
                    className={`flex h-11 w-11 items-center justify-center rounded-[12px] font-serif text-[19px] transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-105 ${item.tint}`}
                  >
                    {item.seal}
                  </span>
                  <span className="font-mono text-[10px] tracking-[0.2em] text-ink-mute/60">
                    0{index + 1}
                  </span>
                </div>
                <span className="relative z-[1] mt-4 font-serif text-[17px] text-ink">{item.name}</span>
                <span className="relative z-[1] mt-1.5 text-[12px] leading-[1.7] text-ink-mute">
                  {item.desc}
                </span>
                <span className="relative z-[1] mt-auto pt-4 text-[12px] text-accent/55 transition-all duration-200 group-hover:translate-x-0.5 group-hover:text-accent">
                  进入 →
                </span>
              </Link>
            ))}
          </div>
        </section>

        {/* ============ 学习工具：bento 布局，两张主卡各占半行，其余按 2/2/2 与 3/3 排 ============ */}
        <section className="mt-10">
          <div className="mb-3 flex items-baseline justify-between border-b border-line-soft pb-2.5">
            <div className="flex items-baseline gap-2.5">
              <span className="font-mono text-[10px] tracking-[0.2em] text-ink-mute/55">02</span>
              <h2 className="font-serif text-[20px] text-ink">学习工具</h2>
            </div>
            <span className="text-[12px] text-ink-mute">七个入口，都在导航里</span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            {/* 主卡 1：生词本 —— 唯一带进度的卡，给两条轨宽 */}
            <Link
              href="/vocab"
              className="group relative flex flex-col gap-4 tool-glass glass-card px-5 py-5 sm:col-span-2 lg:col-span-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="tile-jade flex h-10 w-10 shrink-0 items-center justify-center rounded-[11px] font-serif text-[17px] transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-105">
                    本
                  </span>
                  <div className="min-w-0">
                    <p className="font-serif text-[16px] text-ink">生词本</p>
                    <p className="mt-0.5 truncate text-[12px] text-ink-mute">
                      收藏生词 · 按遗忘曲线复习
                    </p>
                  </div>
                </div>
                {dueVocab > 0 && (
                  <span className="shrink-0 rounded-full bg-accent-soft px-2.5 py-1 text-[11px] text-accent">
                    待复习 {dueVocab}
                  </span>
                )}
              </div>

              <div>
                {vocabTotal > 0 ? (
                  <>
                    <div className="flex items-baseline justify-between text-[11px] text-ink-mute">
                      <span>
                        已掌握 {vocabMastered} / {vocabTotal} 词
                      </span>
                      <span className="font-mono">{vocabRatio}%</span>
                    </div>
                    <div className="mt-2 h-[5px] w-full overflow-hidden rounded-full bg-line-soft">
                      <div
                        className="h-full rounded-full bg-correct transition-[width] duration-700"
                        style={{ width: `${vocabRatio}%` }}
                      />
                    </div>
                  </>
                ) : (
                  /* 0/0 时画一条空进度轨等于画一条分隔线，看不出「进度」；换成一句可执行的提示 */
                  <p className="text-[11px] text-ink-mute">还没有生词，阅读时点词即可收进来</p>
                )}
              </div>
            </Link>

            {/* 主卡 2：错题 —— 用真实的错题数，不做假数据 */}
            <Link
              href="/mistakes"
              className="group relative flex flex-col gap-4 tool-glass glass-card px-5 py-5 sm:col-span-2 lg:col-span-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="tile-rose flex h-10 w-10 shrink-0 items-center justify-center rounded-[11px] font-serif text-[17px] transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-105">
                    错
                  </span>
                  <div className="min-w-0">
                    <p className="font-serif text-[16px] text-ink">错题</p>
                    <p className="mt-0.5 truncate text-[12px] text-ink-mute">
                      做错的自动归档 · 可重练
                    </p>
                  </div>
                </div>
                {wrongCount > 0 && (
                  <span className="shrink-0 rounded-full bg-wrong-soft px-2.5 py-1 text-[11px] text-wrong">
                    {wrongCount} 道待复盘
                  </span>
                )}
              </div>

              <div className="mt-auto">
                {totalAnswered > 0 ? (
                  <>
                    <div className="flex items-baseline justify-between text-[11px] text-ink-mute">
                      <span>累计作答 {totalAnswered} 题</span>
                      <span className="font-mono">正确率 {accuracy}%</span>
                    </div>
                    <div className="mt-2 h-[5px] w-full overflow-hidden rounded-full bg-line-soft">
                      <div
                        className="h-full rounded-full bg-accent transition-[width] duration-700"
                        style={{ width: `${accuracy}%` }}
                      />
                    </div>
                  </>
                ) : (
                  <p className="text-[11px] text-ink-mute">还没有作答记录，先刷一套真题</p>
                )}
              </div>
            </Link>

            {/* 中卡：试卷库 / 搜题 / 收藏 */}
            {[
              { href: "/papers", seal: "卷", name: "试卷库", desc: "按年份、级别筛选，整套开考", tint: "tile-sky", metric: paperTotal, unit: "套" },
              { href: "/solve/photo", seal: "搜", name: "搜题", desc: "拍照或粘贴原文，逐句拆解", tint: "tile-amber", metric: null, unit: "" },
              { href: "/favorites", seal: "藏", name: "收藏", desc: "句子与题目，随时回看", tint: "tile-indigo", metric: favoriteCount, unit: "条" },
            ].map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="group flex items-start gap-3 tool-glass tool-glass--sm glass-card px-4 py-4 sm:col-span-1 lg:col-span-2"
              >
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] font-serif text-[15px] transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-105 ${item.tint}`}
                >
                  {item.seal}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-serif text-[15px] text-ink">{item.name}</span>
                    {item.metric !== null && (
                      <span className="shrink-0 font-mono text-[12px] text-ink-mute">
                        {item.metric}
                        <span className="ml-0.5 text-[10px]">{item.unit}</span>
                      </span>
                    )}
                  </span>
                  <span className="mt-1 block text-[12px] leading-[1.6] text-ink-mute">
                    {item.desc}
                  </span>
                </span>
              </Link>
            ))}

            {/* 宽卡：排行 / 我的 */}
            {[
              { href: "/leaderboard", seal: "榜", name: "排行", desc: "连对榜与本周活跃，看看差多少", tint: "tile-sky" },
              { href: "/profile", seal: "我", name: "我的", desc: "作答记录、账号与安全", tint: "tile-jade" },
            ].map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="group flex items-center gap-3.5 tool-glass tool-glass--sm glass-card px-4 py-4 lg:col-span-3"
              >
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] font-serif text-[15px] transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-105 ${item.tint}`}
                >
                  {item.seal}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-serif text-[15px] text-ink">{item.name}</span>
                  <span className="mt-0.5 block truncate text-[12px] text-ink-mute">{item.desc}</span>
                </span>
                <span className="shrink-0 text-[12px] text-accent opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                  →
                </span>
              </Link>
            ))}
          </div>
        </section>

        {/* ============ 创作：两张宽卡，色晕只做背景，不抢标题 ============ */}
        <section className="mt-10">
          <div className="mb-3 flex items-baseline justify-between border-b border-line-soft pb-2.5">
            <div className="flex items-baseline gap-2.5">
              <span className="font-mono text-[10px] tracking-[0.2em] text-ink-mute/55">03</span>
              <h2 className="font-serif text-[20px] text-ink">创作</h2>
            </div>
            <Link href="/create" className="text-[12px] text-ink-mute transition-colors hover:text-accent">
              作品库 →
            </Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              {
                href: "/create/novel",
                seal: "译",
                eyebrow: "创作 01",
                name: "小说英译改编",
                desc: "中文小说 → 英文可读的改编稿，保留情节骨架，重写表达",
                tint: "tile-indigo",
                wash: "rgba(67,69,127,0.12)",
              },
              {
                href: "/create/video",
                seal: "影",
                eyebrow: "创作 02",
                name: "短视频出海",
                desc: "中文口播 → Shorts / TikTok 脚本，字幕与节奏一并给出",
                tint: "tile-amber",
                wash: "rgba(138,100,32,0.13)",
              },
            ].map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={`group relative flex items-start gap-4 overflow-hidden rounded-[18px] border border-line bg-surface px-5 py-5 shadow-soft ${cardHover}`}
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-10 -top-12 h-40 w-40 rounded-full blur-2xl transition-opacity duration-500"
                  style={{ background: item.wash }}
                />
                <span
                  className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] font-serif text-[19px] transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-105 ${item.tint}`}
                >
                  {item.seal}
                </span>
                <span className="relative min-w-0 flex-1">
                  <span className="font-mono text-[10px] tracking-[0.18em] text-ink-mute uppercase">
                    {item.eyebrow}
                  </span>
                  <span className="mt-1.5 block font-serif text-[16px] text-ink">{item.name}</span>
                  <span className="mt-1 block text-[12px] leading-[1.7] text-ink-mute">
                    {item.desc}
                  </span>
                  <span className="mt-3 inline-block text-[12px] text-accent opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                    进入 →
                  </span>
                </span>
              </Link>
            ))}
          </div>
        </section>

        {/* ============ 页脚信息：一行收口 ============ */}
        <footer className="mt-10 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-line-soft pt-4 text-[12px] text-ink-mute">
          <span>收藏 {favoriteCount} 题</span>
          <span className="text-line">·</span>
          <span>作品 {creationCount} 件</span>
          <span className="text-line">·</span>
          <span>2021.6 — 2026.6 共 {paperTotal} 套</span>
          <Link href="/insights" className="ml-auto transition-colors hover:text-accent">
            学习数据看板 →
          </Link>
        </footer>
      </main>
    </div>
  );
}
