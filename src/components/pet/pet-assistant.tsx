"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  DEFAULT_PET_ID,
  PET_ACTIONS,
  PET_CATALOG,
  getPet,
  petFrame,
  type PetAction,
  type PetDef,
} from "@/lib/pet/catalog";
import { guessFeature, isKnownPath, PET_FEATURES } from "@/lib/pet/pet-knowledge";
import { cloud, cloudReady } from "@/lib/cloud";
import { streamCloudText, rankModels, describeCloudError, type StreamFactory } from "@/lib/cloud-stream";
import { currentSharecode, withSharecode } from "@/lib/share-code";
import { apiFetch } from "@/lib/api-client";
import { startProgress } from "@/lib/progress-client";

/**
 * 星宠学习伙伴 —— 悬浮在页面右下角的小宠物，也是站内的学习助手。
 *
 * 宠物素材与「选宠物」来自 star-pet-language 仓库，但这里只保留网站真正用得上的部分：
 *   - 5 个姿态：idle / greet / interact / drag / sleep。3D 小屋、2D 小窝、飞行、跑动、
 *     降落伞、小窝场景、情绪打卡一律不带 —— 网站是主舞台，宠物只负责陪学。
 *   - 单击：开/关对话；面板开着时再点它就是「摸摸它」，换一句陪伴台词。
 *     睡着时点一下会醒。
 *   - 右键（触屏长按）：只有两项 —— 和它说说话、选宠物。没有 3D、没有小窝。
 *   - 首次进站且没选过宠物：自动弹出「星宠小店」让你挑一只，之后记住选择，不再自动弹。
 *
 * 沿用糯米时期定下的几条边界，不重复踩坑：
 *
 * 1. **不每次进站都弹窗**。选过宠物之后只露一个小身影，点开才说话。
 * 2. **层级 88**。签到弹窗 90、选宠小店 92、页面过渡 9500、光标 9999。
 *    压在 90 之下：签到弹窗、任何模态打开时宠物自然被盖住。
 * 3. **拖拽只在桌面端**。手机上拖拽和页面滚动打架；触屏用长按唤出菜单。
 * 4. **跳转动作靠正文里的 [[go:/path]]**，白名单校验通过才给按钮。
 * 5. **会话不上行到服务端**，消息只在内存里，刷新即清空。
 * 6. **模型优先浏览器直连云端，服务端兜底**（原因见 /api/pet/context 注释）。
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

/** 宠物站位盒子的边长。图片本身按比例居中贴底，盒子只决定点击区与夹边范围。 */
const PET_SIZE = 92;
const PET_PAD = 8;
/** 帧图播放帧率：星宠语 interact / drag 两帧动作用的是 6fps */
const PET_FPS = 6;
/** 闲置多久趴下打盹 */
const SLEEP_AFTER_MS = 75_000;

const KEY_PET_ID = "pet:id";
const KEY_PET_POS = "pet:pos";

function welcomeMsg(pet: PetDef): Msg {
  return {
    id: "welcome",
    role: "assistant",
    text: `我是${pet.name}，你的学习伙伴。单词、句子、找不到的功能，或者不知道今天该练什么 —— 都可以问我。`,
  };
}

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

/**
 * 把宠物位置夹进当前视口（盒子 92px + 8px 边距）。
 * 存过「上次拖到哪」之后，换小窗口或窄面板时若不夹回来，fixed 坐标直接落在
 * 屏幕外 —— 表现就是「宠物不见了」。恢复记忆与窗口 resize 都走这里。
 */
function clampPetPos(x: number, y: number): { x: number; y: number } {
  const maxX = Math.max(PET_PAD, window.innerWidth - PET_SIZE - PET_PAD);
  const maxY = Math.max(PET_PAD, window.innerHeight - PET_SIZE - PET_PAD);
  return {
    x: Math.min(Math.max(PET_PAD, Number.isFinite(x) ? x : PET_PAD), maxX),
    y: Math.min(Math.max(PET_PAD, Number.isFinite(y) ? y : PET_PAD), maxY),
  };
}

function savePos(p: { x: number; y: number }) {
  try {
    localStorage.setItem(KEY_PET_POS, JSON.stringify(p));
  } catch {
    /* 隐私模式下写不了，无所谓 */
  }
}

