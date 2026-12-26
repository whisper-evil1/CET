"use client";

import { useRef, useState } from "react";
import { ApiError } from "@/lib/api-client";
import { solveByPhoto, type PhotoSolveResult } from "@/lib/agent-client";
import { Textarea } from "@/components/ui/textarea";
// 环形进度：这里等的是 AI 识别 + 分步讲解生成，可能十几秒，
// 需要一个「还在走」的持续指示，所以用 Ring 而不是跳动点阵。
// 只引 Ring 一个 CSS，不是整个库。
// 尺寸取 76（接近 ldrs 默认的 80）：这块卡是 644×620，30px 摆中间像颗小痣。
import { Ring } from "ldrs/react";
import "ldrs/react/Ring.css";

/**
 * 拍照搜题工作台。
 *
 * 与刷题的区别：这里不是从题库选题，而是用户遇到任何不会的题，拍照交给
 * Agent 识别 + 解答。低置信度（need_recapture / blocked）时只给补拍引导，
 * 绝不展示猜测答案——这是和预览页、UAT 验收单一致的硬约束。
 */
export function PhotoSolver() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string>("");
  const [hint, setHint] = useState("");
  const [result, setResult] = useState<PhotoSolveResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement | null>(null);

  const pick = (next: File | null) => {
    setFile(next);
    setResult(null);
    setError("");
    if (preview) URL.revokeObjectURL(preview);
    setPreview(next ? URL.createObjectURL(next) : "");
  };

  const run = async () => {
    if (!file) {
      setError("先拍一张题目标题照再提交");
      return;
    }
    setBusy(true);
    setError("");
    setResult(null);
    try {
      setResult(await solveByPhoto(file, hint.trim() || undefined));
    } catch (err) {
      setError(
        err instanceof ApiError && err.code === 4220
          ? err.message
          : err instanceof Error
            ? err.message
            : "识别失败，请重试",
      );
    } finally {
      setBusy(false);
    }
  };

  const lowConfidence = result && (result.needRecapture || result.blocked || result.confidence === "low");

  return (
    <div className="mt-6 grid gap-4 lg:grid-cols-[380px_minmax(0,1fr)]">
      {/* 左：上传与拍摄。整块是玻璃，里面的输入控件压成凹槽 ——
          玻璃上再叠一层半透明白会糊成一片，只能往里挖。 */}
      <section className="glass-card h-fit p-4 sm:p-5">
        <p className="text-[12.5px] font-medium text-ink">题目标题照</p>

        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          capture="environment"
          className="hidden"
          onChange={(e) => pick(e.target.files?.[0] ?? null)}
        />

        {!preview && (
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="glass-inset mt-3 flex min-h-[180px] w-full flex-col items-center justify-center gap-2 border border-dashed border-[rgba(166,57,43,0.26)] px-4 text-center transition-colors hover:border-accent/70 hover:bg-white/60"
          >
            <span className="text-[28px] leading-none text-accent">＋</span>
            <span className="text-[13px] text-ink">拍照 / 选择图片</span>
            <span className="text-[11px] text-ink-mute">JPG、PNG、WebP，最大 8MB</span>
          </button>
        )}

        {preview && (
          <div className="mt-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={preview}
              alt="待识别的题目照片"
              className="max-h-[260px] w-full rounded-[12px] border border-white/80 object-contain"
            />
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="flex-1 rounded-full border border-white/85 bg-white/45 px-3 py-1.5 text-[11.5px] text-ink-soft transition-colors hover:border-accent/60 hover:bg-white/70 hover:text-accent"
              >
                换一张
              </button>
              <button
                type="button"
                onClick={() => pick(null)}
                className="rounded-full border border-white/85 bg-white/45 px-3 py-1.5 text-[11.5px] text-ink-mute transition-colors hover:bg-white/70 hover:text-ink"
              >
                清除
              </button>
            </div>
          </div>
        )}

        <div className="mt-4">
          <label htmlFor="photo-hint" className="text-[11px] tracking-[0.14em] text-ink-mute uppercase">
            补充说明（可选）
          </label>
          <Textarea
            id="photo-hint"
            value={hint}
            onChange={(e) => setHint(e.target.value.slice(0, 2000))}
            rows={3}
            placeholder="例如：这是第 3 题，我选了 B，想知道为什么错"
            className="field-sizing-fixed min-h-0 glass-inset mt-1.5 w-full resize-y border border-white/70 px-3.5 py-2.5 text-[13px] leading-[1.75] text-ink outline-none transition-colors placeholder:text-ink-mute/60 focus:border-accent"
          />
        </div>

        <button
          type="button"
          onClick={() => void run()}
          disabled={busy || !file}
          className="mt-4 min-h-[46px] w-full rounded-[12px] border border-transparent bg-ink py-3 text-[13.5px] font-medium text-paper shadow-[0_10px_24px_-16px_rgba(40,32,20,0.75)] transition-colors hover:opacity-90 disabled:border-[rgba(166,57,43,0.2)] disabled:bg-white/45 disabled:text-ink-soft disabled:shadow-none"
        >
          {busy ? "识别讲解中…" : file ? "拍照解答" : "先选一张题图"}
        </button>
        {error && <p className="mt-2 text-[12px] leading-[1.7] text-wrong">{error}</p>}
        <p className="mt-3 text-[10.5px] leading-[1.7] text-ink-mute">
          图片仅用于本次识别，不写入作品库、不长期留存；含个人隐私的文字会先脱敏。
        </p>
      </section>

      {/* 右：解答 */}
      <section className="min-w-0">
        {!result && !busy && (
          <div className="glass-card flex h-full min-h-[280px] flex-col items-center justify-center p-8 text-center">
            <p className="font-serif text-[17px] text-ink">左边拍照，右边出分步讲解</p>
            <p className="mx-auto mt-2 max-w-[40ch] text-[12.5px] leading-[1.8] text-ink-mute">
              识别题干 → 分步解答 → 标出易错点。遇到模糊或裁切的题目会请你补拍，
              不会拿猜测当答案。
            </p>
          </div>
        )}

        {busy && (
          <div className="glass-card flex h-full min-h-[280px] flex-col items-center justify-center gap-5 p-8 text-center">
            {/* 原来是一个 Tailwind 拼的圆环（border + border-t-accent + animate-spin），
                只有一道缺口在转。换 ldrs 的 Ring：它有一条淡底轨 + 一段拉伸的弧，
                弧长和转速不同步（stroke-dasharray 动画），读起来是「在推进」而不是「在空转」。

                尺寸 30 → 76 是截图逼出来的：这块玻璃卡是 644×620，
                30px 的环摆正中间像一颗小痣，人的第一反应是「页面是不是坏了」。
                ldrs 自己的默认 size 就是 80，相当于它的常规用量，
                是我一开始按「和 13px 文字同量级」把它压到了三分之一。
                线宽同步 3 → 5：环大了而线宽不动，笔画会细得像铅笔描的，
                撑不住 76px 的直径。

                bgOpacity 这一路走到 0.6 还是看不见，说明方向错了：
                ldrs 的底轨是「同一支 color 加透明度」，而这里的底是米色玻璃，
                朱砂压在米色上明度几乎相同，加多少透明度都只是「更红的米色」。
                实测差图（opacity 0 与 0.40 各拍一张做像素差）的最大色差只有 31/255，
                且不随透明度线性增长——这就是它怎么调都看不见的原因。

                所以不调数字，改结构：底轨换成中性偏冷的泥色
                rgba(120,110,96,.30)，靠明度差而不是色相差读出来。
                主弧仍是朱砂，两者分工明确——弧是「进度」，轨是「还剩多少」。
                Ring 只暴露一个 color，没法给两个圆不同颜色，
                所以用一条 CSS 覆盖 .track_4529b9。 */}
            <div className="solve-ring-wrap">
              <Ring size={76} stroke={5} speed={2} color="#a6392b" bgOpacity={0.3} />
            </div>
            <p className="text-[13px] text-ink-soft">正在识别题干并生成讲解…</p>
          </div>
        )}

        {result && (
          <div className="glass-card p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[12px] tracking-[0.06em] text-ink-mute">识别结果</p>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-white/70 bg-white/55 px-2 py-0.5 text-[11px] text-ink-mute">
                  {result.mode === "dify" ? "Dify 工作流" : "内置视觉"}
                </span>
                <span className={`rounded-full px-2 py-0.5 text-[11px] ${lowConfidence ? "tile-amber" : "tile-jade"}`}>
                  {lowConfidence ? "需要补拍" : "已识别"}
                </span>
                <span className="rounded-full border border-white/70 bg-white/55 px-2 py-0.5 text-[11px] text-ink-soft">
                  {result.redactCount > 0 ? `脱敏 ${result.redactCount} 项` : "无需脱敏"}
                </span>
              </div>
            </div>

            {result.question && (
              <div className="glass-inset mt-4 p-3">
                <p className="text-[10px] tracking-[0.16em] text-ink-mute uppercase">题干</p>
                <p className="mt-1.5 whitespace-pre-wrap text-[13px] leading-[1.8] text-ink">
                  {result.question}
                </p>
                {result.questionType && (
                  <p className="mt-1.5 text-[11px] text-ink-mute">题型：{result.questionType}</p>
                )}
              </div>
            )}

            {lowConfidence ? (
              <div className="glass-inset mt-4 p-4">
                <p className="text-[13px] font-medium text-ink">这张图看不太清</p>
                <p className="mt-1.5 text-[12.5px] leading-[1.8] text-ink-soft">
                  {result.note || "题干不完整或置信度偏低，为了避免讲错题，这里不给出答案。"}
                </p>
                <p className="mt-2 text-[12.5px] leading-[1.8] text-ink-soft">
                  请正对题目重新拍一张，保证题干和选项完整、光线充足，再试一次。
                </p>
              </div>
            ) : (
              <>
                {result.answer && (
                  <div className="glass-inset mt-4 p-4">
                    <p className="text-[10px] tracking-[0.16em] text-accent uppercase">答案</p>
                    <p className="mt-1.5 whitespace-pre-wrap text-[15px] font-medium leading-[1.7] text-ink">
                      {result.answer}
                    </p>
                  </div>
                )}

                {result.steps.length > 0 && (
                  <div className="mt-4">
                    <p className="text-[11px] tracking-[0.16em] text-ink-mute uppercase">解题步骤</p>
                    <ol className="mt-2 space-y-2">
                      {result.steps.map((step, i) => (
                        <li key={i} className="glass-inset flex gap-2 px-3 py-2">
                          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent-soft font-mono text-[10.5px] text-accent">
                            {i + 1}
                          </span>
                          <span className="whitespace-pre-wrap text-[12.5px] leading-[1.75] text-ink-soft">
                            {step}
                          </span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}

                {result.pitfalls.length > 0 && (
                  <div className="mt-4">
                    <p className="text-[11px] tracking-[0.16em] text-ink-mute uppercase">易错点</p>
                    <ul className="mt-2 space-y-1">
                      {result.pitfalls.map((pit, i) => (
                        <li key={i} className="text-[12px] leading-[1.8] text-wrong">
                          · {pit}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
