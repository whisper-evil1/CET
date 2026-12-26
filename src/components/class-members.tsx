"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api-client";
import { startProgress } from "@/lib/progress-client";

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

/**
 * 班级成员管理：加人 / 移人 / 删班。
 *
 * 交互上有两处是刻意的：
 *   1. 加人按「注册邮箱」精确匹配 —— 学生没有学号，邮箱是唯一可靠的身份锚点；
 *      粘贴一串邮箱（逗号/换行/空格分隔）批量加入，是教师真正的用法。
 *   2. 移人、删班都要二次确认：删班是不可逆的（成员关系与历史报告一起没），
 *      一次误点就没了；确认文案里写清会删掉什么。
 */

export type MemberItem = {
  userId: string;
  email: string;
  name: string | null;
  joinedAt: string;
  answered: number;
  correct: number;
  accuracy: number | null;
  activeDays: number;
  newVocab: number;
  lastAt: string | null;
};

function ago(iso: string | null): string {
  if (!iso) return "从未";
  const ms = Date.now() - new Date(iso).getTime();
  const min = Math.floor(ms / 60000);
  if (min < 1) return "刚刚";
  if (min < 60) return `${min} 分钟前`;
  const hour = Math.floor(min / 60);
  if (hour < 24) return `${hour} 小时前`;
  const day = Math.floor(hour / 24);
  if (day < 30) return `${day} 天前`;
  return `${Math.floor(day / 30)} 个月前`;
}

