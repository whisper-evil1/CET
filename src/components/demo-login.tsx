"use client";

/**
 * 演示账号一键登录卡片（比赛演示期用，可整体移除）。
 *
 * 为什么单独一个文件：这是临时功能，比赛结束后要能干净删掉。
 * 移除方式：删除本文件 + `login-form.tsx` 里两处引用
 * （`import { DemoLogin } ...` 和 `<DemoLogin ... />`）。别处没有依赖。
 *
 * 设计取舍：
 *   - 放在表单**上方**：打开登录页第一眼就看到，评委不用滚动、不用注册。
 *   - 账号密码明文显示：这是公开的演示号，藏着反而让人要去翻文档。
 *   - 单点直达：点按钮直接登录，不需要「先填入再点登录」两步。
 *   - 两个身份并列：学生视角看刷题体验，管理员视角直接进用户数据看板。
 *     评委要确认「这产品有后端」，让他多点两次才找到后台就没意义了。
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
  /** 正在进入哪个账号；null 表示空闲。两个按钮各自显示进度 */
  busyKey: DemoAccount["key"] | null;
  /** 页面还没挂载完成时禁用：此时点了不会有反应，禁掉比假死好 */
  disabled: boolean;
  error: string | null;
}) {
  return (
    <section
      aria-label="演示账号"
      className="mb-7 rounded-[10px] border border-line bg-paper-deep/60 p-4"
    >
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-[10.5px] tracking-[0.24em] text-accent uppercase">Demo</p>
        <span className="text-[10.5px] text-ink-mute">免注册 · 直接进</span>
      </div>

      <p className="mt-2 font-serif text-[15px] leading-snug text-ink">
        先用演示账号看一眼，全程不用注册
      </p>

      <div className="mt-3 space-y-2">
        {DEMO_ACCOUNTS.map((account) => {
          const busy = busyKey === account.key;
          const blocked = disabled || busyKey !== null;
          return (
            <div
              key={account.key}
              className="rounded-[8px] border border-line bg-paper px-3 py-2.5 transition hover:border-ink-mute/60"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[12.5px] text-ink">
                    {account.role}
                    <span className="ml-1.5 font-mono text-[10.5px] text-ink-mute">{account.email}</span>
                  </p>
                  <p className="mt-0.5 font-mono text-[10.5px] text-ink-mute">
                    密码 {account.password}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLogin(account)}
                  disabled={blocked}
                  className="shrink-0 rounded-full bg-ink px-3.5 py-1.5 text-[11.5px] text-paper transition-opacity hover:opacity-88 disabled:opacity-45"
                >
                  {disabled ? "载入中…" : busy ? "进入中…" : "进入 →"}
                </button>
              </div>
              <p className="mt-1.5 text-[10.5px] text-ink-mute">{account.hint}</p>
            </div>
          );
        })}
      </div>

      {error && (
        <p className="mt-2.5 rounded-[6px] bg-wrong-soft px-2.5 py-2 text-[11.5px] leading-relaxed text-wrong">
          {error}
        </p>
      )}

      <p className="mt-2.5 text-[10.5px] leading-relaxed text-ink-mute">
        演示账号是公用的，请不要往里存私人内容。想留自己的数据，用下面的表单注册。
      </p>
    </section>
  );
}
