import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { AdminHeader } from "@/components/admin-header";
import { accuracyOf, requireAdminPage } from "@/lib/admin";
import {
  STATE_LABEL,
  activeUserIds,
  addDays,
  classifyUser,
  dayKey,
  daysAgoStart,
  startOfDay,
  type UserState,
} from "@/lib/admin-stats";

export const dynamic = "force-dynamic";

const STATE_STYLE: Record<UserState, string> = {
  active: "border-correct/40 bg-correct-soft text-correct",
  dormant: "border-line bg-paper-deep text-ink-soft",
  churned: "border-line text-ink-mute",
  never: "border-accent/30 bg-accent-soft text-accent",
};

/** 相对时间：后台最常问「他多久没来了」 */
function ago(iso: Date | null | undefined): string {
  if (!iso) return "从未活跃";
  const ms = Date.now() - new Date(iso).getTime();
  const min = Math.floor(ms / 60000);
  if (min < 1) return "刚刚";
  if (min < 60) return `${min} 分钟前`;
  const hour = Math.floor(min / 60);
  if (hour < 24) return `${hour} 小时前`;
  const day = Math.floor(hour / 24);
  if (day < 30) return `${day} 天前`;
  return `${Math.floor(day / 30)} 个月前`;
}

function fmt(iso: Date | null | undefined, withTime = true): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

/** 手机号脱敏：后台是看行为，不需要完整号码 */
function maskPhone(phone: string | null): string {
  if (!phone) return "—";
  if (phone.length < 7) return phone;
  return `${phone.slice(0, 3)}****${phone.slice(-4)}`;
}

/** 生词释义是 JSON 数组，展示时只取前两条，避免一行撑爆 */
function briefDefinition(raw: string): string {
  try {
    const arr = JSON.parse(raw) as { pos?: string; zh?: string }[];
    if (!Array.isArray(arr)) return raw.slice(0, 40);
    return arr
      .slice(0, 2)
      .map((d) => `${d.pos ?? ""} ${d.zh ?? ""}`.trim())
      .filter(Boolean)
      .join("；")
      .slice(0, 60);
  } catch {
    return raw.slice(0, 60);
  }
}

/**
 * 单个用户的完整画像。
 *
 * 这一页是「看别人的数据」的落点：作答流水、错题、生词、签到、创作都在这里，
 * 但所有查询都按 userId 过滤在服务端完成，页面上没有任何「可选别人 id」的入口，
 * 换 id 只会命中另一条同样受管理员校验的记录。
 */