export function PetAssistant() {
  const router = useRouter();
  const pathname = usePathname();

  /* ---------- 宠物与姿态 ---------- */
  const [petId, setPetId] = useState(DEFAULT_PET_ID);
  const pet = useMemo(() => getPet(petId), [petId]);
  const [pose, setPose] = useState<PetAction>("idle");
  const [frame, setFrame] = useState(0);

  /*
   * 宠图地址的 sharecode 后缀。
   *
   * 线上网关要求每次请求都带 ?sharecode= 或 __wb_rsc cookie；宠图是原生 <img>，
   * 不走 apiFetch 的自动补参。cookie 一旦过期/丢失，初始的 idle 帧可能已经缓存住了，
   * 但「过一会儿」才切到的 sleep 帧、互动帧会被网关拦成 HTML「链接不完整」页。
   * 所以图片地址统一拼上 sharecode；读到分享码之前（SSR/水合前）先不渲染 src，
   * 不让首帧去发一条不带分享码、注定 403 的请求。
   */
  const [shareQuery, setShareQuery] = useState<string | null>(null);

  const readShareQuery = useCallback(() => {
    const code = currentSharecode();
    return code ? `?sharecode=${encodeURIComponent(code)}` : "";
  }, []);

  useEffect(() => {
    setShareQuery(readShareQuery());
  }, [readShareQuery]);

  /** 宠物头顶的小台词气泡 */
  const [line, setLine] = useState<{ text: string; k: number } | null>(null);
  /** 右键菜单（触屏长按同款） */
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  /** 星宠小店（选宠物首界面） */
  const [pickerOpen, setPickerOpen] = useState(false);
  const chosenRef = useRef(true);
  const lineTimer = useRef<number | null>(null);
  const poseTimer = useRef<number | null>(null);
  const lastLineRef = useRef(-1);

  /* ---------- 对话面板 ---------- */
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>(() => [welcomeMsg(PET_CATALOG[0])]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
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
  /** 触屏长按唤出菜单：长按触发后紧跟的 click 要吞掉 */
  const longPressRef = useRef<number | null>(null);
  const longPressFiredRef = useRef(false);
  const [dragging, setDragging] = useState(false);

  /* ---------- 开场：恢复宠物与位置；没选过宠物就弹一次小店 ---------- */
  useEffect(() => {
    try {
      const savedPet = localStorage.getItem(KEY_PET_ID);
      if (savedPet && PET_CATALOG.some((p) => p.id === savedPet)) {
        setPetId(savedPet);
      } else {
        chosenRef.current = false;
        setPickerOpen(true);
      }
    } catch {
      /* 读不了 localStorage 就当没选过，用默认宠物，不拦着用 */
    }
    try {
      const raw = localStorage.getItem(KEY_PET_POS);
      if (raw) {
        const p = JSON.parse(raw) as { x: number; y: number };
        if (typeof p.x === "number" && typeof p.y === "number") {
          // 必须夹回当前视口：大屏拖到右下角存下的坐标，小窗口里会跑到屏幕外
          setPos(clampPetPos(p.x, p.y));
        }
      }
    } catch {
      /* 存坏了就当没存过，不打断任何东西 */
    }
  }, []);

  /** 视口变小（改窗口大小、切到窄面板预览）时把宠物夹回可见范围，并同步记忆 */
  useEffect(() => {
    const onResize = () => {
      setPos((p) => {
        if (!p) return p;
        const next = clampPetPos(p.x, p.y);
        if (next.x === p.x && next.y === p.y) return p;
        savePos(next);
        return next;
      });
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  /**
   * 换宠物后把它的 5 个姿态都预取一遍，切姿态不闪白；同样带上 sharecode。
   * 注意线上静态资源是 max-age=0，切姿态时浏览器可能仍要回源校验 ——
   * 久置后回源会撞上容器冷启动，兜底交给 PetImg 的「成功才切换 + 退避重试」。
   */
  useEffect(() => {
    if (shareQuery === null) return;
    for (const action of PET_ACTIONS) {
      const n = pet.frames[action] || 1;
      for (let i = 0; i < n; i++) {
        const img = new Image();
        img.src = petFrame(pet.id, action, i) + shareQuery;
      }
    }
  }, [pet, shareQuery]);

  /** 多帧姿态（interact / drag）按帧率翻页；单帧姿态直接静止 */
  useEffect(() => {
    const n = pet.frames[pose] || 1;
    setFrame(0);
    if (n <= 1) return;
    let i = 0;
    const timer = window.setInterval(() => {
      i = (i + 1) % n;
      setFrame(i);
    }, 1000 / PET_FPS);
    return () => window.clearInterval(timer);
  }, [pose, pet]);

  const say = useCallback((text: string | null) => {
    window.clearTimeout(lineTimer.current ?? undefined);
    if (!text) {
      setLine(null);
      return;
    }
    setLine({ text, k: Date.now() });
    lineTimer.current = window.setTimeout(() => setLine(null), 3200);
  }, []);

  /** 摸一下 / 打个招呼：换姿态，播完自动回到待机 */
  const react = useCallback((action: "greet" | "interact") => {
    window.clearTimeout(poseTimer.current ?? undefined);
    setPose(action);
    poseTimer.current = window.setTimeout(
      () => setPose((p) => (p === action ? "idle" : p)),
      action === "greet" ? 900 : 820,
    );
  }, []);

  const pickLine = useCallback((): string => {
    const lines = pet.lines.length ? pet.lines : [pet.quote];
    let i = Math.floor(Math.random() * lines.length);
    if (lines.length > 1 && i === lastLineRef.current) i = (i + 1) % lines.length;
    lastLineRef.current = i;
    return lines[i];
  }, [pet]);

  /* ---------- 拖拽 ---------- */
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === "touch") {
      // 触屏：长按 0.5s 唤出菜单（手机上没法右键）
      clearLongPress();
      longPressFiredRef.current = false;
      const cx = e.clientX;
      const cy = e.clientY;
      longPressRef.current = window.setTimeout(() => {
        longPressFiredRef.current = true;
        openMenuAt(cx, cy);
      }, 520);
      return;
    }
    if (e.button !== 0) return;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    dragRef.current = { sx: e.clientX, sy: e.clientY, ox: rect.left, oy: rect.top, moved: false };
    // 必须置位：pointermove / pointerup 的监听取决于 dragging 为 true。
    setDragging(true);
  };

  const clearLongPress = () => {
    if (longPressRef.current != null) {
      window.clearTimeout(longPressRef.current);
      longPressRef.current = null;
    }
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
      if (!d.moved) {
        d.moved = true;
        say(null);
        window.clearTimeout(poseTimer.current ?? undefined);
        setPose("drag");
      }
      setPos(clampPetPos(d.ox + dx, d.oy + dy));
    };
    const up = () => {
      const d = dragRef.current;
      if (d?.moved) {
        // 记下「刚刚是拖动」，供随后那次 click 判断用。
        justDraggedRef.current = true;
        window.setTimeout(() => {
          justDraggedRef.current = false;
        }, 300);
        setPos((p) => {
          if (p) savePos(p);
          return p;
        });
        setPose((p) => (p === "drag" ? "idle" : p));
      }
      dragRef.current = null;
      setDragging(false);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [dragging, say]);

  /* ---------- 闲置打盹：面板关着、没在拖、待机够久就趴下 ---------- */
  useEffect(() => {
    if (open || pickerOpen || menu || dragging || pose !== "idle") return;
    const t = window.setTimeout(() => setPose("sleep"), SLEEP_AFTER_MS);
    return () => window.clearTimeout(t);
  }, [open, pickerOpen, menu, dragging, pose, petId]);

  /* ---------- 选宠物 / 菜单 / 面板显隐 ---------- */
  const persistPet = (id: string) => {
    try {
      localStorage.setItem(KEY_PET_ID, id);
    } catch {
      /* 存不了就只在本次会话生效 */
    }
  };

  const choosePet = (id: string) => {
    const next = getPet(id);
    chosenRef.current = true;
    persistPet(next.id);
    setPetId(next.id);
    setPickerOpen(false);
    setMenu(null);
    setLine(null);
    window.clearTimeout(poseTimer.current ?? undefined);
    setPose("greet");
    poseTimer.current = window.setTimeout(() => setPose((p) => (p === "greet" ? "idle" : p)), 900);
    say(next.quote);
  };

  /** 没选直接关掉小店：默默用默认宠物，下次不再自动弹 */
  const closePicker = useCallback(() => {
    if (!chosenRef.current) {
      chosenRef.current = true;
      persistPet(DEFAULT_PET_ID);
      setPetId(DEFAULT_PET_ID);
      setPose("greet");
      window.clearTimeout(poseTimer.current ?? undefined);
      poseTimer.current = window.setTimeout(() => setPose((p) => (p === "greet" ? "idle" : p)), 900);
    }
    setPickerOpen(false);
  }, []);

  const openMenuAt = useCallback((x: number, y: number) => {
    const mw = 150;
    const mh = 96;
    setMenu({
      x: Math.min(Math.max(8, x), Math.max(8, window.innerWidth - mw - 8)),
      y: Math.min(Math.max(8, y), Math.max(8, window.innerHeight - mh - 8)),
    });
  }, []);

  const openChat = () => {
    setMounted(true);
    setOpen(true);
    setMenu(null);
    if (pose === "sleep") setPose("idle");
  };

  /* ---------- 滚到底：新消息进来时把列表推到底部 ---------- */
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [msgs, open]);

  /*
   * 换页、换宠物都要让对话提示词失效：里面有一行「当前所在页面」和宠物名字，
   * 缓存住就会一直说上一页 / 上一个名字。讲句那份不含这些，不必跟着清。
   */
  useEffect(() => {
    promptRef.current.dialog = "";
  }, [pathname, petId]);

  /* ---------- 换宠物后，开场白跟着换名字（历史消息不动） ---------- */
  useEffect(() => {
    setMsgs((prev) => {
      if (!prev.some((m) => m.id === "welcome")) return prev;
      const nextText = welcomeMsg(pet).text;
      let changed = false;
      const next = prev.map((m) => {
        if (m.id === "welcome" && m.text !== nextText) {
          changed = true;
          return { ...m, text: nextText };
        }
        return m;
      });
      return changed ? next : prev;
    });
  }, [pet]);

  /* ---------- 打开时聚焦输入框；ESC 逐层收起 ---------- */
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => inputRef.current?.focus(), 120);
    return () => clearTimeout(t);
  }, [open]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (menu) return setMenu(null);
      if (pickerOpen) return closePicker();
      if (open) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, pickerOpen, menu, closePicker]);

  /* ---------- 面板开着时，宠物看着更「在场」：等待时思考态不算姿态，靠状态文字表达 ---------- */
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
   * 缓存策略：dialog 含「当前页面」与宠物名字，页面或宠物变时重拉；explain 会话内复用。
   */
  const loadPrompt = async (kind: "dialog" | "explain"): Promise<string> => {
    if (kind === "explain" && promptRef.current.explain) return promptRef.current.explain;
    try {
      const res = await fetch(withSharecode("/api/pet/context"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          kind === "dialog" ? { kind, path: pathname, petName: pet.name } : { kind, path: pathname },
        ),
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
   * 拿不到模型列表（未登录云账号等）就直接返回 null，让调用方走服务端。
   */
  const streamCloud = async (
    systemPrompt: string,
    history: { role: "user" | "assistant"; content: string }[],
    onChunk: (acc: string) => void,
  ): Promise<string | null> => {
    if (!cloudReady || !cloud || cloudFailedRef.current) return null;
    const client = cloud;

    if (modelsRef.current.length === 0) {
      try {
        const models = await client.llm.models.list();
        modelsRef.current = rankModels(models);
      } catch {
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

    const res = await fetch(withSharecode(url), {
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

  /**
   * 查词：走 /api/lookup 的四级链路（缓存→内置→ecdict→AI），比让模型写准。
   *
   * 走 apiFetch 而不是裸 fetch：页面开着时容器被回收，首个查词请求会撞上
   * 启动器的 503（x-boot-state: waking）。apiFetch 会亮起 WakeCover 像素书桌遮罩、
   * 等 /__boot 就绪后自动重发一次，词卡照常出来，而不是在聊天里留一条报错。
   */
  const lookup = async (word: string) => {
    const data = await apiFetch<{
      found: boolean;
      /** 注意字段名是 definitions，不是 defs —— 接口按 wordSchema 原样下发 */
      entry: {
        word: string;
        phonetic: string | null;
        definitions: { pos: string; zh: string }[];
        examples?: { en: string; zh?: string }[];
      } | null;
    }>("/api/lookup", { method: "POST", body: JSON.stringify({ word }) });
    if (!data || !data.found || !data.entry) {
      throw new Error("查不到这个词");
    }
    const e = data.entry;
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
          acc = await streamText("/api/pet/explain", { text }, (a) => {
            patch(replyId, { text: a, pending: false });
            scrollBottom();
          });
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
          { messages: history, path: pathname, petName: pet.name },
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
    // 宠物指令跳转同样是板块切换：亮起统一进度组件，路由提交后由 NavWatchdog 收场
    try {
      if (path !== window.location.pathname + window.location.search) {
        startProgress("route", { label: "页面" });
      }
    } catch {
      /* ignore */
    }
    router.push(path);
    setOpen(false);
  };

  const reset = () => {
    abortRef.current?.abort();
    setMsgs([welcomeMsg(pet)]);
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
          // 只换一句提示会像「点了没反应」：把示例句直接填进输入框并全选，
          // 回车就能看拆解，想拆自己的句子直接打字覆盖即可
          setInput("The book which I bought yesterday is very interesting.");
          patch("welcome", {
            text: "示例句已经放进输入框了 —— 直接回车我就拆；换成你自己的句子也行。",
          });
          requestAnimationFrame(() => {
            inputRef.current?.focus();
            inputRef.current?.select();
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

  /* ---------- 视口尺寸：面板要贴着宠物展开，得知道窗口多大 ---------- */
  const [vp, setVp] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    const read = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    read();
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, []);

  /**
   * 面板位置：贴着宠物，朝屏幕内侧展开。
   * 水平方向上宠物在左半屏就左对齐、否则右对齐；垂直同理。移动端不参与 —— 面板占满宽度。
   */
  const panelStyle = useMemo((): React.CSSProperties | undefined => {
    if (!pos || !vp || vp.w <= 560) return undefined;
    const PW = 344;
    const PH = 480;
    const gap = 10;

    const leftHalf = pos.x + PET_SIZE / 2 < vp.w / 2;
    const left = leftHalf ? Math.min(pos.x, vp.w - PW - 8) : undefined;
    const right = leftHalf ? undefined : Math.max(8, vp.w - (pos.x + PET_SIZE));

    const up = pos.y + PET_SIZE / 2 > vp.h / 2;
    const style: React.CSSProperties = { left, right };
    if (up) {
      style.bottom = Math.max(8, vp.h - pos.y + gap);
      style.top = "auto";
    } else {
      style.top = pos.y + PET_SIZE + gap;
      style.bottom = "auto";
    }
    style.maxHeight = Math.min(PH, vp.h - 16);
    return style;
  }, [pos, vp]);

  /** 台词气泡朝屏幕内侧展开，避免贴着边时被裁掉 */
  const saySide = pos && vp && pos.x + PET_SIZE / 2 < vp.w / 2 ? "left" : "right";
  const isSleeping = pose === "sleep";

  return (
    <>
      {!pickerOpen && (
        <div
          className="pet-root"
          style={pos ? { left: pos.x, top: pos.y, right: "auto", bottom: "auto" } : undefined}
        >
          {line && !open && (
            <div key={line.k} className={`pet-say pet-say-${saySide}`} role="status">
              {line.text}
            </div>
          )}
          <button
            type="button"
            aria-label={`${pet.name}，${open ? "收起对话" : "打开学习助手"}`}
            aria-expanded={open}
            aria-haspopup="menu"
            title={`${pet.name} · 右键可以选宠物`}
            className={`pet-figure pet-launcher-in${dragging ? " is-drag pet-dragging" : ""}${isSleeping ? " is-sleep" : ""}`}
            onPointerDown={onPointerDown}
            onPointerUp={clearLongPress}
            onPointerLeave={clearLongPress}
            onPointerCancel={clearLongPress}
            onContextMenu={(e) => {
              e.preventDefault();
              clearLongPress();
              openMenuAt(e.clientX, e.clientY);
            }}
            onClick={() => {
              if (longPressFiredRef.current) {
                longPressFiredRef.current = false;
                return;
              }
              // 拖拽结束后浏览器仍会补一次 click，这里要挡掉，否则拖完就弹面板
              if (justDraggedRef.current || dragRef.current?.moved) return;
              if (isSleeping) {
                // 打盹时点一下直接醒来并打开对话：之前只醒来、说一句台词，
                // 用户会以为点了一只静态图片、没有反应。
                openChat();
                return;
              }
              if (!open) {
                openChat();
                say(null);
                react("greet");
                return;
              }
              // 面板已经开着：再点宠物就是摸摸它，它会在对话里回你一句
              react("interact");
              setMsgs((prev) => [...prev, { id: nextId(), role: "assistant", text: pickLine() }]);
            }}
          >
            <PetImg
              className="pet-figure-img"
              base={petFrame(pet.id, pose, frame)}
              shareQuery={shareQuery}
            />
          </button>
        </div>
      )}

      {/* ---------- 右键菜单（触屏长按同款）：只有说话与选宠物 ---------- */}
      {menu && (
        <>
          <div
            className="pet-menu-mask"
            onPointerDown={() => setMenu(null)}
            onContextMenu={(e) => {
              e.preventDefault();
              setMenu(null);
            }}
          />
          <div className="pet-menu" role="menu" style={{ left: menu.x, top: menu.y }}>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                openChat();
              }}
            >
              和{pet.name}说说话
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenu(null);
                setOpen(false);
                say(null);
                setPickerOpen(true);
              }}
            >
              选宠物
            </button>
          </div>
        </>
      )}

      {/* ---------- 对话面板 ---------- */}
      {mounted && open && (
        <div
          className="pet-panel pet-panel-in"
          style={panelStyle}
          role="dialog"
          aria-label={`${pet.name}的学习助手`}
        >
          <header className="pet-head">
            <div className="pet-head-id">
              <span className="pet-head-pet">
                <PetImg base={petFrame(pet.id, "idle", 0)} shareQuery={shareQuery} />
              </span>
              <div>
                <p className="pet-name">{pet.name}</p>
                <p className="pet-status">{busy ? "正在想…" : isSleeping ? "打了个小盹" : "在这儿，随时问"}</p>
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
                    <PetImg
                      base={petFrame(pet.id, m.pending ? "greet" : "idle", 0)}
                      shareQuery={shareQuery}
                    />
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

            {/* 快捷入口放在消息流内部：它属于「开场白的一部分」。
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

      {/* ---------- 星宠小店：选宠物首界面 ---------- */}
      {pickerOpen && (
        <div
          className="pet-shop-mask"
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) closePicker();
          }}
        >
          <section className="pet-shop" role="dialog" aria-modal="true" aria-label="星宠小店 · 选宠物">
            <header className="pet-shop-head">
              <div>
                <p className="pet-shop-eyebrow">星宠小店</p>
                <h2 className="pet-shop-title">挑一只陪你学英语的伙伴</h2>
                <p className="pet-shop-sub">
                  它和糯米一样会查词、拆句子、带你找功能；选中就住到页面右下角，右键它随时能再换。
                </p>
              </div>
              <button type="button" className="pet-shop-close" onClick={closePicker} aria-label="关闭">
                ×
              </button>
            </header>

            <ul className="pet-shop-grid">
              {PET_CATALOG.map((p) => {
                const on = p.id === pet.id;
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      className={`pet-card${on ? " is-on" : ""}`}
                      aria-pressed={on}
                      title={p.desc}
                      onClick={() => choosePet(p.id)}
                    >
                      <span
                        className="pet-card-fig"
                        style={{ background: `linear-gradient(160deg, ${p.accent}40 0%, #fbf7ef 78%)` }}
                      >
                        <PetImg
                          base={petFrame(p.id, "idle", 0)}
                          shareQuery={shareQuery}
                          loading="lazy"
                        />
                      </span>
                      <span className="pet-card-body">
                        <span className="pet-card-title">
                          <b>{p.name}</b>
                          <em>{p.element}</em>
                        </span>
                        <span className="pet-card-tags">
                          {p.tags.map((t) => (
                            <i key={t}>{t}</i>
                          ))}
                        </span>
                        <span className="pet-card-quote">“{p.quote}”</span>
                      </span>
                      {on && <span className="pet-card-badge">正在陪伴</span>}
                    </button>
                  </li>
                );
              })}
            </ul>

            <p className="pet-shop-foot">
              选中后立即生效，下次打开还是它；选择只记在这台设备上。
            </p>
          </section>
        </div>
      )}
    </>
  );
}

/**
 * 图片加载失败后的退避重试间隔（毫秒）。
 * 线上容器久置会被平台休眠，唤醒时首个请求（常是宠物换姿态/唤醒时的那张图）
 * 要等 1 秒上下的冷启动；服务端未就绪时会挂起等一会儿或回 503，这里按退避再试。
 */
const IMG_RETRY_MS = [600, 1500, 3000, 6000] as const;

/**
 * 「加载成功才切换 + 退避重试」的图片地址。
 *
 * 为什么不能直接给 <img> 换 src：线上踩过 —— 页面久置后容器被回收，宠物到点
 * 切睡姿（或点它唤醒换回待机帧）时换了新地址，请求正好撞上冷启动；若拿到的不是
 * 图片（旧行为下服务端会回 200 引导页 HTML / 网关错误页），<img> 就停在裂图态，
 * 用户看到的就是「不操作一段时间，宠物变成一张裂图」。这里统一先 new Image()
 * 探一次：
 *   - 加载成功才把可见 <img> 的 src 换过去（期间继续显示上一张成功加载的图）；
 *   - 失败按 IMG_RETRY_MS 退避重试（换宠物/换姿态换了地址会自动取消旧的重试）；
 *   - 已经有一张可用图时，重试用尽就保持旧图，绝不把 <img> 留在裂图态；
 *     连第一张都没拿到时才按最长间隔继续试，直到服务醒来。
 */
function useRetriedSrc(src: string | null): string | null {
  const [shown, setShown] = useState<string | null>(null);

  useEffect(() => {
    if (!src || src === shown) return;
    let cancelled = false;
    let hasGood = shown !== null;
    const timers: number[] = [];

    const probe = (url: string, attempt: number) => {
      if (cancelled) return;
      const img = new Image();
      img.onload = () => {
        if (cancelled) return;
        hasGood = true;
        // 记实际加载成功的那个地址（重试失败过的地址不带 cache-buster 可能已被缓存成坏结果）
        setShown(url);
      };
      img.onerror = () => {
        if (cancelled) return;
        if (attempt >= IMG_RETRY_MS.length && hasGood) return;
        const wait = IMG_RETRY_MS[Math.min(attempt, IMG_RETRY_MS.length - 1)];
        timers.push(
          window.setTimeout(() => {
            const bust = `${src}${src.includes("?") ? "&" : "?"}r=${Date.now()}`;
            probe(bust, attempt + 1);
          }, wait),
        );
      };
      img.src = url;
    };

    probe(src, 0);
    return () => {
      cancelled = true;
      timers.forEach((t) => window.clearTimeout(t));
    };
    // shown 只用作「是不是已经显示这张」与「有没有可用旧图」的判断，
    // 不该因为它变化而重启探测：只有目标地址变了才重新加载。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);

  return shown;
}

/** 宠物图（带退避重试与保底）：主体、面板头像、消息头像、小店卡片共用 */
function PetImg({
  base,
  shareQuery,
  className,
  loading,
}: {
  /** petFrame(...) 的结果；null 表示分享码还没就绪，先不发请求 */
  base: string | null;
  shareQuery: string | null;
  className?: string;
  loading?: "lazy" | "eager";
}) {
  const src = base && shareQuery !== null ? base + shareQuery : null;
  const shown = useRetriedSrc(src);
  return (
    <img
      className={className}
      src={shown ?? undefined}
      alt=""
      draggable={false}
      loading={loading}
    />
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
