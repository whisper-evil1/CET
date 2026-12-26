"use client";

import { useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { useConfirm } from "@/components/ui/confirm-dialog";

import { Button } from "@/components/ui/button";
/** 作品库的删除按钮：删完刷新服务端列表（router.refresh），不做乐观更新只删不刷 */
export function DeleteWorkButton({ id }: { id: string }) {
  const [busy, setBusy] = useState(false);
  const { confirm, dialog } = useConfirm();

  const remove = async () => {
    if (busy) return;
    if (
      !(await confirm({
        title: "删除这件作品？",
        description: "删除后不可恢复，作品库里的记录会一并消失。",
        confirmText: "删除",
      }))
    )
      return;
    setBusy(true);
    try {
      await apiFetch(`/api/create/${id}`, { method: "DELETE" });
      window.location.reload();
    } catch {
      setBusy(false);
    }
  };

  return (
    <>
      <Button variant="bare" size="auto"
        type="button"
        onClick={() => void remove()}
        disabled={busy}
        className="rounded-full border border-line px-2.5 py-1 text-[11px] text-ink-mute transition-colors hover:border-wrong hover:text-wrong disabled:opacity-50"
      >
        {busy ? "删除中" : "删除"}
      </Button>
      {dialog}
    </>
  );
}
