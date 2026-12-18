"use client";

import { useEffect, useRef, useState } from "react";
import { postJson } from "@/lib/api-client";
import { cloud, cloudReady } from "@/lib/cloud";
import { passwordIssue } from "@/lib/password-policy";
import { PasswordInput } from "@/components/auth/password-input";
import { useLoginLang } from "@/components/auth/login-lang";
import { localizeServerMessage, passwordIssueText } from "@/components/auth/login-copy";

/**
 * 忘记密码的**手机号**通道。
 *
 * 为什么必须补这条路：短信验证码登录是本站的主要进门方式，一批账号只有手机号、
 * 连邮箱都没绑。以前的「忘记密码」只有邮箱一条路，对这些人等于没有找回功能 ——
 * 只能去「我的」现绑一个邮箱，可他们恰恰连密码都忘了、根本进不去。
 *
 * 凭证从哪来：和绑定手机号、验证码登录共用同一套 —— 浏览器用云 SDK 发码验码，
 * 拿到 accessToken 交给服务端，服务端再拿它去云端换身份。手机号本身自报无效。
 *
 * 两种用法（variant）：
 *   - inline：嵌在「我的 → 修改密码」里。号码是账号已绑的那个，只读锁定，
 *     因为这一屏改的是「我自己」的密码，能换号就等于能改别人的；
 *     没绑手机号时给一个「去绑定手机号」的出口。
 *   - page：登录页的「忘记密码」。人还没进门，站里不知道他是谁，
 *     号码必须手输；改完顺手用「手机号 + 新密码」自动登录一次。
 *
 * 文案走登录页语言上下文（copy.phone）：登录页里跟着右上角下拉切中英文；
 * 嵌在「我的」页时没有 Provider，自动回退中文。
 */
type Props = {
  /** 已知号码（我的页）；为空时按 variant 决定是手输还是引导去绑定 */
  phone?: string | null;
  variant?: "inline" | "page";
  /** 嵌在别的面板里时不要自带外框（渠道切换栏已经在外层了） */
  bare?: boolean;
  /** inline 且账号没绑手机号时，跳去上面的绑定面板 */
  onBindPhone?: () => void;
  /** 密码已落库 */
  onDone: () => void;
  onCancel: () => void;
  /** page 变体：改完之后用新密码自动登录；失败由本组件兜住，不改结论 */
  onLogin?: (identifier: string, password: string) => Promise<void>;
};

