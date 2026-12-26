"use client";

import { useEffect, useRef, useState } from "react";
import { signIn } from "next-auth/react";
import { DemoLogin, type DemoAccount } from "@/components/demo-login";
import { withSharecode } from "@/lib/share-code";
import { ResetPassword } from "@/components/reset-password";
import { postJson } from "@/lib/api-client";
import { finishProgress, markBooted, startProgress } from "@/lib/progress-client";
import { cloud, cloudReady } from "@/lib/cloud";
import { checkEmail } from "@/lib/email-rules";
import { PasswordInput } from "@/components/auth/password-input";
import { useLoginLang } from "@/components/auth/login-lang";
import { emailIssueText, localizeServerMessage } from "@/components/auth/login-copy";

/**
 * 四个视图：登录 / 注册 / 验证码登录 / 重置密码。
 *
 * reset 不进页签栏 —— 页签回答的是「用哪种方式进门」，重置密码不是进门方式，
 * 而是忘了密码时的补救路径。它由密码框下面的「忘记密码？」进入。
 */
type Mode = "login" | "register" | "otp" | "reset";

type OtpChallenge = { verificationId: string; isExistingUser: boolean };

type RegSent = {
  email: string;
  /** 云端发码回执，提交注册时一起带回去验码 */
  verificationId: string;
  ttlSec: number;
};

/** 上次登录用过的邮箱，存在本机，下次打开直接填好 */
const REMEMBER_KEY = "cet.login.email";

/**
 * 让浏览器记住这次密码。
 *
 * 关键差异：NextAuth 的 signIn() 是 fetch 提交，页面不发生导航，
 * Chrome / Edge 的密码管理器因此**不会**弹出「保存密码」——这就是用户说的
 * 「他记不住我密码」。Credential Management API 是唯一能在这种场景下主动写入的入口，
 * 不支持的内核（Safari / 部分国产内核）静默跳过，不影响登录。
 */
async function rememberPassword(email: string, password: string) {
  try {
    const w = window as unknown as {
      PasswordCredential?: new (data: { id: string; password: string; name?: string }) => Credential;
      navigator: Navigator & { credentials?: { store?: (c: Credential) => Promise<void> } };
    };
    if (!w.PasswordCredential || !w.navigator.credentials?.store) return;
    await w.navigator.credentials.store(new w.PasswordCredential({ id: email, password, name: email }));
  } catch {
    /* 用户拒绝或内核不支持，忽略 */
  }
}

