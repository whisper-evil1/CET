"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { LOGIN_COPY, type LoginCopy, type LoginLang } from "./login-copy";
import { SITE_LANG_KEY } from "@/components/site-lang";

/**
 * 登录页语言上下文：简体中文 / English (UK)。
 *
 * - 默认简体中文；右上角下拉是站内唯一的语言切换入口，选择会写入 localStorage 记忆。
 * - 主标语（HeroTagline）保留「默认英文，点一下切中文」的独立交互；只有用户在
 *   语言下拉里主动切换语言时，才把标语同步到对应语言。
 */
type Ctx = {
  lang: LoginLang;
  copy: LoginCopy;
  setLang: (lang: LoginLang) => void;
  tagLang: "en" | "zh";
  toggleTagLang: () => void;
};

const STORAGE_KEY = SITE_LANG_KEY;
const LoginLangContext = createContext<Ctx | null>(null);

export function LoginLangProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<LoginLang>("zh");
  const [tagLang, setTagLang] = useState<"en" | "zh">("zh");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "en" || saved === "zh") {
        setLangState(saved);
        setTagLang(saved === "zh" ? "zh" : "en");
      }
    } catch {
      /* 隐私模式读不了 localStorage，就用默认中文 */
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    document.documentElement.lang = lang === "en" ? "en" : "zh-CN";
  }, [lang, ready]);

  const setLang = useCallback((next: LoginLang) => {
    setLangState(next);
    setTagLang(next === "zh" ? "zh" : "en");
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* 存不了就只在本次会话生效 */
    }
  }, []);

  const toggleTagLang = useCallback(() => {
    setTagLang((prev) => (prev === "en" ? "zh" : "en"));
  }, []);

  const value = useMemo<Ctx>(
    () => ({ lang, copy: LOGIN_COPY[lang], setLang, tagLang, toggleTagLang }),
    [lang, setLang, tagLang, toggleTagLang],
  );

  return <LoginLangContext.Provider value={value}>{children}</LoginLangContext.Provider>;
}

const FALLBACK: Ctx = {
  lang: "zh",
  copy: LOGIN_COPY.zh,
  setLang: () => {},
  tagLang: "zh",
  toggleTagLang: () => {},
};

export function useLoginLang(): Ctx {
  return useContext(LoginLangContext) ?? FALLBACK;
}

/** 参考图右上角的语言下拉：普通 select + 自绘箭头，移动端走原生选择器 */
export function LoginLangSwitch() {
  const { lang, copy, setLang } = useLoginLang();
  return (
    <div className="auth-lang">
      <select
        className="auth-lang-select"
        aria-label={copy.lang.label}
        title={copy.lang.label}
        value={lang}
        onChange={(event) => setLang(event.target.value === "en" ? "en" : "zh")}
      >
        <option value="zh">{copy.lang.zh}</option>
        <option value="en">{copy.lang.en}</option>
      </select>
      <svg className="auth-lang-caret" viewBox="0 0 12 12" aria-hidden="true">
        <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}