export function ForgotPasswordPhone({
  phone,
  variant = "inline",
  bare = false,
  onBindPhone,
  onDone,
  onCancel,
  onLogin,
}: Props) {
  const { lang, copy } = useLoginLang();
  const cp = copy.phone;

  const locked = Boolean(phone);
  const [target, setTarget] = useState(phone ?? "");
  const [code, setCode] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [challenge, setChallenge] = useState<{
    verificationId: string;
    isExistingUser: boolean;
  } | null>(null);
  const [sending, setSending] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [loginMsg, setLoginMsg] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearInterval(timer.current);
    },
    [],
  );

  const startCountdown = () => {
    if (timer.current) clearInterval(timer.current);
    setCountdown(60);
    timer.current = setInterval(() => {
      setCountdown((n) => {
        if (n <= 1) {
          if (timer.current) clearInterval(timer.current);
          return 0;
        }
        return n - 1;
      });
    }, 1000);
  };

  const sendCode = async () => {
    if (sending || countdown > 0) return;
    setError(null);
    setLoginMsg(null);

    if (!cloudReady || !cloud) {
      setError(cp.cloudUnavailable);
      return;
    }
    const value = target.trim();
    if (!/^1[3-9]\d{9}$/.test(value)) {
      setError(cp.invalidPhone);
      return;
    }

    setSending(true);
    try {
      const sent = await cloud.auth.sendOtp({ phone: value });
      if (sent.error || !sent.data) {
        setError(localizeServerMessage(sent.error?.message ?? cp.sendFail, lang));
        return;
      }
      setChallenge({
        verificationId: sent.data.verificationId,
        isExistingUser: sent.data.isExistingUser,
      });
      startCountdown();
    } catch (err) {
      setError(
        localizeServerMessage(err instanceof Error ? err.message : cp.sendFail, lang),
      );
    } finally {
      setSending(false);
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setLoginMsg(null);

    const value = target.trim();
    if (!/^1[3-9]\d{9}$/.test(value)) return setError(cp.invalidPhone);
    if (!challenge) return setError(cp.needChallenge);
    if (!/^\d{4,8}$/.test(code.trim())) return setError(cp.needCode);
    // 规则与「修改密码」表单同一份，见 lib/password-policy.ts
    const issue = passwordIssue(next);
    if (issue) return setError(passwordIssueText(issue, lang));
    if (next !== confirm) return setError(cp.pwdMismatch);

    setSubmitting(true);
    try {
      if (!cloud || !cloudReady) throw new Error(cp.cloudUnavailable);
      const verified = await cloud.auth.verifyOtp({
        verificationId: challenge.verificationId,
        token: code.trim(),
        isExistingUser: challenge.isExistingUser,
        phone: value,
      });
      if (verified.error) {
        setError(localizeServerMessage(verified.error.message ?? cp.verifyFail, lang));
        return;
      }

      const accessToken = await cloud.auth.getAccessToken();
      if (!accessToken) {
        setError(cp.cloudSessionFail);
        return;
      }

      await postJson("/api/auth/reset-password-phone", {
        accessToken,
        phone: value,
        newPassword: next,
        originHint: window.location.origin,
      });

      /*
       * 密码已经落库。从这里往后不管提示成什么样，都不能说「失败」——
       * 否则用户会再发一次码，然后在「验证码已用过」上卡死。
       */
      setDone(true);
      setCode("");
      setNext("");
      setConfirm("");
      setChallenge(null);

      if (variant === "page" && onLogin) {
        try {
          await onLogin(value, next);
        } catch (err) {
          const detail = err instanceof Error ? err.message : "unknown";
          setLoginMsg(cp.autoLoginFail(detail));
        }
      }
    } catch (err) {
      setError(
        localizeServerMessage(err instanceof Error ? err.message : cp.resetFail, lang),
      );
    } finally {
      setSubmitting(false);
    }
  };

  /* ---------- 样式：page 变体走登录页白卡的一套，inline 维持「我的」页的紧凑样式 ---------- */
  const isPage = variant === "page";
  const inputBase = isPage
    ? "min-w-0 flex-1"
    : "min-w-0 flex-1 rounded-[6px] border border-line bg-paper px-3 py-2 text-[13px] text-ink outline-none focus:border-accent";
  const codeInput = isPage
    ? "min-w-0 flex-1 font-mono tracking-[0.12em]"
    : "min-w-0 flex-1 rounded-[6px] border border-line bg-paper px-3 py-2 font-mono text-[13px] tracking-[0.3em] text-ink outline-none focus:border-accent";
  const sendBtn = isPage
    ? "auth-chip-btn shrink-0 whitespace-nowrap px-3.5 text-[12.5px] text-ink-soft transition-colors hover:text-ink disabled:opacity-45"
    : "shrink-0 rounded-[6px] bg-ink px-3 py-2 text-[12px] text-paper disabled:opacity-40";
  const primaryBtn = isPage
    ? "auth-btn-dark w-full rounded-[14px] py-3 text-[14px] font-semibold text-white disabled:opacity-45"
    : "shrink-0 rounded-[6px] bg-accent px-4 py-2 text-[12px] text-paper disabled:opacity-40";
  const hintCls = isPage
    ? "auth-footnote"
    : "mt-2 text-[11px] leading-relaxed text-ink-mute";

  const label = (text: string) =>
    isPage ? (
      <span className="auth-label">{text}</span>
    ) : (
      <span className="mb-1.5 block text-[11.5px] tracking-[0.1em] text-ink-mute">{text}</span>
    );

  /*
   * 外框：登录页自带排版，嵌进「忘记当前密码」面板时（bare）也不该再套一层边框 ——
   * 三层边框叠在一起，看起来像三个不相干的框。所以只有一个地方决定包不包。
   * 写成普通函数而不是组件：做成组件的话每次渲染都是新类型，输入框会被卸载重建、丢焦点。
   */
  const frame = (node: React.ReactNode) =>
    isPage || bare ? (
      <div data-view="forgot-phone">{node}</div>
    ) : (
      <div data-view="forgot-phone" className="mt-4 rounded-[10px] border border-line bg-paper-deep p-4">
        {node}
      </div>
    );

  /* ---------- 改好了 ---------- */
  if (done) {
    const body = (
      <>
        {isPage ? (
          <p className="auth-title">{cp.done}</p>
        ) : (
          <p className="text-[13px] text-ink">{cp.done}</p>
        )}
        <p
          className={
            isPage
              ? "auth-subtitle"
              : "mt-1.5 text-[11.5px] leading-relaxed text-ink-mute"
          }
        >
          {variant === "page" ? cp.donePageSub : cp.doneInlineSub}
        </p>
        {loginMsg && (
          <p
            className={
              isPage
                ? "mt-3 rounded-[10px] border border-[rgba(166,57,43,0.16)] bg-wrong-soft px-3 py-2 text-[12px] leading-relaxed text-wrong"
                : "mt-2 rounded-[6px] bg-wrong-soft px-3 py-2 text-[12px] leading-relaxed text-wrong"
            }
          >
            {loginMsg}
          </p>
        )}
        <div className="mt-4">
          <button
            type="button"
            onClick={onDone}
            className={
              isPage
                ? "auth-btn-dark w-full rounded-[14px] py-3 text-[14px] font-semibold text-white"
                : "rounded-full bg-ink px-4 py-2 text-[12.5px] text-paper"
            }
          >
            {variant === "page" ? cp.back : cp.ok}
          </button>
        </div>
      </>
    );
    return frame(body);
  }

  /* ---------- 没绑手机号（仅我的页会遇到） ---------- */
  if (!locked && !isPage) {
    return frame(
      <>
        <p className="text-[11.5px] leading-relaxed text-ink-mute">{cp.noPhone}</p>
        <div className="mt-3 flex items-center gap-3">
          <button
            type="button"
            onClick={onBindPhone}
            className="rounded-full bg-ink px-4 py-2 text-[12.5px] text-paper"
          >
            {cp.bindPhone}
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="px-2 py-2 text-[12px] text-ink-mute hover:text-ink"
          >
            {cp.cancel}
          </button>
        </div>
      </>,
    );
  }

  /* ---------- 表单 ---------- */
  const form = (
    <form onSubmit={submit}>
      {isPage ? (
        <div className="space-y-4">
          <label className="block">
            {label(cp.labelPhone)}
            <div className="flex gap-2">
              <input
                type="tel"
                name="resetPhone"
                required
                value={target}
                onChange={(event) => setTarget(event.target.value.replace(/\D/g, "").slice(0, 11))}
                placeholder={cp.phPhone}
                autoComplete="tel"
                className="min-w-0 flex-1"
              />
              <button
                type="button"
                onClick={sendCode}
                disabled={sending || countdown > 0}
                className={sendBtn}
              >
                {countdown > 0 ? cp.resendIn(countdown) : sending ? cp.sending : cp.getCode}
              </button>
            </div>
          </label>

          <label className="block">
            {label(cp.labelSmsCode)}
            <input
              inputMode="numeric"
              name="resetPhoneCode"
              required
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 8))}
              maxLength={8}
              placeholder={cp.phSmsCode}
              autoComplete="one-time-code"
              className="w-full font-mono tracking-[0.12em]"
            />
          </label>

          {challenge && <p className="auth-note">{cp.sentNote(countdown)}</p>}

          <label className="block">
            {label(cp.newPwd)}
            <PasswordInput
              name="resetPhoneNewPassword"
              required
              value={next}
              onChange={(event) => setNext(event.target.value)}
              placeholder={cp.phNewPwd}
              autoComplete="new-password"
              className="w-full"
              showLabel={copy.meta.showPwd}
              hideLabel={copy.meta.hidePwd}
            />
          </label>

          <label className="block">
            {label(cp.confirm)}
            <PasswordInput
              name="resetPhoneConfirm"
              required
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              placeholder={cp.phConfirm}
              autoComplete="new-password"
              className="w-full"
              showLabel={copy.meta.showPwd}
              hideLabel={copy.meta.hidePwd}
            />
          </label>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={target}
              name="resetPhone"
              readOnly
              aria-label={cp.labelPhone}
              className="min-w-0 flex-1 cursor-default rounded-[6px] border border-line bg-paper px-3 py-2 font-mono text-[12.5px] text-ink-soft outline-none"
            />
            <button
              type="button"
              onClick={sendCode}
              disabled={sending || countdown > 0}
              className={sendBtn}
            >
              {countdown > 0 ? cp.countdown(countdown) : sending ? cp.sending : cp.sendCode}
            </button>
          </div>

          {challenge && (
            <p className="mt-2 text-[11px] leading-relaxed text-ink-mute">
              {cp.sentNote(countdown)}
            </p>
          )}

          <div className="mt-2 flex flex-wrap gap-2">
            <input
              value={code}
              name="resetPhoneCode"
              onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 8))}
              inputMode="numeric"
              maxLength={8}
              placeholder={cp.phSmsCodeShort}
              autoComplete="one-time-code"
              className={codeInput}
            />
            <input
              value={next}
              name="resetPhoneNewPassword"
              onChange={(event) => setNext(event.target.value)}
              type="password"
              placeholder={cp.newPwd}
              autoComplete="new-password"
              className={inputBase}
            />
          </div>

          <div className="mt-2 flex flex-wrap gap-2">
            <input
              value={confirm}
              name="resetPhoneConfirm"
              onChange={(event) => setConfirm(event.target.value)}
              type="password"
              placeholder={cp.phConfirm}
              autoComplete="new-password"
              className={inputBase}
            />
            <button type="submit" disabled={submitting} className={primaryBtn}>
              {submitting ? cp.resetting : cp.resetBtn}
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="shrink-0 px-2 py-2 text-[12px] text-ink-mute hover:text-ink"
            >
              {cp.cancel}
            </button>
          </div>
        </>
      )}

      {isPage && <p className={`mt-2 ${hintCls}`}>{cp.hintPage}</p>}
      {!isPage && <p className={hintCls}>{cp.hintInline}</p>}

      {error && (
        <p
          className={
            isPage
              ? "mt-3 rounded-[10px] border border-[rgba(166,57,43,0.16)] bg-wrong-soft px-3 py-2 text-[12px] leading-relaxed text-wrong"
              : "mt-2 rounded-[6px] bg-wrong-soft px-3 py-2 text-[12px] leading-relaxed text-wrong"
          }
        >
          {error}
        </p>
      )}

      {isPage && (
        <div className="mt-4 space-y-2">
          <button type="submit" disabled={submitting} className={primaryBtn}>
            {submitting ? cp.resetting : cp.resetBtn}
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="block w-full py-1 text-center text-[12px] text-ink-mute transition-colors hover:text-ink"
          >
            {cp.backPlain}
          </button>
        </div>
      )}
    </form>
  );

  return frame(form);
}