export function LoginForm({
  nextPath,
  initialMode = "login",
}: {
  nextPath: string;
  /** ?mode=otp 进来时直接停在验证码页：已登录用户要靠它补建云会话 */
  initialMode?: Mode;
}) {
  const { lang, copy } = useLoginLang();
  const c = copy;

  /**
   * 登录成功后用浏览器原生导航，而不是 router.replace。
   *
   * router.replace 走的是 RSC 请求：容器慢或网络一抖就会静默失败 ——
   * 表现是「密码没错、cookie 也设上了、页面还停在登录页」，
   * 用户会以为密码错了再输一遍。location.replace 是原生导航，
   * 只要 cookie 在就一定进得去；而且同样不把登录页留在历史记录里。
   */
  const hardNavigate = (to: string) => {
    // 登录时的进度组件已经走到 100%：标记一下，让新页面别再重播一遍进场进度
    markBooted();
    window.location.replace(to);
  };
  const [mode, setMode] = useState<Mode>(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  /** 「记住我」：勾选时把邮箱密码/邮箱记到本机，取消则不写（会话本身仍按服务端 30 天） */
  const [remember, setRemember] = useState(true);
  const [loading, setLoading] = useState(false);
  /**
   * 是否已经在浏览器里挂载完成。
   *
   * 首屏是服务端直出的：HTML 里表单和按钮都在，但 onSubmit 还没绑上。
   * 这时候点「登录」，浏览器会按原生表单 GET 提交，密码被拼进地址栏
   * （/login?email=…&password=…），既难看也把密码写进了历史记录和日志。
   * 所以挂载前把提交按钮禁掉，等它变成可点，就一定走的是 fetch。
   */
  const [mounted, setMounted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** 邮箱输入框下方的即时校验提示（注册 / 邮箱验证码时用） */
  const [emailIssue, setEmailIssue] = useState<string | null>(null);
  /** 演示账号登录单独一套状态：它失败时提示的是「换个方式进」，和表单密码错要分开说。
   *  记的是「哪个演示号正在进」，两个按钮各自显示进度，避免一起变灰看不出点了哪个。 */
  const [demoBusy, setDemoBusy] = useState<DemoAccount["key"] | null>(null);
  const [demoError, setDemoError] = useState<string | null>(null);

  // 验证码登录状态
  const [channel, setChannel] = useState<"phone" | "email">("phone");
  const [target, setTarget] = useState("");
  const [code, setCode] = useState("");
  const [challenge, setChallenge] = useState<OtpChallenge | null>(null);
  const [sending, setSending] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // 注册邮箱验证码状态
  const [regSent, setRegSent] = useState<RegSent | null>(null);
  const [regSending, setRegSending] = useState(false);
  const [regCountdown, setRegCountdown] = useState(0);
  const regTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const safeNext = nextPath.startsWith("/") ? nextPath : "/";

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (regTimerRef.current) clearInterval(regTimerRef.current);
    };
  }, []);

  // 记住上次的邮箱：换设备/清缓存后重开，至少不用重新想当初注册的是哪个地址
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(REMEMBER_KEY);
      if (saved) setEmail(saved);
    } catch {
      /* 隐私模式下 localStorage 会抛错，忽略 */
    }
  }, []);

  const startCountdown = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    setCountdown(60);
    timerRef.current = setInterval(() => {
      setCountdown((n) => {
        if (n <= 1) {
          if (timerRef.current) clearInterval(timerRef.current);
          return 0;
        }
        return n - 1;
      });
    }, 1000);
  };

  const startRegCountdown = (seconds: number) => {
    if (regTimerRef.current) clearInterval(regTimerRef.current);
    setRegCountdown(seconds > 0 ? seconds : 60);
    regTimerRef.current = setInterval(() => {
      setRegCountdown((n) => {
        if (n <= 1) {
          if (regTimerRef.current) clearInterval(regTimerRef.current);
          return 0;
        }
        return n - 1;
      });
    }, 1000);
  };

  const stopRegCountdown = () => {
    if (regTimerRef.current) clearInterval(regTimerRef.current);
    setRegCountdown(0);
  };

  const switchMode = (next: Mode) => {
    setMode(next);
    setError(null);
    setEmailIssue(null);
    setDemoError(null);
    setChallenge(null);
    setCode("");
  };

  /** 注册邮箱改动：验证提示作废；地址变了，之前发到旧地址的码也不能再当数 */
  const handleRegEmailChange = (value: string) => {
    setEmail(value);
    setEmailIssue(null);
    const normalized = value.trim().toLowerCase();
    if (regSent && normalized !== regSent.email) {
      setRegSent(null);
      stopRegCountdown();
    }
  };

  const sendRegisterCode = async () => {
    if (regSending || regCountdown > 0) return;
    setError(null);
    const checked = checkEmail(email);
    if (!checked.ok) {
      const msg = emailIssueText(checked, lang);
      setEmailIssue(msg);
      setError(email.trim() ? msg : c.reg.needEmailFirst);
      return;
    }
    setEmailIssue(null);
    setRegSending(true);
    try {
      const data = await postJson<{
        email: string;
        verificationId: string;
        ttlSec: number;
        resendAfterSec: number;
      }>("/api/auth/email-code", { email: checked.email, purpose: "register" });
      setEmail(data.email);
      setRegSent({
        email: data.email,
        verificationId: data.verificationId,
        ttlSec: data.ttlSec,
      });
      startRegCountdown(data.resendAfterSec);
    } catch (err) {
      const msg = err instanceof Error ? err.message : c.errors.codeSendFail;
      setError(localizeServerMessage(msg, lang));
    } finally {
      setRegSending(false);
    }
  };

  const sendCode = async () => {
    if (sending || countdown > 0) return;
    setError(null);
    setEmailIssue(null);

    if (!cloudReady || !cloud) {
      setError(c.errors.cloudUnavailable);
      return;
    }

    const value = target.trim();
    if (channel === "phone" && !/^1\d{10}$/.test(value)) {
      setError(c.errors.invalidPhone);
      return;
    }
    if (channel === "email") {
      const checked = checkEmail(value);
      if (!checked.ok) {
        const msg = emailIssueText(checked, lang);
        setEmailIssue(msg);
        setError(msg);
        return;
      }
    }

    setSending(true);
    try {
      const sent = await cloud.auth.sendOtp(
        channel === "phone" ? { phone: value } : { email: value },
      );
      if (sent.error || !sent.data) {
        setError(localizeServerMessage(sent.error?.message ?? c.errors.codeSendFail, lang));
        return;
      }
      setChallenge({
        verificationId: sent.data.verificationId,
        isExistingUser: sent.data.isExistingUser,
      });
      startCountdown();
    } catch (err) {
      const msg = err instanceof Error ? err.message : c.errors.codeSendFail;
      setError(localizeServerMessage(msg, lang));
    } finally {
      setSending(false);
    }
  };

  /**
   * 尽力建立云会话。
   *
   * 为什么需要：云模型的调用身份来自云服务 Auth（SDK 里 database / storage / llm
   * 共用 `auth.getAccessToken()`），而本站的主登录是自己的邮箱密码。只在本地签
   * JWT、不建云会话的话，模型调用会稳定返回 login_required，也就是「问 AI」永远
   * 停在演示模式。
   *
   * 能做与不能做：云侧账号只有在跑过验证码登录后才会存在（云 Auth 不允许免验证
   * 密码注册），密码也可能与本站不同。所以这里只做「能成就成」：失败一律静默，
   * 绝不因为云侧没有账号就挡住本地登录。
   *
   * 限时 1.2 秒：登录是用户站在门口等的动作，不能被这条旁路拖住。
   */
  const ensureCloudSession = async (accountEmail: string, accountPassword: string) => {
    if (!cloudReady || !cloud) return;
    try {
      const result = await Promise.race([
        cloud.auth.signInWithPassword({ email: accountEmail, password: accountPassword }),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 1200)),
      ]);
      if (result && !result.error) {
        // 会话已由 SDK 落到 storage，后续 cloud.llm 调用自动带上身份
        void cloud.auth.getAccessToken().then((token) => {
          if (token) console.info("[cloud] 云会话已建立，AI 答疑可用真模型");
        });
      }
    } catch {
      /* 云侧无此账号或密码不同，属预期情况 */
    }
  };

  const loginWithPassword = async (
    accountEmail: string,
    accountPassword: string,
    failHint?: string,
    /** 覆盖登录后的落点：管理员演示号要直达 /admin，而不是回首页 */
    navigateTo?: string,
    /** 调用方（演示号 / 注册流程）已经亮起的进度会话，复用同一段进度 */
    existingToken?: number,
  ) => {
    // 登录全程走统一进度组件（像素书桌 + 左→右进度条），进度跟接口响应耗时同步；
    // 真正登录成功后走到 100% 再跳转，失败立即收场把错误提示露出来。
    const token =
      existingToken ?? startProgress("task", { label: "正在登录", expectedMs: 900 });
    let ok = false;
    try {
      const result = await signIn("credentials", {
        email: accountEmail,
        password: accountPassword,
        redirect: false,
      });

      if (result?.error) {
        throw new Error(failHint ?? c.errors.loginFail);
      }

      // 记住我：勾选才写邮箱 / 请浏览器记密码；取消时顺手清掉旧邮箱
      const normalized = accountEmail.trim().toLowerCase();
      try {
        if (remember) window.localStorage.setItem(REMEMBER_KEY, normalized);
        else window.localStorage.removeItem(REMEMBER_KEY);
      } catch {
        /* 隐私模式下 localStorage 会抛错，忽略 */
      }
      if (remember) void rememberPassword(normalized, accountPassword);

      // 顺带把云会话建起来，成功与否都不影响这次登录
      await ensureCloudSession(normalized, accountPassword);

      ok = true;
      await finishProgress(token, true);
      hardNavigate(navigateTo ?? safeNext);
    } finally {
      if (!ok) void finishProgress(token, false);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    setError(null);

    try {
      if (mode === "otp") {
        if (!cloudReady || !cloud) {
          setError(c.errors.cloudUnavailable);
          return;
        }
        if (!challenge) {
          setError(c.errors.needChallenge);
          return;
        }
        const value = target.trim();
        if (!/^\d{4,8}$/.test(code.trim())) {
          setError(c.errors.needCode);
          return;
        }

        // 验证码校验 → 探针 → 建会话：整段等待都由进度组件呈现
        const token = startProgress("task", { label: "正在登录", expectedMs: 1000 });
        // 失败时先收掉进度（收场动画不阻塞错误提示）再写错误文案
        const fail = (msg: string) => {
          void finishProgress(token, false);
          setError(msg);
        };
        try {
          const verified = await cloud.auth.verifyOtp({
            verificationId: challenge.verificationId,
            token: code.trim(),
            isExistingUser: challenge.isExistingUser,
            ...(channel === "phone" ? { phone: value } : { email: value }),
          });

          if (verified.error) {
            fail(localizeServerMessage(verified.error.message ?? c.errors.otpVerifyFail, lang));
            return;
          }

          const accessToken = await cloud.auth.getAccessToken();
          if (!accessToken) {
            fail(c.errors.cloudSessionFail);
            return;
          }

          // 先用服务端探针确认这个 token 能换到云端身份，并把失败原因显示出来，
          // 避免只看到「会话建立失败」这种无法定位的提示。
          const probe = (await fetch(withSharecode("/api/auth/otp-probe"), {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ accessToken, originHint: window.location.origin }),
          })
            .then((res) => res.json())
            .catch(() => null)) as { ok?: boolean; status?: number | null; reason?: string } | null;

          if (!probe?.ok) {
            const detail = [probe?.status ?? "", probe?.reason ?? "network"].filter(Boolean).join(" ");
            fail(c.errors.probeFail(detail));
            return;
          }

          const result = await signIn("cloud-otp", {
            accessToken,
            originHint: window.location.origin,
            redirect: false,
          });
          if (result?.error) {
            fail(c.errors.otpSignInFail);
            return;
          }

          await finishProgress(token, true);
          hardNavigate(safeNext);
          return;
        } catch (err) {
          void finishProgress(token, false);
          throw err;
        }
      }

      if (mode === "register") {
        const checked = checkEmail(email);
        if (!checked.ok) {
          const msg = emailIssueText(checked, lang);
          setEmailIssue(msg);
          setError(msg);
          return;
        }
        const digits = code.replace(/\D/g, "");
        if (!regSent || regSent.email !== checked.email) {
          setError(c.reg.needCode);
          return;
        }
        if (!digits) {
          setError(c.reg.needCode);
          return;
        }
        if (digits.length !== 6) {
          setError(c.reg.codeDigits(6 - digits.length));
          return;
        }
        if (password.length < 6) {
          setError(c.reg.pwdShort);
          return;
        }
        // 注册 + 自动登录走同一段进度：从提交注册开始一直跟到 100%
        const token = startProgress("task", { label: "正在注册并登录", expectedMs: 1200 });
        try {
          await postJson("/api/auth/register", {
            email: checked.email,
            password,
            name: name.trim() || undefined,
            code: digits,
            verificationId: regSent.verificationId,
          });
          await loginWithPassword(checked.email, password, c.errors.registerAutoLoginFail, undefined, token);
          return;
        } catch (err) {
          void finishProgress(token, false);
          throw err;
        }
      }

      await loginWithPassword(email, password);
    } catch (err) {
      const msg = err instanceof Error ? err.message : c.errors.generic;
      setError(localizeServerMessage(msg, lang));
    } finally {
      setLoading(false);
    }
  };

  /**
   * 演示账号一键登录。
   *
   * 点链接后先把邮箱和密码真实写进上面的输入框（受控 state），留一小段
   * 停顿让人看清填了什么，再自动提交——既是「一键填入」，也是「一键登录」。
   * 失败时不重复「密码不对」这种没用的提示——演示号被重置是平台侧的事，
   * 用户能做的只有换一个入口，所以直接给换入口的办法。
   */
  const handleDemoLogin = async (account: DemoAccount) => {
    if (demoBusy || !mounted) return;
    setDemoBusy(account.key);
    setDemoError(null);
    setError(null);
    setMode("login");
    setEmail(account.email);
    setPassword(account.password);

    // 一键演示号：点下去就亮进度组件，进度一路跟到登录完成
    const token = startProgress("task", { label: "正在登录", expectedMs: 1000 });

    // 让人看见账号密码被填进表单，再自动提交；过短会像没填，过长像卡住
    await new Promise((resolve) => setTimeout(resolve, 420));

    try {
      /**
       * 管理员那条登录后直达 /admin：评委不用再去找「我的」里的入口。
       * 必须过一道 withSharecode：线上有分享码门禁，裸跳 /admin 会被网关
       * 拦成「链接不完整」，看起来就像登录失败了。
       */
      await loginWithPassword(
        account.email,
        account.password,
        undefined,
        withSharecode(account.next),
        token,
      );
    } catch (err) {
      void finishProgress(token, false);
      const detail = err instanceof Error ? err.message : "未知原因";
      setDemoError(
        account.key === "admin" ? c.demo.failAdmin(detail) : c.demo.failStudent(detail),
      );
      setDemoBusy(null);
    }
  };

  /*
   * 重置密码整块换掉登录视图（页签、演示卡、标题都不要）。
   *
   * 放在所有 hook 之后 return 是安全的：上面的 useState/useEffect 已经按固定顺序执行完，
   * 这里只是渲染分支变化，不会触发「hook 数量不一致」那种错误。
   * 复用 loginWithPassword 而不是在重置组件里再写一遍 signIn：
   * 登录成功要写 localStorage、请浏览器存密码、再原生导航，三件事只该有一份实现。
   */
  if (mode === "reset") {
    return (
      <div className="auth-login-stack">
        <div className="auth-card">
          <ResetPassword
            initialEmail={email}
            onBack={() => switchMode("login")}
            onLogin={(accountEmail, accountPassword) =>
              loginWithPassword(accountEmail, accountPassword, c.errors.resetAutoLoginFail)
            }
          />
        </div>
      </div>
    );
  }

  const headline = c.headline[mode];
  const subline = c.subline[mode];
  const regMinutes = regSent ? Math.max(1, Math.round(regSent.ttlSec / 60)) : 5;

  return (
    <div className="auth-login-stack">
      {/* 玻璃登录卡：分段切换、表单、底部注册链接与演示账号都在卡里 */}
      <div className="auth-card">
        <div className="w-full">
          {/*
            分段切换：只保留「登录 / 验证码」两种进门方式；
            注册入口按参考图移到表单下方做文字链接（点一下切到注册视图）。
            注册视图下高亮停在「登录」（它是登录的子路径），保持卡片高度稳定。
          */}
          <div
            className="auth-seg mb-5"
            role="tablist"
            aria-label={c.switch.tabAria}
            data-index={mode === "otp" ? 1 : 0}
          >
            <span className="auth-seg-thumb" aria-hidden="true" />
            {(
              [
                { key: "login", label: c.tabs.login },
                { key: "otp", label: c.tabs.otp },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={mode === tab.key || (tab.key === "login" && mode === "register")}
                onClick={() => switchMode(tab.key)}
                className={`auth-seg-btn${
                  mode === tab.key || (tab.key === "login" && mode === "register") ? " is-on" : ""
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div key={mode} className="auth-pane">
            <h2 className="auth-title">{headline}</h2>
            <p className="auth-subtitle">{subline}</p>

            <form onSubmit={handleSubmit} className={`mt-5 ${mode === "register" ? "space-y-3" : "space-y-4"}`}>
              {mode === "otp" ? (
                <>
                  <div className="auth-channel" role="tablist" aria-label="验证码渠道">
                    {(
                      [
                        { key: "phone", label: c.otp.channelPhone },
                        { key: "email", label: c.otp.channelEmail },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        role="tab"
                        data-channel={item.key}
                        aria-selected={channel === item.key}
                        onClick={() => {
                          setChannel(item.key);
                          setTarget("");
                          setChallenge(null);
                          setCode("");
                          setError(null);
                          setEmailIssue(null);
                        }}
                        className={`auth-channel-btn${channel === item.key ? " is-on" : ""}`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>

                  <Field label={channel === "phone" ? c.field.phone : c.field.email}>
                    <input
                      type={channel === "phone" ? "tel" : "email"}
                      required
                      value={target}
                      onChange={(event) => {
                        setTarget(event.target.value);
                        if (emailIssue) setEmailIssue(null);
                      }}
                      onBlur={() => {
                        if (channel !== "email" || !target.trim()) return;
                        const checked = checkEmail(target);
                        setEmailIssue(checked.ok ? null : emailIssueText(checked, lang));
                      }}
                      maxLength={channel === "phone" ? 11 : 64}
                      placeholder={channel === "phone" ? c.ph.phone : c.ph.email}
                      autoComplete={channel === "phone" ? "tel" : "email"}
                      aria-invalid={channel === "email" && !!emailIssue}
                      aria-describedby={channel === "email" && emailIssue ? "email-issue" : undefined}
                      className="w-full"
                    />
                    {channel === "email" && emailIssue && (
                      <span id="email-issue" className="auth-field-issue">
                        {emailIssue}
                      </span>
                    )}
                  </Field>

                  <Field label={c.field.code}>
                    <div className="flex gap-2">
                      <input
                        inputMode="numeric"
                        required
                        value={code}
                        onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
                        maxLength={8}
                        placeholder={c.ph.code}
                        autoComplete="one-time-code"
                        className="min-w-0 flex-1"
                      />
                      <button
                        type="button"
                        onClick={sendCode}
                        disabled={sending || countdown > 0}
                        className="auth-chip-btn shrink-0 whitespace-nowrap px-3.5 text-[12.5px] text-ink-soft transition-colors hover:text-ink disabled:opacity-45"
                      >
                        {countdown > 0 ? c.action.countdown(countdown) : sending ? c.action.sending : c.action.getCode}
                      </button>
                    </div>
                  </Field>

                  {challenge && (
                    <p className="auth-note">
                      {challenge.isExistingUser ? c.otp.sentExisting : c.otp.sentNew}
                    </p>
                  )}
                </>
              ) : mode === "register" ? (
                <>
                  <Field label={c.field.email}>
                    <input
                      id="login-email"
                      name="email"
                      type="email"
                      required
                      value={email}
                      onChange={(event) => handleRegEmailChange(event.target.value)}
                      onBlur={() => {
                        if (!email.trim()) return;
                        const checked = checkEmail(email);
                        setEmailIssue(checked.ok ? null : emailIssueText(checked, lang));
                      }}
                      placeholder={c.ph.email}
                      autoComplete="email"
                      aria-invalid={!!emailIssue}
                      aria-describedby={emailIssue ? "email-issue" : undefined}
                      className="w-full"
                    />
                    {emailIssue && (
                      <span id="email-issue" className="auth-field-issue">
                        {emailIssue}
                      </span>
                    )}
                  </Field>

                  <Field label={c.field.code}>
                    <div className="flex gap-2">
                      <input
                        id="register-code"
                        name="code"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        value={code}
                        onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                        maxLength={6}
                        placeholder={c.ph.code}
                        className="min-w-0 flex-1"
                      />
                      <button
                        type="button"
                        onClick={sendRegisterCode}
                        disabled={regSending || regCountdown > 0 || !mounted}
                        className="auth-chip-btn shrink-0 whitespace-nowrap px-3.5 text-[12.5px] text-ink-soft transition-colors hover:text-ink disabled:opacity-45"
                      >
                        {regCountdown > 0
                          ? c.action.resendIn(regCountdown)
                          : regSending
                            ? c.action.sending
                            : c.action.sendCode}
                      </button>
                    </div>
                  </Field>

                  {regSent && (
                    <p className="auth-note">{c.reg.sentTo(regSent.email, regMinutes)}</p>
                  )}

                  <div className="grid grid-cols-2 gap-2.5">
                    <Field label={c.field.nickname}>
                      <input
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        maxLength={20}
                        placeholder={c.ph.nickname}
                        className="w-full"
                      />
                    </Field>
                    <Field label={c.field.password}>
                      <PasswordInput
                        id="login-password"
                        name="password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        placeholder={c.ph.password}
                        autoComplete="new-password"
                        showLabel={c.meta.showPwd}
                        hideLabel={c.meta.hidePwd}
                      />
                    </Field>
                  </div>
                </>
              ) : (
                <>
                  {/*
                    登录时可填邮箱，也可填绑过的手机号。
                    类型用 text 而不是 email：type="email" 在手机上只弹英文键盘，
                    数字键要翻两页，用手机号登录的人第一步就被卡住。
                  */}
                  <Field label={c.field.emailOrPhone}>
                    <input
                      id="login-email"
                      name="email"
                      type="text"
                      required
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      placeholder={c.ph.emailOrPhone}
                      autoComplete="username"
                      className="w-full"
                    />
                  </Field>

                  <Field label={c.field.password}>
                    <PasswordInput
                      id="login-password"
                      name="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder={c.ph.password}
                      autoComplete="current-password"
                      showLabel={c.meta.showPwd}
                      hideLabel={c.meta.hidePwd}
                    />
                  </Field>

                  {/*
                    参考图的「记住我 + 忘记密码」同一行：
                    左边控制本机是否记住邮箱/密码，右边忘记密码进入找回视图。
                  */}
                  <div className="auth-meta-row">
                    <label className="auth-remember">
                      <input
                        type="checkbox"
                        checked={remember}
                        onChange={(event) => setRemember(event.target.checked)}
                      />
                      <span>{c.meta.rememberMe}</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => switchMode("reset")}
                      className="auth-link-btn"
                    >
                      {c.meta.forgot}
                    </button>
                  </div>
                </>
              )}

              {error && (
                <p className="rounded-[6px] bg-wrong-soft px-3 py-2 text-[12px] text-wrong">{error}</p>
              )}

              {mode === "register" && (
                <p className="text-[11px] leading-relaxed text-ink-mute">
                  注册即表示你已阅读并同意
                  <a href="/terms" target="_blank" rel="noreferrer" className="mx-0.5 text-accent underline underline-offset-2">
                    《用户协议》
                  </a>
                  与
                  <a href="/privacy" target="_blank" rel="noreferrer" className="mx-0.5 text-accent underline underline-offset-2">
                    《隐私政策》
                  </a>
                  。
                </p>
              )}

              <button
                type="submit"
                disabled={loading || !mounted}
                className="auth-btn-dark w-full rounded-[14px] py-3 text-[14px] font-semibold text-white disabled:opacity-45"
              >
                {loading
                  ? c.action.working
                  : mode === "login"
                    ? c.action.login
                    : mode === "register"
                      ? c.action.register
                      : c.action.otpLogin}
              </button>
            </form>

            {/* 卡片底部的注册 / 登录切换：点一下切到对应视图，不刷新页面 */}
            <p className="auth-switch">
              {mode === "register" ? (
                <>
                  {c.switch.haveAccount}
                  <button
                    type="button"
                    className="auth-switch-link"
                    onClick={() => switchMode("login")}
                  >
                    {c.switch.toLogin}
                  </button>
                </>
              ) : (
                <>
                  {c.switch.noAccount}
                  <button
                    type="button"
                    className="auth-switch-link"
                    onClick={() => switchMode("register")}
                  >
                    {c.switch.toRegister}
                  </button>
                </>
              )}
            </p>
          </div>

          {/*
            演示账号收进登录卡底部（与参考图里主按钮下方的「OR / 第三方登录」同位）：
            只在登录页签显示；注册/验证码页签保留同高占位，
            避免卡片在切换页签时上下跳，「卡片尺寸固定」才成立。
          */}
          <div
            className={`auth-demo-under${mode !== "login" ? " is-hidden" : ""}`}
            aria-hidden={mode !== "login"}
          >
            <DemoLogin
              onLogin={(account) => void handleDemoLogin(account)}
              busyKey={demoBusy}
              disabled={!mounted}
              error={demoError}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="auth-label">{label}</span>
      {children}
    </label>
  );
}
