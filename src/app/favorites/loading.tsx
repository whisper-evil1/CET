import Skeleton from "react-loading-skeleton";
import { SkelShell } from "@/components/skeleton";

/**
 * /favorites 路由级加载骨架。
 *
 * 真实页面：标题「收藏的题目」+ 一行统计 + 右侧「去错题本」胶囊
 * → 四格统计卡 → 左右两栏（练习入口 / 收藏分布）→ 两栏 → 按试卷分组的题卡。
 * main 宽度 1080，与真实页一致。
 */
export default function FavoritesLoading() {
  return (
    <SkelShell>
      <main className="glass-scope glass-scope--paper mx-auto max-w-[1080px] px-5 pb-24">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line py-7">
          <div>
            <Skeleton width={132} height={26} borderRadius={6} />
            <div className="mt-2">
              <Skeleton width={196} height={10} borderRadius={4} />
            </div>
          </div>
          <Skeleton width={84} height={26} borderRadius={999} />
        </div>

        {/* 四格统计 */}
        <section className="glass-card mt-7 grid grid-cols-2 gap-x-6 gap-y-6 px-5 py-6 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i}>
              <Skeleton width={44} height={10} borderRadius={4} />
              <div className="mt-2">
                <Skeleton width={i === 3 ? 58 : 40} height={24} borderRadius={5} />
              </div>
            </div>
          ))}
        </section>

        {/* 左右两栏 */}
        <section className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,320px)]">
          <div className="glass-card px-5 py-5">
            <Skeleton width={88} height={16} borderRadius={5} />
            <div className="mt-3 space-y-2.5">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex items-center justify-between gap-3">
                  <Skeleton width={i === 0 ? 208 : 168} height={10} borderRadius={4} />
                  <Skeleton width={30} height={10} borderRadius={4} />
                </div>
              ))}
            </div>
          </div>
          <div className="glass-card px-5 py-5">
            <Skeleton width={72} height={16} borderRadius={5} />
            <div className="mt-3 space-y-3">
              {[0, 1, 2].map((i) => (
                <div key={i}>
                  <div className="flex items-center justify-between">
                    <Skeleton width={56} height={10} borderRadius={4} />
                    <Skeleton width={20} height={10} borderRadius={4} />
                  </div>
                  <div className="mt-1.5">
                    <Skeleton height={4} borderRadius={2} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 按试卷分组的题卡 */}
        <section className="mt-10">
          <div className="flex items-center gap-2">
            <Skeleton width={148} height={13} borderRadius={4} />
            <Skeleton width={40} height={13} borderRadius={3} />
          </div>
          <div className="mt-3 space-y-2.5">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="glass-card px-5 py-4">
                <div className="flex items-center gap-2">
                  <Skeleton width={34} height={13} borderRadius={3} />
                  <Skeleton width={i % 2 === 0 ? 168 : 208} height={10} borderRadius={4} />
                </div>
                <div className="mt-2">
                  <Skeleton width={i % 2 === 0 ? 320 : 268} height={9} borderRadius={4} />
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>
    </SkelShell>
  );
}