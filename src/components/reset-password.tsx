"use client";

import { useEffect, useRef, useState } from "react";
import { postJson } from "@/lib/api-client";
import { parseEmail } from "@/lib/email-rules";
import { passwordIssue } from "@/lib/password-policy";
import { ForgotPasswordPhone } from "@/components/forgot-password-phone";
import { PasswordInput } from "@/components/auth/password-input";
import { useLoginLang } from "@/components/auth/login-lang";
import { emailIssueText, localizeServerMessage, passwordIssueText } from "@/components/auth/login-copy";

/**
 * 忘记密码 → 收验证码 → 换新密码。
 *
 * 为什么单独一个组件、而不是往 login-form 里再加一个页签：
 * 登录页那三个页签是「用哪种方式进门」，重置密码不是进门的方式，
 * 是一条独立的补救路径（进来时往往还憋着「我密码是啥」的情绪）。
 * 混进页签栏，会让人以为它和「验证码登录」是一回事。
 * 所以做成登录页上的次入口：点「忘记密码？」进入，左上角返回。
 *
 * 为什么不新开一个 /forgot 路由：
 * 重置前的人一定在登录页。多一次整页跳转就多一次首屏水合等待
 * （线上实测十几秒），中途还可能被分享码/平台拦截打断。
 * 同一个页面里切视图，邮箱还能从登录表单带过来，少输一次。
 */

type SentState = {
  email: string;
  /** 码是否真的发到邮箱了。false = 服务端没配邮件服务，码直接显示在页面上 */
  delivered: boolean;
  devCode?: string;
  ttlSec: number;
};

