"use client";

import { HeroTagline } from "./hero-tagline";
import { useLoginLang } from "./login-lang";

/**
 * 登录页左栏（品牌 + 主标语 + 说明 + 特性标签）。
 * 做成客户端组件是为了跟随右上角的语言下拉切换中英文；左栏本身只是文案。
 */
export function LoginHero() {
  const { copy } = useLoginLang();
  return (
    <div className="auth-content flex w-full flex-col justify-between">
      <div>
        <p className="font-serif text-[21px] leading-none tracking-tight text-ink">{copy.page.brand}</p>
        <p className="mt-2 text-[12px] tracking-[0.26em] text-ink-mute uppercase">{copy.page.brandSub}</p>
      </div>

      <div>
        <HeroTagline />
        <p className="mt-4 max-w-[42ch] text-[13.5px] leading-[1.9] text-ink-soft">{copy.page.desc}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {copy.page.tags.map((tag) => (
          <span key={tag} className="auth-tag">
            {tag}
          </span>
        ))}
      </div>
    </div>
  );
}
