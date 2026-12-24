"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

/**
 * 全站（登录页 + 首页）共用的语言偏好：简体中文 / English (UK)。
 *
 * - 默认简体中文；语言切换按钮只在登录页显示（首页顶部不再放下拉）。
 * - 存在 localStorage 的同一个 key 里：登录页主动切成 English (UK) 后进首页仍是英文，反之亦然。
 * - 只负责「当前语言」状态；具体文案由各页自己的字典提供
 *   （登录页 login-copy.ts，首页 home-copy.ts）。
 * - 未包 Provider 的页面读到 fallback 中文；首次访问（无本地偏好）默认中文。
 */
export type SiteLang = "zh" | "en";

/** 历史原因 key 叫 cet.login.lang，首页复用同一个，避免同一浏览器两套偏好打架 */
export const SITE_LANG_KEY = "cet.login.lang";

type Ctx = {
  lang: SiteLang;
  setLang: (lang: SiteLang) => void;
};

const SiteLangContext = createContext<Ctx | null>(null);

export function SiteLangProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<SiteLang>("zh");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(SITE_LANG_KEY);
      if (saved === "en" || saved === "zh") setLangState(saved);
    } catch {
      /* 隐私模式读不了 localStorage，就用默认中文 */
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    document.documentElement.lang = lang === "en" ? "en" : "zh-CN";
  }, [lang, ready]);

  const setLang = useCallback((next: SiteLang) => {
    setLangState(next);
    try {
      window.localStorage.setItem(SITE_LANG_KEY, next);
    } catch {
      /* 存不了就只在本次会话生效 */
    }
  }, []);

  const value = useMemo<Ctx>(() => ({ lang, setLang }), [lang, setLang]);

  return <SiteLangContext.Provider value={value}>{children}</SiteLangContext.Provider>;
}

const FALLBACK: Ctx = { lang: "zh", setLang: () => {} };

export function useSiteLang(): Ctx {
  return useContext(SiteLangContext) ?? FALLBACK;
}

/** 顶部导航右侧的语言下拉：与登录页同款选项，样式收成与导航胶囊一致的小号。
 *  窄桌面（<1280）导航已占满整行，选项收成「中文 / EN」省出位置，避免把导航挤出屏幕。 */
export function SiteLangSwitch({ className = "" }: { className?: string }) {
  const { lang, setLang } = useSiteLang();
  const [compact, setCompact] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1279px)");
    const sync = () => setCompact(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const label = lang === "en" ? "Switch language" : "切换语言";
  return (
    <span className={`site-lang ${className}`.trim()}>
      <select
        className="site-lang-select"
        aria-label={label}
        title={label}
        value={lang}
        onChange={(event) => setLang(event.target.value === "en" ? "en" : "zh")}
      >
        <option value="zh">{compact ? "中文" : "简体中文"}</option>
        <option value="en">{compact ? "EN" : "English (UK)"}</option>
      </select>
      <svg className="site-lang-caret" viewBox="0 0 12 12" aria-hidden="true">
        <path
          d="M2.5 4.5 6 8l3.5-3.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}
