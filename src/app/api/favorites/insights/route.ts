import { currentUserId } from "@/lib/auth";
import { Errors, ok, withApi } from "@/lib/api-helpers";
import { loadFavoriteInsights } from "@/lib/insights";

/**
 * GET /api/favorites/insights —— 收藏题的结构分析（Flutter /favorites 用）。
 *
 * 口径与 Web `/favorites` 页直接调用的 `loadFavoriteInsights` 完全一致：
 *   total/done/pending/correctRate、byLevel、byType、byPaper、30 天 timeline。
 *
 * 为什么单开一条而不是塞进 `/api/favorites`：
 * `/api/favorites` 的 data 是「按卷分组数组」，smoke / e2e-regression / probe-demo-data
 * 三个脚本都依赖那个形状，不能改。这条只读洞察、不动分组接口。
 */
export const dynamic = "force-dynamic";

export const GET = withApi(async () => {
  const meId = await currentUserId();
  if (!meId) return Errors.unauthorized();

  const insight = await loadFavoriteInsights(meId);
  return ok(insight);
});
