import Link from "next/link";
import type { ReactNode } from "react";

/**
 * 法务/说明类静态页骨架（隐私政策、用户协议、定价页共用）：
 * 窄栏正文 + 顶部返回 + 底部互链，保持与站点一致的纸墨配色。
 */
export function LegalShell({
  title,
  updated,
  children,
  toc,
}: {
  title: string;
  updated: string;
  children: ReactNode;
  toc?: { id: string; label: string }[];
}) {
  return (
    <main className="min-h-screen bg-background px-5 py-10 text-ink">
      <div className="mx-auto max-w-[720px]">
        <header className="mb-8">
          <Link
            href="/"
            className="text-[13px] text-ink-mute transition-colors hover:text-accent"
          >
            ← 返回首页
          </Link>
          <h1 className="mt-3 text-[28px] font-bold tracking-tight">{title}</h1>
          <p className="mt-2 text-[12px] text-ink-mute">最近更新：{updated}</p>
        </header>

        {toc && toc.length > 0 && (
          <nav
            aria-label="目录"
            className="mb-8 rounded-[14px] border border-line bg-card px-5 py-4"
          >
            <p className="mb-2 text-[12px] font-semibold text-ink-soft">目录</p>
            <ul className="grid gap-1.5 sm:grid-cols-2">
              {toc.map((t) => (
                <li key={t.id}>
                  <a
                    href={`#${t.id}`}
                    className="text-[13px] text-ink-mute transition-colors hover:text-accent"
                  >
                    {t.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        )}

        <article className="space-y-8">{children}</article>

        <footer className="mt-12 flex flex-wrap gap-x-5 gap-y-2 border-t border-line pt-6 text-[13px]">
          <Link href="/privacy" className="text-ink-mute transition-colors hover:text-accent">
            隐私政策
          </Link>
          <Link href="/terms" className="text-ink-mute transition-colors hover:text-accent">
            用户协议
          </Link>
          <Link href="/plans" className="text-ink-mute transition-colors hover:text-accent">
            版本与定价
          </Link>
        </footer>
      </div>
    </main>
  );
}

export function LegalSection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-6">
      <h2 className="mb-3 text-[18px] font-semibold">{title}</h2>
      <div className="space-y-3 text-[14px] leading-[1.9] text-ink-soft">{children}</div>
    </section>
  );
}
