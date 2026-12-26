import type { Metadata } from "next";
import Link from "next/link";
import { PLANS, surfaceLabel, type PlanId, type QuotaSurface } from "@/lib/plan";

export const metadata: Metadata = {
  title: "版本与定价 · 阅栈 AI",
  description: "免费版、会员版与校园版的每日配额与价格说明。",
};

const ORDER: PlanId[] = ["free", "member", "campus"];


export default function PlansPage() {
  return (
    <main className="min-h-screen bg-background px-5 py-10 text-ink">
      <div className="mx-auto max-w-[960px]">
        <header className="mb-8">
          <Link
            href="/"
            className="text-[13px] text-ink-mute transition-colors hover:text-accent"
          >
            ← 返回首页
          </Link>
          <h1 className="mt-3 text-[28px] font-bold tracking-tight">版本与定价</h1>
          <p className="mt-2 max-w-[52ch] text-[14px] leading-relaxed text-ink-soft">
            真题练习、错题本、词库与学习计划<b>始终免费</b>。
            版本差异只体现在 AI 生成类功能的每日配额与教学管理能力上。
          </p>
        </header>

        <div className="grid gap-5 md:grid-cols-3">
          {ORDER.map((id) => {
            const p = PLANS[id];
            const highlight = id === "member";
            return (
              <section
                key={id}
                className={`flex flex-col rounded-[18px] border px-6 py-7 ${
                  highlight ? "border-accent bg-card shadow-[0_8px_30px_rgba(0,0,0,0.06)]" : "border-line bg-card"
                }`}
              >
                {highlight && (
                  <p className="mb-2 w-fit rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-semibold text-white">
                    最受欢迎
                  </p>
                )}
                <h2 className="text-[18px] font-semibold">{p.name}</h2>
                <p className="mt-1 text-[22px] font-bold tracking-tight">{p.price}</p>
                <ul className="mt-5 flex-1 space-y-2 text-[13px] leading-relaxed text-ink-soft">
                  {p.perks.map((perk) => (
                    <li key={perk} className="flex gap-2">
                      <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                      {perk}
                    </li>
                  ))}
                </ul>
                <div className="mt-6 border-t border-line pt-4">
                  <p className="mb-2 text-[12px] font-semibold text-ink-mute">每日 AI 配额</p>
                  <table className="w-full text-[12px] text-ink-soft">
                    <tbody>
                      {Object.entries(p.limits).map(([k, v]) => (
                        <tr key={k}>
                          <td className="py-1">{surfaceLabel(k as QuotaSurface)}</td>
                          <td className="py-1 text-right font-medium text-ink">
                            {v < 0 ? "不限" : `${v} 次`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })}
        </div>

        <section className="mt-10 rounded-[18px] border border-line bg-card px-6 py-6">
          <h2 className="text-[16px] font-semibold">常见问题</h2>
          <div className="mt-4 space-y-4 text-[13px] leading-relaxed text-ink-soft">
            <p>
              <b className="text-ink">Q：超过每日配额怎么办？</b>
              <br />
              配额按自然日（UTC+8）重置。免费版次日自动恢复；也可以升级会员提高额度。
            </p>
            <p>
              <b className="text-ink">Q：会员会按量计费吗？</b>
              <br />
              不会。会员是包月/包年订阅，配额内不额外收费。
            </p>
            <p>
              <b className="text-ink">Q：校园版如何采购？</b>
              <br />
              按校签约（≤500 席 ¥9,800/年），含教师看板、学情月报与用量审计；
              通过站内反馈联系开通。
            </p>
            <p>
              <b className="text-ink">Q：数据归属？</b>
              <br />
              无论哪个版本，学习数据都归你所有，详见
              <Link href="/privacy" className="text-accent underline underline-offset-2">
                隐私政策
              </Link>
              。
            </p>
          </div>
        </section>

        <footer className="mt-10 flex flex-wrap gap-x-5 gap-y-2 border-t border-line pt-6 text-[13px]">
          <Link href="/privacy" className="text-ink-mute transition-colors hover:text-accent">
            隐私政策
          </Link>
          <Link href="/terms" className="text-ink-mute transition-colors hover:text-accent">
            用户协议
          </Link>
        </footer>
      </div>
    </main>
  );
}