export function ClassMembers({
  classId,
  members,
  rangeDays,
}: {
  classId: string;
  members: MemberItem[];
  rangeDays: number;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [pendingRemove, setPendingRemove] = useState<MemberItem | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    // 支持一次粘多个邮箱：逗号 / 换行 / 空格 / 分号都行
    const list = email
      .split(/[\s,;，；]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (list.length === 0) {
      setMessage({ kind: "err", text: "请填写学生注册邮箱" });
      return;
    }
    setBusy(true);
    setMessage(null);
    const added: string[] = [];
    const failed: string[] = [];
    for (const e1 of list) {
      try {
        await apiFetch(`/api/admin/classes/${classId}/members`, {
          method: "POST",
          body: JSON.stringify({ email: e1 }),
        });
        added.push(e1);
      } catch (err) {
        failed.push(`${e1}：${err instanceof Error ? err.message : "添加失败"}`);
      }
    }
    setBusy(false);
    if (failed.length === 0) {
      setMessage({ kind: "ok", text: `已加入 ${added.length} 人` });
      setEmail("");
    } else {
      setMessage({
        kind: "err",
        text: `${added.length > 0 ? `成功 ${added.length} 人；` : ""}${failed.join("；")}`,
      });
      if (added.length > 0) setEmail(failed.map((f) => f.split("：")[0]).join("\n"));
    }
    router.refresh();
  };

  const remove = async (m: MemberItem) => {
    setBusy(true);
    setMessage(null);
    try {
      await apiFetch(`/api/admin/classes/${classId}/members`, {
        method: "DELETE",
        body: JSON.stringify({ userId: m.userId }),
      });
      setPendingRemove(null);
      router.refresh();
    } catch (err) {
      setMessage({ kind: "err", text: err instanceof Error ? err.message : "移除失败" });
    } finally {
      setBusy(false);
    }
  };

  const deleteClass = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/admin/classes/${classId}`, { method: "DELETE" });
      startProgress("route", { label: "班级列表" });
      router.push("/admin/classes");
      router.refresh();
    } catch (err) {
      setMessage({ kind: "err", text: err instanceof Error ? err.message : "删除失败" });
      setDeleting(false);
      setConfirmDelete(false);
    }
  };

  return (
    <div>
      {/* 加人 */}
      <form onSubmit={add} className="flex flex-wrap items-start gap-2">
        <Input
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="输入学生注册邮箱，多个用逗号或换行分隔"
          className="h-auto min-w-[260px] flex-1 rounded-full border border-line bg-paper px-3.5 py-1.5 text-[12.5px] text-ink outline-none placeholder:text-ink-mute focus:border-ink-mute"
        />
        <Button
          variant="bare"
          size="auto"
          type="submit"
          disabled={busy}
          className="shrink-0 rounded-full bg-ink px-4 py-1.5 text-[12px] text-white transition-opacity hover:opacity-85 disabled:opacity-50"
        >
          {busy ? "处理中…" : "加入班级"}
        </Button>
      </form>
      {message && (
        <p
          className={`mt-2 rounded-[8px] px-3 py-1.5 text-[11.5px] leading-relaxed ${
            message.kind === "ok" ? "bg-correct-soft text-correct" : "bg-wrong-soft/70 text-wrong"
          }`}
        >
          {message.text}
        </p>
      )}

      {/* 成员表 */}
      <div className="mt-4 overflow-x-auto border-t border-line">
        <table className="w-full text-left text-[12.5px]">
          <thead className="text-[11px] tracking-wider text-ink-mute">
            <tr className="border-b border-line">
              <th className="py-2 pr-4 font-normal">学生</th>
              <th className="py-2 pr-4 font-normal text-right">近 {rangeDays} 天作答</th>
              <th className="py-2 pr-4 font-normal text-right">正确率</th>
              <th className="py-2 pr-4 font-normal text-right">活跃天数</th>
              <th className="py-2 pr-4 font-normal text-right">新增生词</th>
              <th className="py-2 pr-4 font-normal">最近作答</th>
              <th className="py-2 pr-4 font-normal text-right">操作</th>
            </tr>
          </thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.userId} className="hud-row border-b border-line/60">
                <td className="py-2.5 pr-4">
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-block h-2 w-2 shrink-0 rounded-full ${
                        m.answered === 0
                          ? "bg-accent"
                          : m.answered > 0 && m.activeDays < 3
                            ? "bg-ink-mute"
                            : "bg-correct"
                      }`}
                    />
                    <span className="font-mono text-[12px] text-ink">{m.email}</span>
                    {m.name && <span className="text-[10.5px] text-ink-mute">{m.name}</span>}
                    {m.answered === 0 && (
                      <span className="rounded-full border border-accent/30 bg-accent-soft px-1.5 py-px text-[10px] text-accent">
                        未作答
                      </span>
                    )}
                  </div>
                </td>
                <td className="py-2.5 pr-4 text-right font-mono text-ink-soft">{m.answered}</td>
                <td className="py-2.5 pr-4 text-right font-mono text-ink-soft">
                  {m.accuracy === null ? "—" : `${m.accuracy}%`}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono text-ink-soft">{m.activeDays}</td>
                <td className="py-2.5 pr-4 text-right font-mono text-ink-soft">{m.newVocab}</td>
                <td className="py-2.5 pr-4 text-[11.5px] text-ink-mute">{ago(m.lastAt)}</td>
                <td className="py-2.5 pr-4 text-right">
                  {pendingRemove?.userId === m.userId ? (
                    <span className="inline-flex items-center gap-1.5 text-[11px]">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => remove(m)}
                        className="rounded-full bg-wrong px-2.5 py-0.5 text-white disabled:opacity-50"
                      >
                        确认移除
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingRemove(null)}
                        className="text-ink-mute hover:text-ink"
                      >
                        取消
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setPendingRemove(m)}
                      className="text-[11px] text-ink-mute underline-offset-2 hover:text-wrong hover:underline"
                    >
                      移出班级
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {members.length === 0 && (
              <tr>
                <td colSpan={7} className="py-8 text-center text-[12px] text-ink-mute">
                  还没有成员。把学生的注册邮箱加到上面，他们已有的作答记录会自动统计进来。
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* 危险区 */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
        <p className="text-[10.5px] leading-relaxed text-ink-mute">
          移出学生只解除班级关系，不影响他的作答与生词数据。
        </p>
        {confirmDelete ? (
          <span className="inline-flex items-center gap-2 text-[11.5px]">
            <span className="text-wrong">删除班级会同时清掉成员名单与历史分析报告，不可恢复。</span>
            <button
              type="button"
              disabled={deleting}
              onClick={deleteClass}
              className="rounded-full bg-wrong px-3 py-1 text-white disabled:opacity-50"
            >
              {deleting ? "删除中…" : "确认删除"}
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="text-ink-mute hover:text-ink"
            >
              取消
            </button>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="rounded-full border border-wrong/40 px-3 py-1 text-[11.5px] text-wrong transition-colors hover:bg-wrong-soft"
          >
            删除这个班级
          </button>
        )}
      </div>
    </div>
  );
}
