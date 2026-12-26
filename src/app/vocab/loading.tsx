import Skeleton from "react-loading-skeleton";
import { SkelShell } from "@/components/skeleton";

/**
 * /vocab 路由级加载骨架。
 *
 * 真实页面（生词本视图）：大标题「生词本」+ 右上三个胶囊（词书 / 导入 / 学习数据）
 * → 分段（学习中 52 / 已掌握）+ 右侧排序
 * → 今日待复习提示
 * → 两张训练入口卡（背单词 · 连对 3 次才算过 / 单词串故事）
 * → 搜索框
 * → 单词行（音标、词性释义、例句、进度）。
 *
 * 单词行做到"条数固定 + 行高贴合"就够了：这一页首屏能见约 4 行，
 * 铺 4 行即可，多铺只会在窄屏撑出滚动条，切换时反而抖动。
 */
export default function VocabLoading() {
  return (
    <SkelShell>
      <main className="pt-2">
        <div className="mx-auto max-w-[1180px] px-5 pb-28 sm:px-6">
          {/* 标题 + 右上操作组 */}
          <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-line py-7">
            <Skeleton width={96} height={30} borderRadius={6} />
            <div className="flex items-center gap-1.5">
              <Skeleton width={58} height={28} borderRadius={999} />
              <Skeleton width={44} height={28} borderRadius={999} />
              <Skeleton width={44} height={28} borderRadius={999} />
              <Skeleton width={74} height={28} borderRadius={999} />
            </div>
          </div>

          {/* 分段 + 右侧排序 */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Skeleton width={78} height={26} borderRadius={999} />
              <Skeleton width={66} height={26} borderRadius={999} />
            </div>
            <div className="flex items-center gap-1.5">
              <Skeleton width={56} height={10} borderRadius={4} />
              <Skeleton width={44} height={10} borderRadius={4} />
            </div>
          </div>
          <div className="mt-2">
            <Skeleton width={196} height={10} borderRadius={4} />
          </div>

          {/* 两张训练入口卡 */}
          <div className="mt-3 space-y-2">
            {[0, 1].map((i) => (
              <div
                key={i}
                className="flex items-center justify-between rounded-[10px] border border-line/70 px-3.5 py-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <Skeleton circle width={18} height={18} />
                    <Skeleton width={i === 0 ? 148 : 128} height={12} borderRadius={4} />
                  </div>
                  <div className="mt-1.5">
                    <Skeleton
                      width={i === 0 ? 320 : 360}
                      height={9}
                      borderRadius={4}
                    />
                  </div>
                </div>
                <Skeleton width={40} height={11} borderRadius={4} />
              </div>
            ))}
          </div>

          {/* 搜索框 */}
          <div className="mt-3">
            <Skeleton height={38} borderRadius={9} />
          </div>

          {/* 单词行：4 行，每行音标 / 释义 / 例句 / 右侧进度 */}
          <div className="mt-4 divide-y divide-line/70">
            {[
              { head: 92, def: 208, ex: 264 },
              { head: 56, def: 292, ex: 212 },
              { head: 64, def: 236, ex: 188 },
              { head: 74, def: 188, ex: 240 },
            ].map((row, i) => (
              <div key={i} className="flex items-start gap-3 py-3.5">
                <Skeleton circle width={22} height={22} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <Skeleton width={row.head} height={15} borderRadius={4} />
                    <Skeleton width={72} height={9} borderRadius={4} />
                    <Skeleton width={34} height={13} borderRadius={3} />
                  </div>
                  <div className="mt-1.5">
                    <Skeleton width={row.def} height={11} borderRadius={4} />
                  </div>
                  <div className="mt-1.5">
                    <Skeleton width={row.ex} height={9} borderRadius={4} />
                  </div>
                  <div className="mt-1.5">
                    <Skeleton width={96} height={9} borderRadius={4} />
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Skeleton width={22} height={9} borderRadius={4} />
                  <Skeleton width={10} height={10} borderRadius={3} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </main>
    </SkelShell>
  );
}