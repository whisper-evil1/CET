"use client";

/**
 * 浏览器语音识别（Web Speech API）薄封装 —— 只做「听一次，给文本」。
 *
 * 评分在 src/lib/pronounce-score.ts（纯函数）；这里只负责麦克风与识别引擎。
 *
 * 现实约束（与 pronounce.ts 同源的降级文化）：
 *   - Chrome / Edge 桌面版支持 webkitSpeechRecognition；iOS Safari 部分版本有；
 *   - 百度 / 迅雷等安卓内置浏览器大多没有 —— 必须给可见提示，不能「点了没反应」；
 *   - 权限被拒、没有网络（Chrome 的识别走云端）、没听清，都要能分辨并报给调用方；
 *   - 部分内核 recognition 迟迟不结束 —— 强制超时兜底，不把麦克风占死。
 */

export type AsrError =
  | "unsupported"
  | "denied"
  | "no-speech"
  | "network"
  | "timeout"
  | "aborted"
  | "unknown";

export type AsrResult =
  | { ok: true; transcript: string }
  | { ok: false; error: AsrError; message: string };

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: unknown) => void) | null;
  onerror: ((ev: unknown) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

function getCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** 当前浏览器是否具备语音识别能力（挂载后再调，SSR 恒 false） */
export function isAsrSupported(): boolean {
  return getCtor() !== null;
}

/**
 * 识别一次说话，最长 timeoutMs（默认 8s）。
 * resolve 一定发生，不 reject —— 调用方拿到结构化结果就够。
 */
export function recognizeOnce(
  opts: {
    lang?: string;
    timeoutMs?: number;
    onPartial?: (text: string) => void;
    signal?: AbortSignal;
  } = {},
): Promise<AsrResult> {
  const Ctor = getCtor();
  if (!Ctor) {
    return Promise.resolve({
      ok: false,
      error: "unsupported",
      message: "当前浏览器不支持语音识别，请用 Chrome 或 Edge 桌面版",
    });
  }

  const lang = opts.lang ?? "en-US";
  const timeoutMs = opts.timeoutMs ?? 8000;

  return new Promise<AsrResult>((resolve) => {
    const rec = new Ctor();
    rec.lang = lang;
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    let settled = false;
    let finalText = "";
    let sawResult = false;

    const finish = (r: AsrResult) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      try {
        rec.abort();
      } catch {
        /* 已结束时 abort 可能抛，忽略 */
      }
      opts.signal?.removeEventListener("abort", onAbort);
      resolve(r);
    };

    const timer = window.setTimeout(() => {
      // 超时：已经听到过片段就按片段算，否则报超时
      if (sawResult && finalText.trim()) {
        finish({ ok: true, transcript: finalText.trim() });
      } else {
        finish({
          ok: false,
          error: "timeout",
          message: "没听到声音，请靠近麦克风再试",
        });
      }
    }, timeoutMs);

    const onAbort = () => finish({ ok: false, error: "aborted", message: "已取消录音" });
    opts.signal?.addEventListener("abort", onAbort);

    rec.onresult = (ev: unknown) => {
      const e = ev as {
        resultIndex: number;
        results: ArrayLike<{
          isFinal: boolean;
          0: { transcript: string };
        }> & { length: number };
      };
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i += 1) {
        const r = e.results[i];
        const text = r[0]?.transcript ?? "";
        if (r.isFinal) {
          finalText = (finalText ? `${finalText} ` : "") + text;
          sawResult = true;
        } else {
          interim += text;
          sawResult = true;
        }
      }
      const shown = (finalText ? `${finalText} ` : "") + interim;
      if (shown.trim()) opts.onPartial?.(shown.trim());
    };

    rec.onerror = (ev: unknown) => {
      const e = ev as { error?: string };
      const code = e.error ?? "unknown";
      const map: Record<string, AsrResult> = {
        "not-allowed": {
          ok: false,
          error: "denied",
          message: "麦克风权限被拒绝，请在浏览器地址栏允许麦克风后重试",
        },
        "service-not-allowed": {
          ok: false,
          error: "denied",
          message: "麦克风权限被拒绝，请在系统设置里允许浏览器使用麦克风",
        },
        "no-speech": {
          ok: false,
          error: "no-speech",
          message: "没听到声音，请靠近麦克风再试",
        },
        network: {
          ok: false,
          error: "network",
          message: "语音识别需要联网，请检查网络后重试",
        },
        aborted: { ok: false, error: "aborted", message: "已取消录音" },
      };
      finish(map[code] ?? {
        ok: false,
        error: "unknown",
        message: `识别失败（${code}），请重试`,
      });
    };

    rec.onend = () => {
      if (finalText.trim()) {
        finish({ ok: true, transcript: finalText.trim() });
      } else {
        finish({
          ok: false,
          error: "no-speech",
          message: "没听到声音，请靠近麦克风再试",
        });
      }
    };

    try {
      rec.start();
    } catch {
      finish({
        ok: false,
        error: "unknown",
        message: "无法启动录音，请刷新页面后重试",
      });
    }
  });
}
