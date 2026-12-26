"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api-client";
import { startProgress } from "@/lib/progress-client";

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

/**
 * 新建班级。
 *
 * 为什么是客户端组件：
 *   建完要立刻跳到新班级页（要拿到新 id 才能跳），表单页没有 id。
 *   同时要处理「同名班级」「名称为空」这些服务端校验错误，保留用户已填内容，
 *   不让一次失败把表单清空。
 */
export function NewClassForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [grade, setGrade] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!name.trim()) {
      setError("请填写班级名称");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const data = await apiFetch<{ id: string }>("/api/admin/classes", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          grade: grade.trim() || null,
          note: note.trim() || null,
        }),
      });
      // 跳转到新班级详情前先亮进度组件，等路由提交后由 NavWatchdog 收场
      startProgress("route", { label: "新建班级" });
      router.push(`/admin/classes/${data.id}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "创建失败，请稍后再试");
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <Button
        variant="bare"
        size="auto"
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-full bg-accent px-4 py-1.5 text-[12px] text-white transition-opacity hover:opacity-90"
      >
        + 新建班级
      </Button>
    );
  }

  return (
    <form
      onSubmit={submit}
      className="w-full rounded-[10px] border border-line bg-surface px-4 py-4 sm:w-[420px]"
    >
      <div className="flex items-baseline justify-between">
        <p className="font-serif text-[14px] text-ink">新建班级</p>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            setError(null);
          }}
          className="text-[11px] text-ink-mute hover:text-ink"
        >
          取消
        </button>
      </div>

      <div className="mt-3 space-y-2.5">
        <label className="block">
          <span className="text-[11px] text-ink-mute">班级名称（必填）</span>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="如：2024 级计科 3 班"
            maxLength={40}
            className="mt-1 h-auto w-full rounded-[8px] border border-line bg-paper px-3 py-1.5 text-[12.5px] text-ink outline-none placeholder:text-ink-mute focus:border-ink-mute"
          />
        </label>
        <div className="grid grid-cols-2 gap-2.5">
          <label className="block">
            <span className="text-[11px] text-ink-mute">年级 / 学期（选填）</span>
            <Input
              value={grade}
              onChange={(e) => setGrade(e.target.value)}
              placeholder="如：大二上"
              maxLength={30}
              className="mt-1 h-auto w-full rounded-[8px] border border-line bg-paper px-3 py-1.5 text-[12.5px] text-ink outline-none placeholder:text-ink-mute focus:border-ink-mute"
            />
          </label>
          <label className="block">
            <span className="text-[11px] text-ink-mute">备注（选填）</span>
            <Input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="任课教师 / 课程名"
              maxLength={200}
              className="mt-1 h-auto w-full rounded-[8px] border border-line bg-paper px-3 py-1.5 text-[12.5px] text-ink outline-none placeholder:text-ink-mute focus:border-ink-mute"
            />
          </label>
        </div>
      </div>

      {error && (
        <p className="mt-3 rounded-[8px] bg-wrong-soft/70 px-3 py-1.5 text-[11.5px] text-wrong">{error}</p>
      )}

      <div className="mt-3 flex items-center justify-end gap-2">
        <Button
          variant="bare"
          size="auto"
          type="submit"
          disabled={busy}
          className="rounded-full bg-ink px-4 py-1.5 text-[12px] text-white transition-opacity hover:opacity-85 disabled:opacity-50"
        >
          {busy ? "创建中…" : "创建并进入"}
        </Button>
      </div>
    </form>
  );
}
