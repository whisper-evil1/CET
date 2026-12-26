import { Link } from "next-view-transitions";
import { prisma } from "@/lib/prisma";
import { AdminHudHeader } from "@/components/admin-hud-header";
import { ANALYTICS_CSS, ANALYTICS_FONTS } from "@/components/admin-analytics-theme";
import { requireAdminPage } from "@/lib/admin";
import { NewClassForm } from "@/components/class-manager";

export const dynamic = "force-dynamic";
export const metadata = { title: "班级学情 · 阅栈 AI" };

/**
 * 班级列表（管理员）。
 *
 * 管理员把学生编成班级，才能对「一群人」做学情分析 —— 个人看板只能回答
 * 「我一个人练得怎样」，班级页回答「这个班整体卡在哪、谁掉队了、下一步怎么教」。
 */

function fmt(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default async function AdminClassesPage() {
  const admin = await requireAdminPage();

  const classes = await prisma.classRoom.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      grade: true,
      note: true,
      createdBy: true,
      createdAt: true,
      _count: { select: { members: true, reports: true } },
      reports: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { createdAt: true, mode: true },
      },
    },
  });

  return (
    <div className="hud-root">
      <style dangerouslySetInnerHTML={{ __html: ANALYTICS_FONTS + ANALYTICS_CSS }} />

      <div className="an-shell">
        <AdminHudHeader active="classes" />

        <section className="an-head">
          <div className="left">
            <div className="an-eyebrow">Class Learning</div>
            <h1>班级学情</h1>
            <p>
              把学生编成班级，看整班的参与度、正确率与题型短板，再由 AI 给出教学行动方案
            </p>
          </div>
          <div className="right">
            <NewClassForm />
          </div>
        </section>

        {classes.length === 0 ? (
          <section className="an-panel mt-2 px-6 py-14 text-center">
            <p className="text-[16px] font-semibold text-ink-soft">还没有班级</p>
            <p className="mx-auto mt-2 max-w-[30rem] text-[12px] leading-relaxed text-ink-mute">
              点右上角「新建班级」，起个名字（如「2024 级计科 3 班」），进去后把学生的注册邮箱加进来。
              班级里一旦有人作答，学情面板和 AI 诊断就有了真实数据。
            </p>
          </section>
        ) : (
          <section className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {classes.map((c) => (
              <Link
                key={c.id}
                href={`/admin/classes/${c.id}`}
                className="an-panel group block"
              >
                <div className="flex items-start justify-between gap-2">
                  <h2 className="min-w-0 truncate text-[16px] font-semibold text-ink transition-colors group-hover:text-accent">
                    {c.name}
                  </h2>
                  <span className="shrink-0 rounded-full border border-line px-2 py-0.5 font-mono text-[10.5px] text-ink-mute">
                    {c._count.members} 人
                  </span>
                </div>
                <p className="mt-1 truncate text-[11.5px] text-ink-mute">
                  {c.grade || "未填年级"}
                  {c.note ? ` · ${c.note}` : ""}
                </p>
                <div className="mt-4 flex items-center justify-between border-t border-line-soft pt-3 text-[11px] text-ink-mute">
                  <span>
                    {c.reports[0]
                      ? `最近分析 ${fmt(c.reports[0].createdAt.toISOString())} · ${c.reports[0].mode === "agent" ? "AI" : "规则"}`
                      : "还没有分析过"}
                  </span>
                  <span className="font-mono text-[10px] tracking-[0.08em] text-accent">
                    进入 →
                  </span>
                </div>
              </Link>
            ))}
          </section>
        )}

        <p className="mt-4 border-t border-line pt-4 text-[10.5px] leading-relaxed text-ink-mute">
          班级是「学生名单 + 统计窗口」的组合：成员由管理员按注册邮箱手动添加，一个学生只能进一个班
          （避免跨班重复计数）；学习数据仍取自学生本人的作答、词库与签到记录，不复制、不改写。
        </p>
      </div>
    </div>
  );
}
