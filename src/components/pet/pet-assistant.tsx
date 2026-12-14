"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { PetAvatar, type PetMood } from "./pet-avatar";
import { guessFeature, isKnownPath, PET_FEATURES } from "@/lib/pet/pet-knowledge";
import { cloud, cloudReady } from "@/lib/cloud";
import { streamCloudText, rankModels, describeCloudError, type StreamFactory } from "@/lib/cloud-stream";

/**
 * 糯米 —— 悬浮学习伙伴。
 *
 * 几个关键决定，都不是随手定的：
 *
 * 1. **不自动弹窗**。这个站上一次因为「每次进站都弹签到」被投诉过，
 *    同一个坑不踩第二遍。宠物只露一个 60px 的小脑袋，点开才说话。
 *
 * 2. **层级 88**。签到弹窗是 90，页面过渡是 9500，光标是 9999。
 *    压在 90 之下：签到弹窗、任何模态打开时宠物自然被盖住，不用自己写「关闭」逻辑。
 *
 * 3. **拖拽只在桌面端**。手机上拖拽和页面滚动会打架，且屏幕本就小，
 *    固定右下角反而最省事。用 pointer 事件 + 位移阈值区分「点」和「拖」。
 *
 * 4. **跳转动作靠正文里的 [[go:/path]]**。流式已经开始写响应体了，塞不了响应头。
 *    所以模型把动作写在正文末尾，前端解析后从气泡里摘掉，白名单校验通过才给按钮。
 *    模型编路径时按钮不出现，也不会让用户点了 404。
 *
 * 5. **会话不上行到服务端**。消息只存在内存里，刷新即清空。
 *    这些聊天里有学生问的词、错的地方，没有保存的必要，也没有声明的存储。
 *
 * 6. **模型走浏览器直连云端，服务端只拼提示词**。
 *    云服务 LLM 的调用身份来自云服务 Auth 会话，那个会话只存在于浏览器
 *    （登录时建立，token 落在浏览器 storage）。服务端进程里没有这份身份，
 *    直接调会稳定返回 login_required —— 已实测。硬走服务端的结果是「线上宠物
 *    一个字都答不出来」，而本地因为配了 AI_API_KEY 看不出问题。
 *    所以照 ai-drawer 的既有模式：服务端 /api/pet/context 只回拼好的提示词，
 *    浏览器拿它直连云模型；云端不可用再退回服务端（那里要 AI_API_KEY）
 */

type Role = "user" | "assistant";

type Msg = {
  id: string;
  role: Role;
  text: string;
  /** 从正文里摘出来的跳转路径 */
  go?: string;
  /** 词卡（查词走独立接口，结构化渲染比让模型写更准） */
  card?: WordCard;
  pending?: boolean;
  failed?: boolean;
};

type WordCard = {
  word: string;
  phonetic: string | null;
  defs: { pos: string; zh: string }[];
  example?: { en: string; zh?: string };
};

const WELCOME: Msg = {
  id: "welcome",
  role: "assistant",
  text: "我是糯米。单词、句子、找不到的功能，或者不知道今天该练什么 —— 都可以问我。",
};

