"use client";

import { useState } from "react";

/**
 * 带「显示 / 隐藏密码」眼睛按钮的输入框。
 * 参考图（STARFIND 登录页）里密码框右侧的眼睛；登录 / 注册 / 重置共用同一份，
 * 样式由 globals.css 的 .auth-pwd-* 统一收口，内联在「我的」页时也保持一致。
 */
type Props = Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> & {
  className?: string;
  /** 无障碍文案，由调用方按当前语言传入 */
  showLabel?: string;
  hideLabel?: string;
};

export function PasswordInput({
  className = "",
  showLabel = "显示密码",
  hideLabel = "隐藏密码",
  ...rest
}: Props) {
  const [show, setShow] = useState(false);
  const label = show ? hideLabel : showLabel;
  return (
    <div className="auth-pwd-wrap">
      <input
        {...rest}
        type={show ? "text" : "password"}
        className={`auth-pwd-input ${className}`.trim()}
      />
      <button
        type="button"
        className="auth-eye"
        onClick={() => setShow((v) => !v)}
        aria-label={label}
        title={label}
        aria-pressed={show}
      >
        {show ? (
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path
              d="M3 3l18 18M10.6 10.7a2.5 2.5 0 0 0 3.5 3.5M9.9 5.1A10.6 10.6 0 0 1 12 4.9c4.5 0 7.8 3 9.2 6.1.4.9.4 1.9 0 2.8-.4.9-1 1.8-1.8 2.6M6.1 6.7C4.4 7.9 3.1 9.6 2.8 10.9c-.3 1 0 2.1.6 2.9 1.3 1.8 3.6 3.1 6.3 3.1 1 0 2-.2 2.9-.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path
              d="M2.8 11.1C4.2 8 7.5 5 12 5s7.8 3 9.2 6.1c.4.9.4 1.9 0 2.8C19.8 17 16.5 20 12 20s-7.8-3-9.2-6.1a3.2 3.2 0 0 1 0-2.8Z"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            <circle cx="12" cy="12.5" r="2.7" fill="none" stroke="currentColor" strokeWidth="1.6" />
          </svg>
        )}
      </button>
    </div>
  );
}
