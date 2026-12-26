"use client";

import { useCallback, useRef, useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "./alert-dialog";

/**
 * 确认弹窗 —— 替代 window.confirm。
 *
 * 为什么换：原生 confirm 不可样式化、阻塞线程、在移动端和 PWA 里外观不一致，
 * 而且会带出域名（「127.0.0.1 显示」）—— 在这个站里它和纸感设计完全脱节。
 * 换上 radix 的 AlertDialog 后：焦点锁在弹层内、Esc 关闭、关闭后焦点回到触发按钮，
 * 这三件事原来手写弹层都要自己处理（签到弹层至今没有做焦点锁）。
 *
 * 用 Promise 包装而不是 state：调用点原来是
 *   if (!window.confirm("…")) return;
 * 换成
 *   if (!(await confirm({ title: "…" }))) return;
 * 逻辑一行不变，不必每个调用点都写一遍 open state。
 *
 * 判定用 onOpenChange 统一收口，不在按钮的 onClick 里 resolve：
 *   —— radix 的 Action 按钮点击后自己会调 onOpenChange(false)；
 *   若两处都 resolve，先后顺序没保证（可能先 resolve(false) 再 resolve(true)，
 *   Promise 只认第一次），确认就被吃掉。
 *   所以按钮只记「是不是点了确认」，真正结算只发生在关闭回调里。
 */
export type ConfirmOptions = {
  title: string;
  description?: string;
  /** 确认按钮文字，默认「确认」 */
  confirmText?: string;
  /** 取消按钮文字，默认「取消」 */
  cancelText?: string;
};

type Pending = ConfirmOptions & { resolve: (ok: boolean) => void };

export function useConfirm() {
  const [pending, setPending] = useState<Pending | null>(null);
  const pendingRef = useRef<Pending | null>(null);
  const approvedRef = useRef(false);

  const confirm = useCallback((opts: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      pendingRef.current = { ...opts, resolve };
      setPending({ ...opts, resolve });
    });
  }, []);

  const handleOpenChange = (open: boolean) => {
    if (open) return;
    const ok = approvedRef.current;
    approvedRef.current = false;
    const cur = pendingRef.current;
    pendingRef.current = null;
    setPending(null);
    cur?.resolve(ok);
  };

  const dialog = (
    <AlertDialog open={pending !== null} onOpenChange={handleOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{pending?.title ?? ""}</AlertDialogTitle>
          {pending?.description ? (
            <AlertDialogDescription>{pending.description}</AlertDialogDescription>
          ) : null}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{pending?.cancelText ?? "取消"}</AlertDialogCancel>
          <AlertDialogAction onClick={() => { approvedRef.current = true; }}>
            {pending?.confirmText ?? "确认"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  return { confirm, dialog };
}