export function ResetPassword({
  initialEmail,
  onBack,
  onLogin,
}: {
  /** 登录表单里已经填过的邮箱，带过来省一次输入 */
  initialEmail?: string;
  onBack: () => void;
  /** 重置成功后自动登录；成功时内部会直接导航离开，失败则抛错 */
  onLogin: (email: string, password: string) => Promise<void>;
}) {
  const { lang, copy } = useLoginLang();
  const c = copy.reset;
  const cf = copy.field;
  const ph = copy.ph;
  const ac = copy.action;

  const [email, setEmail] = useState(initialEmail ?? "");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [sent, setSent] = useState<SentState | null>(null);
  const [sending, setSending] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  /** 密码是否已经改成功。自动登录失败时靠它把话说清楚：改没改，是两件事 */
  const [done, setDone] = useState(false);
  /**
   * 水合完成前禁用提交。
   * 和登录表单同一个理由：首屏是服务端直出的，此时点提交走的是浏览器原生 GET，
   * 新密码会被拼进地址栏并留在历史记录里。
   */
  const [mounted, setMounted] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  /**
   * 默认渠道：登录表单里已经填过邮箱就顺着填邮箱，否则默认短信。
   *
   * 这个应用的常规进门方式是手机号验证码，还有一批账号根本没绑邮箱。
   * 默认停在邮箱上，最常见的那批人一进来就得先看一句「发不出去」再自己找切换。
   */
  const [channel, setChannel] = useState<"phone" | "email">(() => {
    const typed = (initialEmail ?? "").trim();
    if (!typed) return "phone";
    return /^1[3-9]\d{9}$/.test(typed) ? "phone" : "email";
  });

  useEffect(() => {
    setMounted(true);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const startCountdown = (seconds: number) => {
    if (timerRef.current) clearInterval(timerRef.current);
    setCountdown(seconds > 0 ? seconds : 60);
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

  const sendCode = async () => {
    if (sending || countdown > 0) return;
    setError(null);

    const checked = parseEmail(email);
    if (!checked.ok) {
      setError(emailIssueText(checked, lang));
      return;
    }

    setSending(true);
    try {
      const data = await postJson<{
        email: string;
        delivered: boolean;
        devCode?: string;
        ttlSec: number;
        resendAfterSec: number;
      }>("/api/auth/email-code", { email: checked.email, purpose: "reset" });

      setEmail(data.email);
      setSent({
        email: data.email,
        delivered: data.delivered,
        devCode: data.devCode,
        ttlSec: data.ttlSec,
      });
      startCountdown(data.resendAfterSec);
    } catch (err) {
      const msg = err instanceof Error ? err.message : c.sendFail;
      setError(localizeServerMessage(msg, lang));
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setError(null);

    const checked = parseEmail(email);
    if (!checked.ok) {
      setError(emailIssueText(checked, lang));
      return;
    }
    if (!code.trim()) {
      setError(c.needCode);
      return;
    }
    // 密码规则与「我的 → 修改密码」同一份，见 lib/password-policy.ts
    const issue = passwordIssue(password);
    if (issue) {
      setError(passwordIssueText(issue, lang));
      return;
    }
    if (password !== confirm) {
      setError(c.pwdMismatch);
      return;
    }

    setSubmitting(true);
    try {
      await postJson<{ email: string; passwordSet: boolean }>("/api/auth/reset-password", {
        email: checked.email,
        code: code.trim(),
        newPassword: password,
      });

      // 改密码已经成功。从这里开始，任何失败都不能再说「重置失败」——
      // 用户会以为密码没改，从而又去点一次发送验证码。
      setDone(true);

      try {
        await onLogin(checked.email, password);
      } catch (err) {
        const detail = err instanceof Error ? err.message : "unknown";
        setError(c.autoLoginFail(detail));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : c.resetFail;
      setError(localizeServerMessage(msg, lang));
    } finally {
      setSubmitting(false);
    }
  };

  /**
   * 密码已经改好、但自动登录没成功时，让用户在这里原地再试一次。
   * 成功的话 onLogin 内部会直接导航离开；失败也只说明登录这一步失败，
   * 所以文案仍然是「密码已经改好了」。
   */
  const retryLogin = async () => {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await onLogin(email.trim().toLowerCase(), password);
    } catch (err) {
      const detail = err instanceof Error ? err.message : "unknown";
      setError(c.retryLoginFail(detail));
    } finally {
      setSubmitting(false);
    }
  };

  const shell = (node: React.ReactNode) => (
    <div data-view="reset" className="w-full max-w-[360px]">
      <button
        type="button"
        onClick={onBack}
        className="auth-back-btn"
      >
        {c.back}
      </button>
      {node}
    </div>
  );

  /* 手机号渠道：整块交给 ForgotPasswordPhone（发码 / 验码 / 换密码 / 自动登录都在它里面） */
  if (channel === "phone") {
    return shell(
      <>
        <h2 className="auth-title">{c.title}</h2>
        <p className="auth-subtitle">{c.subPhone}</p>

        <ChannelTabs channel={channel} onChange={setChannel} />

        <div className="mt-6">
          <ForgotPasswordPhone
            variant="page"
            onLogin={onLogin}
            onDone={onBack}
            onCancel={onBack}
          />
        </div>

        <p className="auth-footnote">{c.noteAfter}</p>
      </>,
    );
  }

  const minutes = sent ? Math.max(1, Math.round(sent.ttlSec / 60)) : 5;

  return shell(
    <>
      <h2 className="auth-title">{done ? c.doneTitle : c.title}</h2>
      <p className="auth-subtitle">{done ? c.subDone : c.subEmail}</p>

      {/* 已经改成功之后不再给切换：那时候唯一该做的事是登录回去 */}
      {!done && <ChannelTabs channel={channel} onChange={setChannel} />}

      <form onSubmit={handleSubmit} className="mt-7 space-y-4">
        <Field label={cf.resetEmail}>
          <input
            type="email"
            name="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder={ph.resetEmail}
            autoComplete="email"
            className="w-full"
          />
        </Field>

        <Field label={cf.code}>
          <div className="flex gap-2">
            <input
              inputMode="numeric"
              name="code"
              required
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
              maxLength={6}
              placeholder={ph.code6}
              autoComplete="one-time-code"
              className="min-w-0 flex-1 font-mono tracking-[0.12em]"
            />
            <button
              type="button"
              onClick={sendCode}
              disabled={sending || countdown > 0 || !mounted}
              className="auth-chip-btn shrink-0 whitespace-nowrap px-3.5 text-[12.5px] text-ink-soft transition-colors hover:text-ink disabled:opacity-45"
            >
              {countdown > 0 ? ac.resendIn(countdown) : sending ? ac.sending : ac.sendCode}
            </button>
          </div>
        </Field>

        {/*
          没配邮件服务时，码没法真发到邮箱（服务端会在日志里打，并回传到这里）。
          不给出去等于整条重置流程在比赛现场走不通，所以直接显示；
          配了 RESEND_API_KEY 之后这个分支不会再出现。
          做成按钮：点一下填进输入框，评委不用手抄 6 位数字。
        */}
        {sent && !sent.delivered && sent.devCode && (
          <button
            type="button"
            onClick={() => setCode(sent.devCode ?? "")}
            className="auth-devcode"
          >
            <span className="auth-devcode-title">{c.devTitle}</span>
            <span className="auth-devcode-row">
              <b>{sent.devCode}</b>
              <i>{c.devFill}</i>
            </span>
          </button>
        )}

        {sent && sent.delivered && <p className="auth-note">{c.sentTo(sent.email, minutes)}</p>}

        <Field label={c.newPwd}>
          <PasswordInput
            name="newPassword"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder={ph.newPassword}
            autoComplete="new-password"
            className="w-full"
            showLabel={copy.meta.showPwd}
            hideLabel={copy.meta.hidePwd}
          />
        </Field>

        <Field label={c.confirm}>
          <PasswordInput
            name="confirmPassword"
            required
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            placeholder={ph.confirmPassword}
            autoComplete="new-password"
            className="w-full"
            showLabel={copy.meta.showPwd}
            hideLabel={copy.meta.hidePwd}
          />
        </Field>

        <p className="auth-footnote !mt-1">{c.pwdHint}</p>

        {error && (
          <p className="rounded-[6px] bg-wrong-soft px-3 py-2 text-[12px] leading-relaxed text-wrong">
            {error}
          </p>
        )}

        {done ? (
          /*
           * 改成功之后不能再让这个按钮走一次 form submit：
           * 验证码是一次性的，已经作废，再提交只会得到「还没获取验证码」，
           * 让刚改完密码的人以为自己又失败了。这里改成重试自动登录。
           */
          <button
            type="button"
            onClick={() => void retryLogin()}
            disabled={submitting}
            className="auth-btn-dark w-full rounded-[14px] py-3 text-[14px] font-semibold text-white disabled:opacity-45"
          >
            {submitting ? c.signingIn : c.enterNew}
          </button>
        ) : (
          <button
            type="submit"
            disabled={submitting || !mounted}
            className="auth-btn-dark w-full rounded-[14px] py-3 text-[14px] font-semibold text-white disabled:opacity-45"
          >
            {submitting ? c.resetting : c.resetBtn}
          </button>
        )}
      </form>

      <p className="auth-footnote">{c.noteAfter}</p>
    </>,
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

/**
 * 渠道切换：短信 / 邮箱。样式与登录/注册页签同一套（浅灰轨道 + 黑色滑块）。
 */
function ChannelTabs({
  channel,
  onChange,
}: {
  channel: "phone" | "email";
  onChange: (next: "phone" | "email") => void;
}) {
  const { copy } = useLoginLang();
  const c = copy.reset;
  const tabs: { key: "phone" | "email"; label: string }[] = [
    { key: "phone", label: c.channel.phone },
    { key: "email", label: c.channel.email },
  ];
  return (
    <div role="tablist" aria-label={c.channelAria} className="auth-channel mt-5">
      {tabs.map((tab) => {
        const active = channel === tab.key;
        return (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={active}
            data-channel={tab.key}
            onClick={() => onChange(tab.key)}
            className={`auth-channel-btn${active ? " is-on" : ""}`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
