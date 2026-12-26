import Skeleton from "react-loading-skeleton";
import { SkelShell } from "@/components/skeleton";

/**
 * /leaderboard 路由级加载骨架。
 *
 * 真实页面：标题区（Leaderboard / 排行榜 / 三行说明）
 * → 两个切换组（四级/六级，周榜/月榜）+ 右侧公式说明
 * → 左「积分分布」直方图 + 右「我在这群人里的哪一档」
 * → 「本月打卡」卡（日历网格 + 右侧各级别进度条）。
 *
 * 日历网格用 7 列 × 3 行方块铺出来，跟真实格子同样 1:1 ——
 * 这块在页面上占面积最大，若只给一个灰条，切换时会明显"长高"。
 */
export default function LeaderboardLoading() {
  return (
    <SkelShell>
      <main className="glass-scope glass-scope--paper mx-auto max-w-[1080px] px-5 py-8">
        {/* 标题区 */}
        <div className="mb-6">
          <Skeleton width={86} height={9} borderRadius={3} />
          <div className="mt-2">
            <Skeleton width={96} height={28} borderRadius={6} />
          </div>
          <div className="mt-2.5 max-w-[62ch] space-y-1.5">
            <Skeleton width={520} height={11} borderRadius={4} />
            <Skeleton width={468} height={11} borderRadius={4} />
            <Skeleton width={300} height={11} borderRadius={4} />
          </div>
        </div>

        {/* 两组切换 + 右侧公式 */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            {[0, 1].map((g) => (
              <div key={g} className="flex items-center gap-1.5">
                <Skeleton width={44} height={26} borderRadius={999} />
                <Skeleton width={44} height={26} borderRadius={999} />
              </div>
            ))}
          </div>
          <Skeleton width={198} height={10} borderRadius={4} />
        </div>

        {/* 直方图 + 分档说明 */}
        <section className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,340px)]">
          <div className="glass-card flex min-h-[248px] flex-col px-5 py-5">
            <div className="flex items-start justify-between">
              <div>
                <Skeleton width={64} height={16} borderRadius={5} />
                <div className="mt-1.5">
                  <Skeleton width={228} height={10} borderRadius={4} />
                </div>
              </div>
              <div className="flex gap-5">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="text-right">
                    <Skeleton width={16} height={9} borderRadius={3} />
                    <div className="mt-1">
                      <Skeleton width={14} height={14} borderRadius={3} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
            {/* 柱体：高度错落，贴合"低分段人多"的真实分布 */}
            <div className="mt-auto flex items-end justify-center gap-6 pt-6">
              {[26, 18, 84, 42].map((h, i) => (
                <Skeleton key={i} width={38} height={h} borderRadius={3} />
              ))}
            </div>
          </div>

          <div className="glass-card px-5 py-5">
            <Skeleton width={148} height={16} borderRadius={5} />
            <div className="mt-3 space-y-2">
              <Skeleton width={272} height={11} borderRadius={4} />
              <Skeleton width={240} height={11} borderRadius={4} />
              <Skeleton width={168} height={11} borderRadius={4} />
            </div>
          </div>
        </section>

        {/* 本月打卡：左日历 7×3，右各级别进度 */}
        <section className="glass-card mt-4 px-5 py-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <Skeleton width={64} height={16} borderRadius={5} />
              <div className="mt-1.5">
                <Skeleton width={264} height={10} borderRadius={4} />
              </div>
            </div>
            <div className="flex gap-5">
              {[0, 1, 2].map((i) => (
                <div key={i} className="text-right">
                  <Skeleton width={32} height={16} borderRadius={4} />
                  <div className="mt-1">
                    <Skeleton width={44} height={9} borderRadius={3} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,300px)]">
            {/* 日历：星期表头 + 3 行日期格 */}
            <div>
              <div className="flex gap-1.5">
                {Array.from({ length: 7 }).map((_, i) => (
                  <div key={i} className="flex-1 text-center">
                    <Skeleton width={10} height={9} borderRadius={3} />
                  </div>
                ))}
              </div>
              <div className="mt-1.5 space-y-1.5">
                {Array.from({ length: 3 }).map((_, r) => (
                  <div key={r} className="flex gap-1.5">
                    {Array.from({ length: 7 }).map((_, c) => (
                      <div key={c} className="flex-1">
                        <Skeleton height={30} borderRadius={6} />
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>

            {/* 右侧级别进度 */}
            <div className="space-y-4">
              {[0, 1].map((i) => (
                <div key={i}>
                  <div className="flex items-center justify-between">
                    <Skeleton width={28} height={10} borderRadius={4} />
                    <Skeleton width={22} height={10} borderRadius={4} />
                  </div>
                  <div className="mt-1.5">
                    <Skeleton height={4} borderRadius={2} />
                  </div>
                </div>
              ))}
              <div className="border-t border-line pt-3">
                <Skeleton width={196} height={10} borderRadius={4} />
              </div>
            </div>
          </div>
        </section>
      </main>
    </SkelShell>
  );
}