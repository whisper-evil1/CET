"use client";

import { useLoginLang } from "@/components/auth/login-lang";

/**
 * 演示账号一键登录（比赛演示期用，可整体移除）。
 *
 * 为什么单独一个文件：这是临时功能，比赛结束后要能干净删掉。
 * 移除方式：删除本文件 + `login-form.tsx` 里两处引用
 * （`import { DemoLogin } ...` 和 `<DemoLogin ... />`）。别处没有依赖。
 *
 * 设计取舍：
 *   - 压在登录表单**下方**：不抢主表单的视觉重心，卡片高度也更克制；
 *     评委扫完一眼表单，往下就能看到演示入口。
 *   - 只留两条文字链接（角色 + 邮箱）：比两张演示卡片省掉两百多像素高度，
 *     点击后仍是一键：先填入邮箱密码让人看见，再自动提交登录。
 *   - 账号密码明文展示改为 title 提示：演示号是公开的，但不必一直占版面。
 */

export type DemoAccount = {
  key: "student" | "admin";
  /** 身份标签，显示在按钮上方 */
  role: string;
  email: string;
  password: string;
  /** 登录成功后直达的页面 */
  next: string;
  hint: string;
};

/**
 * 演示账号。改这里就能换号，不用动登录逻辑。
 *
 * 管理员这条用的是 .env 里 ADMIN_EMAILS 白名单中的真实账号，
 * 口令与 ADMIN_BOOTSTRAP_PASSWORD 一致（线上由 scripts/ensure-admin.mjs 在启动时补建）。
 * 换口令时三处要一起改：这里、.env、线上容器重启后的补建结果。
 */
export const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    key: "student",
    role: "学生视角",
    email: "demo@cet.local",
    password: "demo1234",
    next: "/",
    hint: "已有一份作答、生词和签到记录",
  },
  {
    key: "admin",
    role: "管理员视角",
    email: "admin@cet.local",
    password: "CetAdmin@2026",
    next: "/admin",
    hint: "登录后直接进入用户数据看板",
  },
];

/** 兼容旧引用的默认演示号（学生视角） */
export const DEMO_ACCOUNT = DEMO_ACCOUNTS[0];

export function DemoLogin({
  onLogin,
  busyKey,
  disabled,
  error,
}: {
  /** 由登录页提供，复用同一套登录流程，避免两处实现走岔 */
  onLogin: (account: DemoAccount) => void;
  /** 正在进入哪个账号；null 表示空闲。两个链接各自显示进度 */
  busyKey: DemoAccount["key"] | null;
  /** 页面还没挂载完成时禁用：此时点了不会有反应，禁掉比假死好 */
  disabled: boolean;
  error: string | null;
}) {
  const { copy } = useLoginLang();
  const d = copy.demo;

  return (
    <section aria-label={d.aria} className="auth-demo">
      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
        <span className="text-[10px] font-medium tracking-[0.24em] text-accent uppercase">{d.title}</span>
        <span className="text-[10.5px] text-ink-mute">{d.autoFill}</span>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1.5">
        {DEMO_ACCOUNTS.map((account) => {
          const busy = busyKey === account.key;
          const blocked = disabled || busyKey !== null;
          const role = account.key === "admin" ? d.admin : d.student;
          const hint = account.key === "admin" ? d.adminHint : d.studentHint;
          return (
            <button
              key={account.key}
              type="button"
              onClick={() => onLogin(account)}
              disabled={blocked}
              title={`${account.email} · ${account.password} · ${hint}`}
              className="auth-demo-link"
            >
              <span>{role}</span>
              <span className="auth-demo-link-mail">{account.email}</span>
              <span className="auth-demo-link-arrow" aria-hidden="true">
                {disabled ? "…" : busy ? d.entering : "→"}
              </span>
            </button>
          );
        })}
      </div>

      {error && (
        <p className="mt-2 rounded-[6px] bg-wrong-soft px-2.5 py-1.5 text-[11px] leading-relaxed text-wrong">
          {error}
        </p>
      )}

      <p className="mt-1.5 text-[10.5px] leading-relaxed text-ink-mute">{d.note}</p>
    </section>
  );
}
