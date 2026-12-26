import { ok, withApi } from "@/lib/api-helpers";
import { currentUserId } from "@/lib/auth";
import { loadProfileInsights } from "@/lib/insights";
import { loadVocabAnalytics } from "@/lib/vocab-analytics";
import { buildStudyPlan, DEFAULT_PLAN_DAYS } from "@/lib/study-plan";

/**
 * GET /api/insights?days=30 —— 学习数据看板（Web /insights 与 Flutter /insights 共用数据源）。
 *
 * Web 页本身是服务端直出（直接调三个 lib 函数），这里把同一套装配暴露成 JSON 给 Flutter 端：
 *   profile = loadProfileInsights（作答/正确率/题型/趋势/错选/排名）
 *   vocab   = loadVocabAnalytics（词库快照/复习趋势/到期预测/保持曲线/覆盖/易忘词）
 *   plan    = buildStudyPlan(profile, vocab, days)（接下来 N 天的任务与依据）
 * 与 Web 页同源，避免 Flutter 另算一套导致两端数字对不上。
 */
export const dynamic = "force-dynamic";

export const GET = withApi(async (request: Request) => {
  const meId = await currentUserId();
  if (!meId) return ok({ empty: true });

  const params = new URL(request.url).searchParams;
  const rawDays = Number(params.get("days"));
  const days =
    Number.isFinite(rawDays) && rawDays >= 1 && rawDays <= 365
      ? Math.floor(rawDays)
      : DEFAULT_PLAN_DAYS;

  const [profile, vocab] = await Promise.all([
    loadProfileInsights(meId),
    loadVocabAnalytics(meId),
  ]);
  const plan = buildStudyPlan(profile, vocab, days);

  return ok({ profile, vocab, plan });
});
