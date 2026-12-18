"use client";

import { useLoginLang } from "./login-lang";

type Lang = "en" | "zh";

/**
 * 登录页左栏主标语：默认英文，点一下切中文，再点回英文。
 *
 * 文案两行对仗：
 *   EN  The chapters you’ve read never fade,
 *       the roads you’ve walked still echo.
 *   ZH  读过的篇章不会消失，
 *       走过的路自有回响。
 *
 * 语言状态放进 LoginLangProvider：右上角语言下拉主动切换时，标语跟着切到对应语言；
 * 单独点标语仍然可以即时切换，互不冲突。
 */
const TAGLINE: Record<Lang, { lines: [string, string]; hint: string; label: string }> = {
  en: {
    lines: ["The chapters you’ve read never fade,", "the roads you’ve walked still echo."],
    hint: "点击切换中文",
    label: "Switch tagline to Chinese",
  },
  zh: {
    lines: ["读过的篇章不会消失，", "走过的路自有回响。"],
    hint: "Click to switch to English",
    label: "Switch tagline to English",
  },
};

export function HeroTagline() {
  const { lang, toggleTagLang } = useLoginLang();
  const { lines, hint, label } = TAGLINE[lang];

  return (
    <>
      <h1 className="font-serif text-[clamp(22px,2.72vw,36px)] leading-[1.34] tracking-[-0.01em] text-ink">
        <button
          type="button"
          className="auth-tagline block w-full text-left"
          onClick={toggleTagLang}
          aria-label={label}
          title={label}
        >
          {lines.map((line, i) => (
            <span
              key={`${lang}-${i}`}
              className="auth-tagline-line block w-fit max-w-full"
              style={{ animationDelay: i === 0 ? "0ms" : "70ms" }}
            >
              {line}
            </span>
          ))}
        </button>
      </h1>
      <p
        key={`hint-${lang}`}
        className="auth-tagline-hint mt-2.5 text-[11px] tracking-[0.14em] text-ink-mute select-none"
        aria-hidden="true"
      >
        {hint}
      </p>
    </>
  );
}
