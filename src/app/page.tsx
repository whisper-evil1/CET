import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { getAdminEmails } from "@/lib/admin";
import { SiteHeader } from "@/components/site-header";
import { SiteLangProvider } from "@/components/site-lang";
import { HomeBody } from "@/components/home/home-body";
import { HomeAmbient } from "@/components/home/home-ambient";
import { buildDailyAccuracy, HOME_TREND_DAYS } from "@/lib/daily-accuracy";
import { getLoginStreak } from "@/lib/login-streak";

export const dynamic = "force-dynamic";

/**
 * 首页 = 学习台。
 *
 * v4：试卷库从首页撤掉。
 * 顶部导航本来就有「试卷库」独立页（/papers），同一个 66 行列表在首页再铺一遍
 * 既重复又把人往下拖 —— 首页的职责是「今天从哪开始」，不是「把题库背下来」。
 * 撤掉之后腾出来的空间用来把入口做成有主次的三段：
 * 三条学习线（大卡）→ 学习工具（bento，生词本带进度）→ 创作（两张宽卡）。
 *
 * 文案与语言切换在客户端组件 HomeBody 里（中英文两套）；这里只负责取数与鉴权。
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

  /**
   * 近 7 天逐日正确率：与 GET /api/stats/daily?days=7 共用 buildDailyAccuracy，
   * 首页首屏直接算出（不额外发请求、不出现示例柱），口径见 lib/daily-accuracy.ts。
   */
  const daily = buildDailyAccuracy(answers, { days: HOME_TREND_DAYS });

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

  const vocabRatio = vocabTotal ? Math.round((vocabMastered / vocabTotal) * 100) : 0;

  /**
   * 连续登录天数：服务端按 LoginDay 表实时算（并把今天补记为登录日），
   * 日程卡只展示它，不再用客户端可改的 localStorage。
   */
  const loginStreak = userId ? await getLoginStreak(userId) : 1;

  return (
    <SiteLangProvider>
      <div className="home-page min-h-screen relative">
        <HomeAmbient />
        <SiteHeader active="home" />
        <HomeBody
          stats={{
            signedIn: Boolean(userId),
            paperTotal,
            totalAnswered,
            todayAnswered,
            accuracy,
            wrongCount,
            vocabTotal,
            vocabMastered,
            dueVocab,
            todayCreations,
            creationCount,
            favoriteCount,
            vocabRatio,
            daily,
            loginStreak,
          }}
        />
      </div>
    </SiteLangProvider>
  );
}
