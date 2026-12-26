"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * 登录 / 注册页的中英文切换。
 *
 * 为什么只做这一页，不接 i18n 框架：
 *   全站正文是中文的英语学习材料，翻译整站没有意义也不会做。
 *   真正需要英文的是「还没决定要不要用的人」—— 评委、外校同学、留学生，
 *   他们第一眼看到的是登录页。让这一页能切英文，比挂一个 next-intl 划算得多。
 *
 * 为什么不用 window.navigator.language 自动判定：
 *   站点的默认受众是中文用户，首屏跳成英文会很别扭。默认永远中文，
 *   只有用户自己点了 EN 才切 —— 选择权交出去，不做猜测。
 *
 * 为什么用 localStorage 而不是 cookie：
 *   这边只需要「这台设备记住偏好」，不需要服务端读它渲染 HTML。
 *   登录页本身是 force-dynamic 的客户端表单，客户端读到再渲染没有水合问题。
 */

export type LoginLang = "zh" | "en";

const STORAGE_KEY = "cet.login.lang";

/** 词条表。键名按用途分组，不按页面区块分组 —— 同一句文案会被多处复用 */
const DICT = {
  zh: {
    /* 品牌与标题 */
    brandSub: "ReadStack AI Practice",
    headlineLogin: "账号密码登录",
    headlineRegister: "创建一个账号",
    headlineOtp: "用验证码登录",
    subLogin: "欢迎回来，请登录您的账号",
    subRegister: "只要邮箱和密码，30 秒搞定",
    subOtp: "手机或邮箱收码即可，新用户自动创建",

    /* 页签 */
    tabLogin: "登录",
    tabRegister: "注册",
    tabOtp: "验证码",

    /* 字段标签与占位符 */
    labelAccount: "账号",
    labelAccountRegister: "邮箱",
    labelPassword: "密码",
    labelNickname: "昵称",
    labelCode: "验证码",
    labelPhone: "手机号",
    labelEmail: "邮箱",
    phAccount: "请输入邮箱或手机号",
    phEmail: "请输入邮箱",
    phPassword: "请输入密码",
    phPasswordNew: "至少 6 位",
    phNickname: "可以不填",
    phCode: "6 位验证码",
    phPhone: "11 位手机号",

    /* 行内动作 */
    remember: "记住我",
    forgot: "忘记密码",
    showPassword: "显示密码",
    hidePassword: "隐藏密码",
    keepSignedIn: "登录状态保持 30 天，不用重复登录。",

    /* 主按钮 */
    submitLogin: "登录",
    submitRegister: "注册并登录",
    submitOtp: "验证码登录",
    submitting: "处理中…",
    sendCode: "获取验证码",
    sending: "发送中…",

    /* 底部切换链 */
    otherWays: "其他登录方式",
    noAccount: "还没有账号？",
    goRegister: "立即注册",
    hasAccount: "已有账号？",
    goLogin: "去登录",
    useOtp: "用验证码登录",
    usePwd: "用密码登录",

    /* 演示账号 */
    demoTitle: "演示账号",
    demoDesc: "免注册，点一下就进去",
    demoPublic: "演示账号公用，别往里存私人内容。",
    demoEnter: "进入",
    demoEntering: "进入中…",
    demoLoading: "载入中…",

    /* 语言切换 */
    switchTo: "English",
  },
  en: {
    brandSub: "ReadStack AI Practice",
    headlineLogin: "Sign in",
    headlineRegister: "Create an account",
    headlineOtp: "Sign in with a code",
    subLogin: "Welcome back. Sign in to pick up where you left off.",
    subRegister: "Just an email and a password — 30 seconds.",
    subOtp: "Get a code by phone or email. New users are created automatically.",

    tabLogin: "Sign in",
    tabRegister: "Sign up",
    tabOtp: "Code",

    labelAccount: "Account",
    labelAccountRegister: "Email",
    labelPassword: "Password",
    labelNickname: "Nickname",
    labelCode: "Code",
    labelPhone: "Phone",
    labelEmail: "Email",
    phAccount: "Email or phone number",
    phEmail: "you@example.com",
    phPassword: "Enter your password",
    phPasswordNew: "At least 6 characters",
    phNickname: "Optional",
    phCode: "6-digit code",
    phPhone: "11-digit number",

    remember: "Remember me",
    forgot: "Forgot password",
    showPassword: "Show password",
    hidePassword: "Hide password",
    keepSignedIn: "You stay signed in for 30 days.",

    submitLogin: "Sign in",
    submitRegister: "Sign up",
    submitOtp: "Sign in",
    submitting: "Working…",
    sendCode: "Send code",
    sending: "Sending…",

    otherWays: "Other ways to sign in",
    noAccount: "No account yet?",
    goRegister: "Sign up",
    hasAccount: "Already have an account?",
    goLogin: "Sign in",
    useOtp: "Use a code instead",
    usePwd: "Use a password instead",

    demoTitle: "Demo accounts",
    demoDesc: "No sign-up needed — one click to get in",
    demoPublic: "Shared accounts. Please don't put anything personal in them.",
    demoEnter: "Enter",
    demoEntering: "Entering…",
    demoLoading: "Loading…",

    switchTo: "中文",
  },
} as const;

export type LoginDict = (typeof DICT)["zh"];

/**
 * 读语言偏好。
 *
 * 首帧一律返回 zh，等 effect 里读到 localStorage 再切 ——
 * 服务端渲染拿不到 localStorage，若在初始化时直接读会报水合不一致。
 * 代价是英文用户会看到一帧中文，但登录页首帧本就是骨架，察觉不到。
 */
export function useLoginLang() {
  const [lang, setLangState] = useState<LoginLang>("zh");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "en" || saved === "zh") {
        setLangState(saved);
        // 首帧就要把 <html lang> 摆正：左侧静态文案靠 CSS 认这个属性，
        // 只 setState 不设属性的话，切完英文那一半还是中文
        document.documentElement.lang = saved === "en" ? "en" : "zh-CN";
      }
    } catch {
      /* 隐私模式读不了就保持默认中文 */
    }
  }, []);

  const setLang = useCallback((next: LoginLang) => {
    setLangState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* 存不了也只是下次回到中文，不影响本次切换 */
    }
    // 让浏览器与读屏软件知道当前语言，顺带影响系统级断词与拼写检查
    document.documentElement.lang = next === "en" ? "en" : "zh-CN";
  }, []);

  const toggle = useCallback(() => {
    setLang(lang === "zh" ? "en" : "zh");
  }, [lang, setLang]);

  return { lang, setLang, toggle, t: DICT[lang] };
}