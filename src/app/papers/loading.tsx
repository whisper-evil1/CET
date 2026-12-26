import Skeleton from "react-loading-skeleton";
import { SkelShell, SkelPageTitle } from "@/components/skeleton";

/**
 * /papers 路由级加载骨架。
 *
 * 形状对着真实页面量出来的：标题区（PAPERS / 试卷库 / 一句说明）→ 概览行
 * （左「2021.6 — 2026.6 · 共 66 套」，右「全部 / 四级 / 六级」三段胶囊）→
 * 筛选行（年份胶囊 + 搜索框 + 只看完整卷）→ 一张展开的年卡（内部 3 列卷子）
 * → 若干折叠年行。
 *
 * 层级只用 --color-line 系底色，不描边不加阴影：真实页面里卡片本身是玻璃白，
 * 骨架若也做玻璃，切到真内容时白色叠白会看不出"加载完了"，反而更像卡住。
 */
export default function PapersLoading() {
  return (
    <SkelShell>
      <main className="glass-scope glass-scope--paper mx-auto max-w-[1180px] px-4 pb-16 pt-6 sm:px-5">
        <SkelPageTitle
          labelW={54}
          titleW={116}
          titleSize={30}
          descLines={1}
          descW={480}
          className="mb-4"
        />

        {/* 概览行：左侧范围说明，右侧三级分段控件 */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <Skeleton width={168} height={11} borderRadius={4} />
          <div className="flex items-center gap-1.5">
            <Skeleton width={44} height={24} borderRadius={999} />
            <Skeleton width={62} height={24} borderRadius={999} />
            <Skeleton width={62} height={24} borderRadius={999} />
          </div>
        </div>

        {/* 筛选行：年份胶囊 + 搜索框 + 只看完整卷 */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Skeleton width={34} height={9} borderRadius={3} />
          {[40, 40, 40, 40, 40, 40].map((w, i) => (
            <Skeleton key={i} width={w} height={22} borderRadius={999} />
          ))}
          <div className="ml-auto flex items-center gap-2">
            <Skeleton width={186} height={30} borderRadius={8} />
            <Skeleton width={78} height={30} borderRadius={999} />
          </div>
        </div>
        <div className="mt-3">
          <Skeleton width={132} height={10} borderRadius={4} />
        </div>

        {/* 展开的年卡：标题行 + 2 行 × 3 列卷子卡 */}
        <section className="glass-card mt-4 px-4 py-4">
          <div className="flex items-center justify-between">
            <Skeleton width={96} height={13} borderRadius={4} />
            <Skeleton width={40} height={10} borderRadius={4} />
          </div>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="rounded-[10px] border border-line/60 px-3 py-2.5">
                <div className="flex items-center gap-1.5">
                  <Skeleton width={30} height={13} borderRadius={3} />
                  <Skeleton width={132} height={11} borderRadius={4} />
                </div>
                <div className="mt-2 flex items-center gap-1.5">
                  <Skeleton width={42} height={13} borderRadius={3} />
                  <Skeleton width={124} height={9} borderRadius={4} />
                </div>
                <div className="mt-2.5">
                  <Skeleton height={3} borderRadius={2} />
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 折叠年行：真实高度 47px 左右，条形落在中间 */}
        {Array.from({ length: 5 }).map((_, i) => (
          <div
            key={i}
            className="mt-2.5 flex h-[46px] items-center justify-between rounded-[10px] border border-line/60 px-4"
          >
            <Skeleton width={82} height={11} borderRadius={4} />
            <Skeleton width={40} height={9} borderRadius={4} />
          </div>
        ))}
      </main>
    </SkelShell>
  );
}