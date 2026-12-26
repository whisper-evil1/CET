import Skeleton from "react-loading-skeleton";
import { SkelShell } from "@/components/skeleton";

/**
 * /mistakes 路由级加载骨架。
 *
 * 这一页是实测最慢的（474ms，要查作答明细 + 题型聚合 + AI 分析），
 * 空白时间最长，骨架收益最大，所以做得最细：
 *   页头（错题本 + 说明 + 右侧「学习看板」按钮）
 *   → 四格概览（已作答 / 正确 / 错题 / 正确率）
 *   → 左「对错构成」环形图 + 右「题型正确率排序」条形图
 *   → 下方错题列表卡。
 *
 * 环形与条形都用真形状而不是灰块：这两块在真实页面里是视觉重心，
 * 灰块替换会让布局重心整体下沉，切换时反而更跳。
 *
 * main 的 max-w-[1080px] 与真实页一致（这一页比 /papers 的 1180 窄，别照抄）。
 */
export default function MistakesLoading() {
  return (
    <SkelShell>
      <main className="glass-scope mx-auto max-w-[1080px] px-5 pb-24">
        {/* 页头：左标题说明，右一个胶囊按钮 */}
        <section className="flex flex-wrap items-end justify-between gap-3 border-b border-line py-8">
          <div className="min-w-0">
            <Skeleton width={78} height={26} borderRadius={6} />
            <div className="mt-2.5 max-w-[66ch] space-y-1.5">
              <Skeleton width={520} height={11} borderRadius={4} />
              <Skeleton width={196} height={11} borderRadius={4} />
            </div>
          </div>
          <Skeleton width={92} height={28} borderRadius={999} />
        </section>

        {/* 四格概览：一块玻璃卡内部四等分，格间靠极淡的竖线 */}
        <section className="glass-card mt-7 grid grid-cols-2 divide-y divide-[rgba(60,48,40,0.09)] overflow-hidden sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="px-5 py-5">
              <Skeleton width={42} height={10} borderRadius={4} />
              <div className="mt-2.5">
                <Skeleton width={i === 3 ? 62 : 46} height={26} borderRadius={5} />
              </div>
            </div>
          ))}
        </section>

        {/* 诊断带：左环形（300px 固定），右条形（自适应） */}
        <section className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,300px)_minmax(0,1fr)]">
          <div className="glass-card px-5 py-5">
            <Skeleton width={64} height={16} borderRadius={5} />
            <div className="mt-1.5">
              <Skeleton width={72} height={10} borderRadius={4} />
            </div>
            <div className="mt-4 flex flex-col items-center">
              {/* 环形：真环形骨架，与外径 144 / 厚度 13 对应 */}
              <div className="relative h-[144px] w-[144px]">
                <Skeleton circle width={144} height={144} />
                <div className="absolute inset-[13px] rounded-full bg-paper" />
              </div>
              <div className="mt-4 w-full space-y-2">
                {[0, 1].map((i) => (
                  <div key={i} className="flex items-center justify-between">
                    <Skeleton width={82} height={10} borderRadius={4} />
                    <Skeleton width={18} height={10} borderRadius={4} />
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="glass-card px-5 py-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <Skeleton width={112} height={16} borderRadius={5} />
              <Skeleton width={128} height={10} borderRadius={4} />
            </div>
            <div className="mt-1.5">
              <Skeleton width={320} height={10} borderRadius={4} />
            </div>
            {/* 条形区：4 条，长度递减，贴合真实排序分布 */}
            <div className="mt-4 space-y-3.5">
              {[100, 78, 52, 34].map((pct, i) => (
                <div key={i}>
                  <div className="flex items-center justify-between">
                    <Skeleton width={68} height={10} borderRadius={4} />
                    <Skeleton width={22} height={10} borderRadius={4} />
                  </div>
                  <div className="mt-1.5">
                    <Skeleton height={4} width={`${pct}%`} borderRadius={2} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 错题列表：两张并排卡 */}
        <section className="mt-4 grid gap-4 lg:grid-cols-2">
          {[0, 1].map((i) => (
            <div key={i} className="glass-card px-5 py-5">
              <Skeleton width={96} height={16} borderRadius={5} />
              <div className="mt-3 space-y-3">
                {[0, 1, 2].map((j) => (
                  <div key={j} className="flex items-center justify-between gap-3">
                    <Skeleton width={i === 0 ? 148 : 196} height={10} borderRadius={4} />
                    <Skeleton width={28} height={10} borderRadius={4} />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </section>
      </main>
    </SkelShell>
  );
}