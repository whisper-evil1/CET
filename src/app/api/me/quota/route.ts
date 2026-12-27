import { prisma } from "@/lib/prisma";
import { Errors, ok, withApi } from "@/lib/api-helpers";
import { currentUserId } from "@/lib/auth";
import { peekQuota, planForUser, surfaceLabel, PLANS, type QuotaSurface } from "@/lib/plan";

/** 与 PLANS 同源枚举：新增配额入口（如 word_image）自动出现在额度面板 */
const SURFACES = Object.keys(PLANS.free.limits) as QuotaSurface[];

/**
 * GET /api/me/quota —— 当前套餐与今日各 AI 入口用量。
 * 供 /profile 与前端额度提示共用；只读，不扣减。
 */
export const GET = withApi(async () => {
  const meId = await currentUserId();
  if (!meId) return Errors.unauthorized();

  const user = await prisma.user.findUnique({
    where: { id: meId },
    select: { plan: true, planExpiresAt: true, email: true },
  });
  const plan = planForUser(user ?? {});

  const states = await Promise.all(SURFACES.map((s) => peekQuota(meId, s)));

  return ok({
    plan: {
      id: plan.id,
      name: plan.name,
      price: plan.price,
      expiresAt: user?.planExpiresAt?.toISOString() ?? null,
    },
    quotas: states.map((s) => ({
      surface: s.surface,
      label: surfaceLabel(s.surface),
      used: s.used,
      limit: s.unlimited ? null : s.limit,
      remaining: s.unlimited ? null : Math.max(0, s.limit - s.used),
      unlimited: s.unlimited,
    })),
  });
});
