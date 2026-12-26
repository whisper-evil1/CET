"use client";

import { useState } from "react";
import { apiFetch } from "@/lib/api-client";

import { Button } from "@/components/ui/button";
type ResetResult = {
  userId: string;
  email: string;
  temporaryPassword: string;
  /** 旧凭据是否已从保险库撤掉。false 时旧密码可能仍能把账号恢复回去 */
  vaultReady?: boolean;
};

/**
 * 管理员重置学生密码。
 *
 * 交互上两件事是刻意的：
 *   1. **二次确认**。改密码是破坏性操作 —— 学生原来那个密码会立刻失效，
 *      他自己还不知道。一次误点就是一封「密码不对」的工单。
 *   2. **结果只显示一次，且不自动消失、不写进 DOM 之外的任何地方**。
 *      这个临时密码只在管理员脑子里/这张卡里，刷新页面就没了。
 *      所以按钮文案要说清「离开这一页就要重来一次」，否则管理员很容易
 *      点了就走、回头找不到密码，只能再重置一遍。
 */
export function ResetPasswordButton({
  userId,
  email,
  className,
}: {
  userId: string;
  email: string;
  className?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState<ResetResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const doReset = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const data = await apiFetch<ResetResult>("/api/admin/users/reset-password", {
        method: "POST",
        body: JSON.stringify({ userId }),
      });
      setResult(data);
      setConfirming(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "重置失败，稍后再试");
    } finally {
      setBusy(false);
    }
  };

  if (result) {
    return (
      <div className="mt-2 rounded-[6px] border border-accent/30 bg-accent-soft px-2.5 py-2">
        <p className="text-[10.5px] leading-relaxed text-ink-soft">
          {result.email} 的临时密码
          <span className="ml-1 text-ink-mute">（只显示这一次）</span>
        </p>
        <p className="mt-1 select-all font-mono text-[13px] tracking-wider text-accent">
          {result.temporaryPassword}
        </p>
        <p className="mt-1 text-[10px] leading-relaxed text-ink-mute">
          当面告知学生，请其登录后在「我的 → 账号安全」自行改掉。
        </p>
        {result.vaultReady === false && (
          <p className="mt-1 text-[10px] leading-relaxed text-accent">
            备用凭据未能同步（云端不可达）。旧密码理论上仍可能把账号恢复回去，
            建议稍后再重置一次，或让该生立刻自行改密。
          </p>
        )}
      </div>
    );
  }

  if (confirming) {
    return (
      <div className="mt-2 flex items-center gap-2">
        <span className="text-[10.5px] text-ink-mute">确定重置 {email} 的密码？</span>
        <Button variant="bare" size="auto"
          type="button"
          onClick={doReset}
          disabled={busy}
          className="rounded-full bg-accent px-2.5 py-0.5 text-[10.5px] text-white transition hover:opacity-85 disabled:opacity-50"
        >
          {busy ? "重置中…" : "确定"}
        </Button>
        <button
          type="button"
          onClick={() => setConfirming(false)}
          disabled={busy}
          className="text-[10.5px] text-ink-mute underline-offset-2 hover:underline"
        >
          取消
        </button>
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setConfirming(true);
        }}
        className={className ?? "text-[10.5px] text-ink-mute underline-offset-2 hover:text-ink hover:underline"}
      >
        重置密码
      </button>
      {error && <p className="mt-1 text-[10.5px] text-accent">{error}</p>}
    </>
  );
}