/** 纯英文单词：走查词接口，不走模型，释义才准 */
const SINGLE_WORD = /^[a-zA-Z][a-zA-Z'-]{1,24}$/;
/** 含至少三个英文单词：当作句子，走讲句接口 */
const SENTENCE = /[a-zA-Z]/;

function isSentence(text: string): boolean {
  const t = text.trim();
  if (!SENTENCE.test(t)) return false;
  const words = t.split(/\s+/).filter((w) => /[a-zA-Z]/.test(w));
  return words.length >= 3;
}

let seq = 0;
const nextId = () => `m${++seq}`;

export function PetAssistant() {
  const router = useRouter();
  const pathname = usePathname();

  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([WELCOME]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [mood, setMood] = useState<PetMood>("idle");
  /** 首次点开前不渲染面板内容，省一次无关的挂载 */
  const [mounted, setMounted] = useState(false);

  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  /** 云服务候选模型（按实测可用性排序），首个失败自动换下一个 */
  const modelsRef = useRef<string[]>([]);
  /** 云模型是否已确认失败过：失败后本轮不再重试，直接走服务端兜底 */
  const cloudFailedRef = useRef(false);
  /** 服务端拼好的提示词缓存，按 kind 分开存，避免每说一句都重拉一次 */
  const promptRef = useRef<Record<"dialog" | "explain", string>>({ dialog: "", explain: "" });

  /* ---------- 拖拽：桌面端才启用 ---------- */
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const dragRef = useRef<{ sx: number; sy: number; ox: number; oy: number; moved: boolean } | null>(null);
  /** pointerup 之后紧跟的那次 click 要忽略掉；用独立标志，别让它被清空 */
  const justDraggedRef = useRef(false);
  const [dragging, setDragging] = useState(false);

  /** 拖拽后位置存本地：下次进来还在原处，符合「我把它放这儿了」的预期 */
  useEffect(() => {
    try {
      const raw = localStorage.getItem("pet:pos");
      if (raw) {
        const p = JSON.parse(raw) as { x: number; y: number };
        if (typeof p.x === "number" && typeof p.y === "number") setPos(p);
      }
    } catch {
      /* 存坏了就当没存过，不打断任何东西 */
    }
  }, []);

  const clamp = useCallback((x: number, y: number) => {
    const pad = 8;
    const maxX = window.innerWidth - 68;
    const maxY = window.innerHeight - 68;
    return {
      x: Math.min(Math.max(pad, x), Math.max(pad, maxX)),
      y: Math.min(Math.max(pad, y), Math.max(pad, maxY)),
    };
  }, []);

  const onPointerDown = (e: React.PointerEvent) => {
    // 触屏不拖：手机上拖拽会跟页面滚动抢手势
    if (e.pointerType === "touch") return;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    dragRef.current = { sx: e.clientX, sy: e.clientY, ox: rect.left, oy: rect.top, moved: false };
    // 必须置位：pointermove / pointerup 的监听取决于 dragging 为 true。
    // 少了这一句，拖拽起点记下了但永远没有 move 监听 —— 表现就是「拖不动」。
    setDragging(true);
  };

  useEffect(() => {
    if (!dragging) return;
    const move = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const dx = e.clientX - d.sx;
      const dy = e.clientY - d.sy;
      // 3px 阈值：鼠标手抖不算拖拽，否则点一下也会被当成拖动
      if (!d.moved && Math.abs(dx) + Math.abs(dy) < 3) return;
      d.moved = true;
      setPos(clamp(d.ox + dx, d.oy + dy));
    };
    const up = () => {
      const d = dragRef.current;
      if (d?.moved) {
        // 记下「刚刚是拖动」，供随后那次 click 判断用。
        // 不能只靠 dragRef —— 下面立刻把它清空了，click 事件比 pointerup 更晚到达，
        // 到那时读 dragRef 一定是 null，于是拖完手一松就会把面板打开/关掉。
        justDraggedRef.current = true;
        window.setTimeout(() => {
          justDraggedRef.current = false;
        }, 300);
        setPos((p) => {
          if (p) {
            try {
              localStorage.setItem("pet:pos", JSON.stringify(p));
            } catch {
              /* 隐私模式下写不了，无所谓 */
            }
          }
          return p;
        });
      }
      dragRef.current = null;
      setDragging(false);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [dragging, clamp]);

  /* ---------- 滚到底：新消息进来时把列表推到底部 ---------- */
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [msgs, open]);

  /*
   * 换页要让对话提示词失效：里面有一行「当前所在页面」，缓存住就会一直说上一页。
   * 题目上下文变了模型也可能答错「这页是干什么的」。
   * 讲句那份不含页面信息，不必跟着清。
   */
  useEffect(() => {
    promptRef.current.dialog = "";
  }, [pathname]);

  /* ---------- 打开时聚焦输入框；ESC 关闭 ---------- */
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => inputRef.current?.focus(), 120);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(t);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  /* ---------- 心情：等回答时思考，说话时张嘴，其余待机 ---------- */
  useEffect(() => {
    if (!open) return setMood("idle");
    if (busy) return setMood("think");
    return setMood("idle");
  }, [open, busy]);

  const scrollBottom = () => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  };

  /**
   * 取服务端拼好的提示词（含真实学习数据）。
   *
   * 为什么要走服务端而不在浏览器里拼：这段提示词里有生词数、正确率、错题数、签到，
   * 都是查库查出来的。放到前端拼等于把查库能力下发给浏览器。服务端只回文本，
   * 前端拿不到任何别人的数据。
   *
   * 缓存策略：dialog 按其内容不含「当前页面」以外的变量，但页面会变 ——
   * 所以 dialog 每页首次问时重拉一次；explain 的结构与生词本有关，会话内复用。
   */
  const loadPrompt = async (kind: "dialog" | "explain"): Promise<string> => {
    if (kind === "explain" && promptRef.current.explain) return promptRef.current.explain;
    try {
      const res = await fetch("/api/pet/context", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, path: pathname }),
      });
      const json = (await res.json().catch(() => null)) as
        | { code?: number; data?: { systemPrompt?: string } }
        | null;
      const prompt = json?.data?.systemPrompt ?? "";
      if (prompt) promptRef.current[kind] = prompt;
      return prompt;
    } catch {
      // 拿不到提示词不等于不能说话：云端仍可答，只是少了个人数据注入
      return promptRef.current[kind] || "";
    }
  };

  /**
   * 直连云服务模型做流式输出。成功返回累计全文；失败抛错，由调用方决定回退。
   *
   * 云端身份来自浏览器里的云 Auth 会话，所以这条路只有在前端才走得通。
   * 拿不到模型列表（未登录云账号等）就直接返回 null，让调用方走服务端，
   * 不要在这里抛错 —— 那不是「出错」，是本环境本来就没有云端。
   */
  const streamCloud = async (
    systemPrompt: string,
    history: { role: "user" | "assistant"; content: string }[],
    onChunk: (acc: string) => void,
  ): Promise<string | null> => {
    if (!cloudReady || !cloud || cloudFailedRef.current) return null;
    // 收窄后存一份：下面的 factory 是闭包，TS 不会把 cloud 的非空判断带进去
    const client = cloud;

    if (modelsRef.current.length === 0) {
      try {
        const models = await client.llm.models.list();
        modelsRef.current = rankModels(models);
      } catch {
        /*
         * 实测：本站用邮箱密码登录，云服务 Auth 不允许免验证密码注册，
         * 所以云侧通常没有会话，这里会稳定拿到 login_required。
         * 记下来别每次说话都再试一遍 —— 那等于每句话白等一个 401。
         */
        cloudFailedRef.current = true;
        return null;
      }
      if (modelsRef.current.length === 0) {
        cloudFailedRef.current = true;
        return null;
      }
    }

    const controller = new AbortController();
    abortRef.current = controller;

    const factory: StreamFactory = (model, msgs) =>
      client.llm.chat.completions.create({
        model,
        messages: msgs as { role: "system" | "user" | "assistant"; content: string }[],
        stream: true,
        temperature: 0.6,
        signal: controller.signal,
      }) as AsyncIterable<{ choices: ReadonlyArray<{ delta?: { content?: string | null } }> }>;

    const messages = [{ role: "system" as const, content: systemPrompt }, ...history];

    let acc = "";
    for await (const delta of streamCloudText(factory, {
      models: modelsRef.current,
      messages,
      firstMs: 12_000,
      nextMs: 12_000,
    })) {
      acc += delta;
      onChunk(acc);
    }
    return acc;
  };

  /** 流式读一段纯文本，逐段回调 */
  const streamText = async (
    url: string,
    payload: unknown,
    onChunk: (acc: string) => void,
  ): Promise<string> => {
    const controller = new AbortController();
    abortRef.current = controller;

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    // 接口出错时返回的是 JSON envelope，不是流 —— 先按内容类型分流
    const ct = res.headers.get("content-type") ?? "";
    if (!res.ok || ct.includes("application/json")) {
      const body = (await res.json().catch(() => null)) as
        | { message?: string; data?: { message?: string } }
        | null;
      throw new Error(body?.message ?? body?.data?.message ?? "我这边出了点问题");
    }
    if (!res.body) throw new Error("当前浏览器不支持流式响应");

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let acc = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      acc += decoder.decode(value, { stream: true });
      onChunk(acc);
    }
    return acc;
  };

  /** 从正文里摘出 [[go:/path]]，返回干净正文与路径 */
  const extractGo = (text: string): { clean: string; go?: string } => {
    const re = /\[\[\s*go:\s*([^\]\s]+)\s*\]\]/gi;
    let go: string | undefined;
    const clean = text
      .replace(re, (_m, p: string) => {
        if (!go && isKnownPath(p)) go = p.split("?")[0].replace(/\/+$/, "") || "/";
        return "";
      })
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    return { clean, go };
  };

  /** 查词：走 /api/lookup 的四级链路（缓存→内置→ecdict→AI），比让模型写准 */
  const lookup = async (word: string) => {
    const res = await fetch(`/api/lookup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ word }),
    });
    const json = (await res.json().catch(() => null)) as
      | {
          code: number;
          message: string;
          data: {
            found: boolean;
            /** 注意字段名是 definitions，不是 defs —— 接口按 wordSchema 原样下发 */
            entry: {
              word: string;
              phonetic: string | null;
              definitions: { pos: string; zh: string }[];
              examples?: { en: string; zh?: string }[];
            };
          } | null;
        }
      | null;
    if (!json || json.code !== 0 || !json.data) {
      throw new Error(json?.message ?? "查不到这个词");
    }
    const e = json.data.entry;
    return {
      word: e.word,
      phonetic: e.phonetic,
      defs: e.definitions ?? [],
      example: e.examples?.[0],
    } satisfies WordCard;
  };

  const patch = (id: string, up: Partial<Msg>) =>
    setMsgs((prev) => prev.map((m) => (m.id === id ? { ...m, ...up } : m)));

  const send = async (raw?: string) => {
    const text = (raw ?? input).trim();
    if (!text || busy) return;

    setInput("");
    setBusy(true);

    const userMsg: Msg = { id: nextId(), role: "user", text };
    const replyId = nextId();
    setMsgs((prev) => [...prev, userMsg, { id: replyId, role: "assistant", text: "", pending: true }]);

    try {
      /* ---- 1) 单字：查词接口 ---- */
      if (SINGLE_WORD.test(text) && !text.includes(" ")) {
        const card = await lookup(text);
        if (!card.defs.length) {
          patch(replyId, {
            text: `词库里没有「${card.word}」。可能是拼写差了一点，或者它太生僻了 —— 换个拼法再试试？`,
            pending: false,
          });
        } else {
          patch(replyId, { text: "", card, pending: false });
        }
        setBusy(false);
        return;
      }

      /* ---- 2) 句子：讲句接口 ---- */
      if (isSentence(text)) {
        let acc: string | null = null;
        let cloudNote: string | null = null;

        try {
          const sys = await loadPrompt("explain");
          acc = await streamCloud(sys, [{ role: "user", content: text }], (a) => {
            patch(replyId, { text: a, pending: false });
            scrollBottom();
          });
        } catch (err) {
          if ((err as Error).name === "AbortError") throw err;
          // 云端失败不打断：记下原因，落到服务端兜底
          cloudNote = describeCloudError(err, "备用通道");
          cloudFailedRef.current = true;
        }

        if (acc === null) {
          acc = await streamText(
            "/api/pet/explain",
            { text },
            (a) => {
              patch(replyId, { text: a, pending: false });
              scrollBottom();
            },
          );
        }

        const { clean, go } = extractGo(acc ?? "");
        // 讲句接口不要求给动作，但万一模型塞了，照样摘掉，别让气泡里露出标记
        patch(replyId, { text: clean, go, pending: false });
        if (cloudNote) console.info("[pet]", cloudNote);
        setBusy(false);
        return;
      }

      /* ---- 3) 其余：通用对话 ---- */
      const history = [...msgs.filter((m) => m.id !== "welcome" && !m.pending), userMsg].map((m) => ({
        role: m.role,
        content: m.card ? `${m.card.word}: ${m.card.defs.map((d) => d.zh).join("；")}` : m.text,
      }));

      let acc: string | null = null;
      try {
        const sys = await loadPrompt("dialog");
        acc = await streamCloud(
          sys,
          history as { role: "user" | "assistant"; content: string }[],
          (a) => {
            // 流式期间先原样显示；收尾再摘 [[go:]]，避免标记半截露出来
            patch(replyId, { text: a, pending: false });
            scrollBottom();
          },
        );
      } catch (err) {
        if ((err as Error).name === "AbortError") throw err;
        console.info("[pet]", describeCloudError(err, "服务端兜底"));
        cloudFailedRef.current = true;
      }

      if (acc === null) {
        acc = await streamText(
          "/api/pet/chat",
          { messages: history, path: pathname },
          (a) => {
            patch(replyId, { text: a, pending: false });
            scrollBottom();
          },
        );
      }

      const parsed = extractGo(acc ?? "");
      const clean = parsed.clean;
      let go = parsed.go;
      // 模型没给动作但用户明显在问「XX 在哪」：本地补一个按钮，别让对话断在半路
      if (!go) {
        const guessed = guessFeature(text);
        if (guessed && /在哪|怎么去|带我|打开|我要|去哪|找不/.test(text)) {
          go = guessed.path;
        }
      }
      patch(replyId, { text: clean || "……", go, pending: false });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "出了点问题";
      patch(replyId, {
        text: msg.includes("abort") ? "好，不说了。" : msg,
        pending: false,
        failed: true,
      });
    } finally {
      abortRef.current = null;
      setBusy(false);
    }
  };

  const goTo = (path: string) => {
    router.push(path);
    setOpen(false);
  };

  const reset = () => {
    abortRef.current?.abort();
    setMsgs([WELCOME]);
    setBusy(false);
  };

  /* ---------- 快捷入口 ---------- */
  const quick: { label: string; run: () => void }[] = useMemo(
    () => [
      {
        label: "今天练什么",
        run: () => void send("我今天该练什么？"),
      },
      {
        label: "拆个句子",
        run: () => {
          setInput("");
          inputRef.current?.focus();
          patch("welcome", {
            text: "把想拆的那句话发给我就行 —— 长难句、阅读里的某一句都可以。",
          });
        },
      },
      {
        label: "生词本在哪",
        run: () => void send("生词本在哪"),
      },
      {
        label: "我学得怎么样",
        run: () => void send("我最近学得怎么样？"),
      },
    ],
    // send 依赖 msgs/pathname，闭包会被重建；这里只关心挂载时的这批按钮
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  /* ---------- 视口尺寸：面板要贴着宠物球展开，得知道窗口多大 ---------- */
  const [vp, setVp] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    const read = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    read();
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, []);

  /**
   * 面板位置：贴着宠物球，朝屏幕内侧展开。
   *
   * 不贴着走会出现「球被我拖到左上角，面板却从右下角冒出来」这种断掉的感觉。
   * 四条边分开判：水平方向上球在左半屏就左对齐、否则右对齐；垂直同理。
   * 移动端不参与 —— 那里面板本来就占满宽度。
   */
  const panelStyle = useMemo((): React.CSSProperties | undefined => {
    if (!pos || !vp || vp.w <= 560) return undefined;
    const PW = 344;
    const PH = 480;
    const gap = 12;

    const leftHalf = pos.x + 30 < vp.w / 2;
    // 左对齐时机身右边缘可能越界，夹一下
    const left = leftHalf ? Math.min(pos.x, vp.w - PW - 8) : undefined;
    const right = leftHalf ? undefined : Math.max(8, vp.w - (pos.x + 60));

    // 球在下半屏 → 面板向上长；否则向下长
    const up = pos.y + 30 > vp.h / 2;
    const style: React.CSSProperties = { left, right };
    if (up) {
      style.bottom = Math.max(8, vp.h - pos.y + gap);
      style.top = "auto";
    } else {
      style.top = pos.y + 60 + gap;
      style.bottom = "auto";
    }
    // 高度也要夹住，别顶出屏幕
    style.maxHeight = Math.min(PH, vp.h - 16);
    return style;
  }, [pos, vp]);

  return (
    <>
      {/* ---------- 悬浮球 ---------- */}
      <div
        className="pet-root"
        style={
          pos
            ? { left: pos.x, top: pos.y, right: "auto", bottom: "auto" }
            : undefined
        }
      >
        <button
          type="button"
          aria-label={open ? "收起糯米" : "打开糯米"}
          aria-expanded={open}
          className={`pet-launcher pet-launcher-in${dragging ? " pet-dragging" : ""}`}
          onPointerDown={onPointerDown}
          onClick={() => {
            // 拖拽结束后浏览器仍会补一次 click，这里要挡掉，否则拖完就弹面板
            if (justDraggedRef.current || dragRef.current?.moved) return;
            setMounted(true);
            setOpen((v) => !v);
          }}
        >
          <PetAvatar mood={mood} size={50} />
        </button>
      </div>

      {/* ---------- 面板 ---------- */}
      {mounted && open && (
        <div
          className="pet-panel pet-panel-in"
          style={panelStyle}
          role="dialog"
          aria-label="糯米的学习助手"
        >
          <header className="pet-head">
            <div className="pet-head-id">
              <PetAvatar mood={mood} size={34} />
              <div>
                <p className="pet-name">糯米</p>
                <p className="pet-status">
                  {busy ? "正在想…" : "在这儿，随时问"}
                </p>
              </div>
            </div>
            <div className="pet-head-actions">
              <button type="button" className="pet-icon-btn" onClick={reset} title="重新开始">
                新
              </button>
              <button type="button" className="pet-icon-btn" onClick={() => setOpen(false)} title="收起">
                ×
              </button>
            </div>
          </header>

          <div className="pet-list" ref={listRef}>
            {msgs.map((m) => (
              <div key={m.id} className={`pet-bubble-in pet-row pet-row-${m.role}`}>
                {m.role === "assistant" && (
                  <div className="pet-row-avatar">
                    <PetAvatar mood={m.pending ? "think" : "idle"} size={22} />
                  </div>
                )}
                <div className={`pet-bubble pet-bubble-${m.role}${m.failed ? " pet-bubble-failed" : ""}`}>
                  {m.pending && !m.text ? (
                    <span className="pet-typing" aria-label="正在输入">
                      <span />
                      <span />
                      <span />
                    </span>
                  ) : m.card ? (
                    <WordCardView card={m.card} />
                  ) : (
                    <p className="pet-text">{m.text}</p>
                  )}

                  {m.go && (
                    <button type="button" className="pet-go" onClick={() => goTo(m.go!)}>
                      带我去{PET_FEATURES.find((f) => f.path === m.go)?.name ?? "那一页"}
                      <span aria-hidden="true">→</span>
                    </button>
                  )}
                </div>
              </div>
            ))}

            {/* 快捷入口放在消息流内部：它属于「开场白的一部分」，
                钉在输入框上方会让首屏中间空出一大片。
                首轮之后收起，避免长期占掉气泡空间。 */}
            {msgs.length <= 1 && (
              <div className="pet-quick">
                {quick.map((q) => (
                  <button key={q.label} type="button" className="pet-chip" onClick={q.run}>
                    {q.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <form
            className="pet-input-row"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <input
              ref={inputRef}
              className="pet-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="问个词、发个句子，或者问我该练什么"
              maxLength={600}
              disabled={busy}
            />
            <button type="submit" className="pet-send" disabled={busy || !input.trim()} aria-label="发送">
              ↑
            </button>
          </form>
        </div>
      )}
    </>
  );
}

/** 词卡：结构来自词典接口，不是模型写的，所以敢直接摊开排版 */
function WordCardView({ card }: { card: WordCard }) {
  return (
    <div className="pet-word">
      <div className="pet-word-head">
        <span className="pet-word-name">{card.word}</span>
        {card.phonetic && <span className="pet-word-phon">{card.phonetic}</span>}
      </div>
      <ul className="pet-word-defs">
        {card.defs.slice(0, 5).map((d, i) => (
          <li key={i}>
            <em>{d.pos}</em>
            {d.zh}
          </li>
        ))}
      </ul>
      {card.example && (
        <div className="pet-word-ex">
          <p className="pet-word-ex-en">{card.example.en}</p>
          {card.example.zh && <p className="pet-word-ex-zh">{card.example.zh}</p>}
        </div>
      )}
    </div>
  );
}