export default async function AdminUserPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdminPage();
  const { id } = await params;

  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      phone: true,
      name: true,
      passwordSet: true,
      createdAt: true,
      _count: {
        select: {
          answers: true,
          vocab: true,
          favorites: true,
          comments: true,
          signIns: true,
          checkins: true,
          creations: true,
          vocabLogs: true,
        },
      },
    },
  });

  if (!user) notFound();

  const [correctCount, masteredCount, answers, wrongAnswers, vocab, signIns, creations] =
    await Promise.all([
      prisma.answer.count({ where: { userId: id, isCorrect: true } }),
      prisma.vocabWord.count({ where: { userId: id, status: "mastered" } }),
      prisma.answer.findMany({
        where: { userId: id },
        orderBy: { createdAt: "desc" },
        take: 20,
        select: {
          id: true,
          choice: true,
          isCorrect: true,
          viewedAnalysis: true,
          createdAt: true,
          question: {
            select: {
              number: true,
              stem: true,
              answer: true,
              passage: {
                select: { title: true, paper: { select: { title: true, level: true } } },
              },
            },
          },
        },
      }),
      prisma.answer.findMany({
        where: { userId: id, isCorrect: false },
        orderBy: { createdAt: "desc" },
        take: 10,
        select: {
          id: true,
          choice: true,
          createdAt: true,
          question: {
            select: {
              number: true,
              stem: true,
              answer: true,
              passage: { select: { title: true, paper: { select: { title: true } } } },
            },
          },
        },
      }),
      prisma.vocabWord.findMany({
        where: { userId: id },
        orderBy: { createdAt: "desc" },
        take: 12,
        select: {
          id: true,
          word: true,
          definitions: true,
          status: true,
          reviewCount: true,
          correctStreak: true,
          createdAt: true,
        },
      }),
      prisma.signIn.findMany({
        where: { userId: id },
        orderBy: { day: "desc" },
        take: 30,
        select: { day: true },
      }),
      prisma.creation.findMany({
        where: { userId: id },
        orderBy: { createdAt: "desc" },
        take: 5,
        select: { id: true, kind: true, title: true, createdAt: true },
      }),
    ]);

  const accuracy = accuracyOf(correctCount, user._count.answers);

  /**
   * 近 30 天活跃热力：以「当天有没有作答」为最小单位。
   * 用作答而不是签到，是因为签到只在首页点一下，作答才代表真的在用产品。
   */
  const since30 = daysAgoStart(30);
  const [recentAnswers, lastAnswer, lastSignIn, active7, active30] = await Promise.all([
    prisma.answer.findMany({
      where: { userId: id, createdAt: { gte: since30 } },
      select: { createdAt: true },
    }),
    prisma.answer.findFirst({
      where: { userId: id },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    }),
    prisma.signIn.findFirst({
      where: { userId: id },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    }),
    activeUserIds(daysAgoStart(7)),
    activeUserIds(daysAgoStart(30)),
  ]);

  const behaviorCount =
    user._count.answers +
    user._count.vocab +
    user._count.favorites +
    user._count.signIns +
    user._count.creations;
  const state = classifyUser(behaviorCount, active7, active30, id);

  const lastActive =
    lastAnswer && lastSignIn
      ? lastAnswer.createdAt > lastSignIn.createdAt
        ? lastAnswer.createdAt
        : lastSignIn.createdAt
      : (lastAnswer?.createdAt ?? lastSignIn?.createdAt ?? null);

  const perDay = new Map<string, number>();
  for (const a of recentAnswers) {
    const k = dayKey(a.createdAt);
    perDay.set(k, (perDay.get(k) ?? 0) + 1);
  }
  const heat = Array.from({ length: 30 }, (_, i) => {
    const d = addDays(startOfDay(since30), i);
    const k = dayKey(d);
    return { day: k, count: perDay.get(k) ?? 0 };
  });
  const heatPeak = Math.max(1, ...heat.map((h) => h.count));

  const stats = [
    { label: "作答", value: user._count.answers },
    { label: "正确率", value: accuracy === null ? "—" : `${accuracy}%` },
    { label: "生词", value: user._count.vocab },
    { label: "已掌握", value: masteredCount },
    { label: "收藏", value: user._count.favorites },
    { label: "签到", value: user._count.signIns },
    { label: "留言", value: user._count.comments },
    { label: "创作", value: user._count.creations },
  ];

  return (
    <div className="min-h-screen">
      <AdminHeader email={admin.email} />

      <main className="mx-auto max-w-[1180px] px-5 pb-24">
        <section className="flex flex-wrap items-end justify-between gap-4 border-b border-line py-8">
          <div className="min-w-0">
            <Link href="/admin" className="text-[11.5px] text-ink-mute hover:text-ink">
              ← 返回用户列表
            </Link>
            <div className="mt-2 flex items-center gap-2.5">
              <h1 className="truncate font-serif text-[24px] text-ink">{user.name ?? "未命名用户"}</h1>
              <span
                className={`shrink-0 rounded-full border px-2 py-0.5 text-[10.5px] ${STATE_STYLE[state]}`}
              >
                {STATE_LABEL[state]}
              </span>
            </div>
            <p className="mt-1 font-mono text-[12px] text-ink-mute">
              {user.email}
              {user.phone && <span className="ml-3">{maskPhone(user.phone)}</span>}
            </p>
            <p className="mt-1 text-[11.5px] text-ink-mute">
              注册于 {fmt(user.createdAt)} · 最近活跃 {fmt(lastActive)}（{ago(lastActive)}）·{" "}
              {user.passwordSet ? "已设置密码" : "验证码账号（未设密码）"} · uid{" "}
              <span className="font-mono">{user.id}</span>
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-[11.5px] text-ink-mute">管理员 {admin.email}</span>
          </div>
        </section>

        <section className="grid grid-cols-2 gap-y-6 border-b border-line py-6 sm:grid-cols-4 lg:grid-cols-8">
          {stats.map((s) => (
            <div key={s.label} className="px-1">
              <p className="text-[11px] tracking-[0.12em] text-ink-mute">{s.label}</p>
              <p className="mt-1.5 font-serif text-[22px] leading-none text-ink">{s.value}</p>
            </div>
          ))}
        </section>

        {/* 近 30 天活跃热力：一行看完「这个人是持续在练，还是三天热度」 */}
        <section className="mt-6 grid gap-6 lg:grid-cols-[1fr_auto]">
          <div>
            <h2 className="font-serif text-[15px] text-ink">
              近 30 天练习情况
              <span className="ml-2 font-mono text-[11px] text-ink-mute">
                共 {recentAnswers.length} 题 · 活跃 {heat.filter((h) => h.count > 0).length} 天
              </span>
            </h2>
            <div className="mt-3 flex items-end gap-[3px]">
              {heat.map((h) => {
                const ratio = h.count / heatPeak;
                return (
                  <span
                    key={h.day}
                    title={`${h.day} · ${h.count} 题`}
                    className="h-7 flex-1 rounded-[2px]"
                    style={{
                      background:
                        h.count === 0
                          ? "var(--color-line-soft)"
                          : `color-mix(in srgb, var(--color-correct) ${35 + Math.round(ratio * 65)}%, white)`,
                    }}
                  />
                );
              })}
            </div>
            <div className="mt-1.5 flex justify-between font-mono text-[10px] text-ink-mute">
              <span>{dayKey(since30)}</span>
              <span>{dayKey(new Date())}</span>
            </div>
          </div>
          <div className="flex items-end gap-4 text-[11px] text-ink-mute">
            <div>
              <p className="text-[10px] tracking-[0.12em]">连续活跃</p>
              <p className="mt-1 font-serif text-[20px] leading-none text-ink">
                {(() => {
                  let run = 0;
                  for (let i = heat.length - 1; i >= 0; i--) {
                    if (heat[i].count > 0) run += 1;
                    else break;
                  }
                  return run;
                })()}
                <span className="ml-1 text-[11px] text-ink-mute">天</span>
              </p>
            </div>
            <div>
              <p className="text-[10px] tracking-[0.12em]">30 天活跃</p>
              <p className="mt-1 font-serif text-[20px] leading-none text-ink">
                {heat.filter((h) => h.count > 0).length}
                <span className="ml-1 text-[11px] text-ink-mute">/ 30 天</span>
              </p>
            </div>
          </div>
        </section>

        {/* 最近作答 */}
        <section className="mt-10">
          <h2 className="font-serif text-[17px] text-ink">
            最近作答
            <span className="ml-2 font-mono text-[11.5px] text-ink-mute">最近 20 条</span>
          </h2>
          <div className="mt-3 overflow-x-auto border-t border-line">
            <table className="w-full text-left text-[12.5px]">
              <thead className="text-[11px] tracking-wider text-ink-mute">
                <tr className="border-b border-line">
                  <th className="py-2 pr-4 font-normal">时间</th>
                  <th className="py-2 pr-4 font-normal">试卷 / 篇章</th>
                  <th className="py-2 pr-4 font-normal text-right">题号</th>
                  <th className="py-2 pr-4 font-normal">题干</th>
                  <th className="py-2 pr-4 font-normal">作答</th>
                  <th className="py-2 pr-4 font-normal">正解</th>
                  <th className="py-2 pr-4 font-normal">结果</th>
                </tr>
              </thead>
              <tbody>
                {answers.map((a) => (
                  <tr key={a.id} className="border-b border-line/60">
                    <td className="py-2 pr-4 font-mono text-[11.5px] text-ink-mute">{fmt(a.createdAt)}</td>
                    <td className="max-w-[250px] py-2 pr-4 text-ink-soft">
                      <div className="truncate">
                        <span className="font-mono text-[11px] text-accent">
                          {a.question.passage.paper.level}
                        </span>{" "}
                        {a.question.passage.paper.title}
                        <span className="ml-1 text-ink-mute">
                          / {a.question.passage.title ?? "未命名篇章"}
                        </span>
                      </div>
                    </td>
                    <td className="py-2 pr-4 text-right font-mono text-ink-soft">{a.question.number}</td>
                    <td className="max-w-[260px] truncate py-2 pr-4 text-ink-soft" title={a.question.stem}>
                      {a.question.stem}
                    </td>
                    <td className="py-2 pr-4 font-mono text-ink-soft">{a.choice || "—"}</td>
                    <td className="py-2 pr-4 font-mono text-ink-soft">{a.question.answer}</td>
                    <td className="py-2 pr-4">
                      <span className={a.isCorrect ? "text-correct" : "text-wrong"}>
                        {a.isCorrect ? "正确" : "错误"}
                      </span>
                      {a.viewedAnalysis && <span className="ml-1 text-[10.5px] text-ink-mute">· 看过解析</span>}
                    </td>
                  </tr>
                ))}
                {answers.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-ink-mute">
                      这个用户还没有作答记录
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <div className="mt-12 grid gap-12 lg:grid-cols-2">
          {/* 错题 */}
          <section>
            <h2 className="font-serif text-[17px] text-ink">
              最近错题
              <span className="ml-2 font-mono text-[11.5px] text-ink-mute">最近 10 条</span>
            </h2>
            <ul className="mt-3 border-t border-line">
              {wrongAnswers.map((a) => (
                <li key={a.id} className="border-b border-line py-2.5 text-[12.5px]">
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono text-[11px] text-ink-mute">#{a.question.number}</span>
                    <span className="flex-1 truncate text-ink-soft" title={a.question.stem}>
                      {a.question.stem}
                    </span>
                    <span className="font-mono text-[11px] text-ink-mute">
                      选 {a.choice || "—"} / 正解 {a.question.answer}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-ink-mute">
                    {a.question.passage.paper.title} · {fmt(a.createdAt)}
                  </p>
                </li>
              ))}
              {wrongAnswers.length === 0 && (
                <li className="py-8 text-center text-[12.5px] text-ink-mute">没有错题记录</li>
              )}
            </ul>
          </section>

          {/* 生词 */}
          <section>
            <h2 className="font-serif text-[17px] text-ink">
              最近生词
              <span className="ml-2 font-mono text-[11.5px] text-ink-mute">最近 12 个</span>
            </h2>
            <ul className="mt-3 border-t border-line">
              {vocab.map((w) => (
                <li key={w.id} className="flex items-baseline gap-3 border-b border-line py-2.5 text-[12.5px]">
                  <span className="w-[110px] shrink-0 font-serif text-[13.5px] text-ink">{w.word}</span>
                  <span className="flex-1 truncate text-ink-soft" title={w.definitions}>
                    {briefDefinition(w.definitions)}
                  </span>
                  <span className="font-mono text-[10.5px] text-ink-mute">
                    复 {w.reviewCount} · 连 {w.correctStreak}
                  </span>
                  <span
                    className={
                      w.status === "mastered"
                        ? "rounded-full border border-emerald-300 px-2 py-0.5 text-[10px] text-emerald-700"
                        : "rounded-full border border-line px-2 py-0.5 text-[10px] text-ink-mute"
                    }
                  >
                    {w.status === "mastered" ? "已掌握" : "学习中"}
                  </span>
                </li>
              ))}
              {vocab.length === 0 && (
                <li className="py-8 text-center text-[12.5px] text-ink-mute">还没有生词</li>
              )}
            </ul>
          </section>
        </div>

        <div className="mt-12 grid gap-12 lg:grid-cols-2">
          {/* 签到 */}
          <section>
            <h2 className="font-serif text-[17px] text-ink">
              签到记录
              <span className="ml-2 font-mono text-[11.5px] text-ink-mute">
                共 {user._count.signIns} 天 · 最近 30 次
              </span>
            </h2>
            <div className="mt-3 flex flex-wrap gap-1.5 border-t border-line pt-3">
              {signIns.map((s) => (
                <span
                  key={s.day}
                  className="rounded-md border border-line px-2 py-1 font-mono text-[10.5px] text-ink-soft"
                >
                  {s.day}
                </span>
              ))}
              {signIns.length === 0 && <p className="py-6 text-[12.5px] text-ink-mute">还没有签到</p>}
            </div>
          </section>

          {/* 创作 */}
          <section>
            <h2 className="font-serif text-[17px] text-ink">
              最近创作
              <span className="ml-2 font-mono text-[11.5px] text-ink-mute">
                共 {user._count.creations} 篇
              </span>
            </h2>
            <ul className="mt-3 border-t border-line">
              {creations.map((c) => (
                <li key={c.id} className="flex items-baseline gap-3 border-b border-line py-2.5 text-[12.5px]">
                  <span className="w-12 shrink-0 font-mono text-[10.5px] text-accent">
                    {c.kind === "novel" ? "小说" : "口播"}
                  </span>
                  <span className="flex-1 truncate text-ink-soft">{c.title}</span>
                  <span className="font-mono text-[10.5px] text-ink-mute">{fmt(c.createdAt)}</span>
                </li>
              ))}
              {creations.length === 0 && (
                <li className="py-8 text-center text-[12.5px] text-ink-mute">还没有创作记录</li>
              )}
            </ul>
          </section>
        </div>
      </main>
    </div>
  );
}
