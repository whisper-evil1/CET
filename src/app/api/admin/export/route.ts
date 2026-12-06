import { getAdminIdentity } from "@/lib/admin";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/**
 * 后台导出。只支持 type=users。
 *
 * 为什么放在 API 而不是页面里拼字符串：
 *   导出要一次拿全量（不受分页限制），页面渲染路径塞不下这个查询；
 *   同时导出是最容易泄数据的动作，必须独立做一次管理员校验，
 *   不能依赖「页面已经挡住过」这种间接保护。
 */

function csvCell(value: unknown): string {
  const s = value == null ? "" : String(value);
  // 逗号、引号、换行都必须包起来，否则 Excel 会错列
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(rows: unknown[][]): string {
  return rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
}

export async function GET(request: Request) {
  const admin = await getAdminIdentity();
  if (!admin) {
    return Response.json({ code: 4003, message: "无权访问", data: null }, { status: 403 });
  }

  const type = new URL(request.url).searchParams.get("type") ?? "users";
  if (type !== "users") {
    return Response.json({ code: 4000, message: "不支持的导出类型", data: null }, { status: 400 });
  }

  const users = await prisma.user.findMany({
    orderBy: { createdAt: "desc" },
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
          creations: true,
        },
      },
    },
  });

  const ids = users.map((u) => u.id);
  // 两次聚合拿全量正确率与最近活跃，避免按用户逐条 count
  const [correctRows, lastRows] = ids.length
    ? await Promise.all([
        prisma.answer.groupBy({
          by: ["userId", "isCorrect"],
          where: { userId: { in: ids } },
          _count: { _all: true },
        }),
        prisma.answer.groupBy({
          by: ["userId"],
          where: { userId: { in: ids } },
          _max: { createdAt: true },
        }),
      ])
    : [[], []];

  const correctMap = new Map<string, { right: number; total: number }>();
  for (const row of correctRows) {
    const entry = correctMap.get(row.userId) ?? { right: 0, total: 0 };
    entry.total += row._count._all;
    if (row.isCorrect) entry.right += row._count._all;
    correctMap.set(row.userId, entry);
  }
  const lastMap = new Map(lastRows.map((r) => [r.userId, r._max.createdAt]));

  const header = [
    "用户ID",
    "邮箱",
    "手机号",
    "昵称",
    "是否设密码",
    "注册时间",
    "做题数",
    "正确数",
    "正确率(%)",
    "生词数",
    "收藏数",
    "留言数",
    "签到天数",
    "创作数",
    "最近作答",
  ];

  const body = users.map((u) => {
    const c = correctMap.get(u.id);
    const total = c?.total ?? 0;
    return [
      u.id,
      u.email,
      u.phone ?? "",
      u.name ?? "",
      u.passwordSet ? "是" : "否",
      u.createdAt.toISOString(),
      total,
      c?.right ?? 0,
      total ? Math.round(((c?.right ?? 0) / total) * 100) : "",
      u._count.vocab,
      u._count.favorites,
      u._count.comments,
      u._count.signIns,
      u._count.creations,
      lastMap.get(u.id)?.toISOString() ?? "",
    ];
  });

  // BOM 让 Excel 正确识别 UTF-8，否则中文列名会变乱码
  const csv = `\uFEFF${toCsv([header, ...body])}`;
  const stamp = new Date().toISOString().slice(0, 10);

  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="cet-users-${stamp}.csv"`,
      "cache-control": "no-store",
    },
  });
}
