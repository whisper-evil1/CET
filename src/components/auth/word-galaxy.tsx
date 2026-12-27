"use client";

import { useEffect, useRef, useState } from "react";

/**
 * 登录页 · 单词银河（CET 四六级词汇大环）。
 *
 * 形状：**超级大环**，从侧上方看过去的整条椭圆 —— 7 条同心但倾角 / 扁率各不
 * 相同的词带（半径 1.0 → 0.65 R，中间留出内圈空位，字数 52 / 50 / 47 / 44 / 42 / 40 / 36，共 311 个
 * 四六级词汇）穿插、堆叠成一条厚实的单词环；没有轨道线、没有别的装饰，整条
 * 银河只由单词组成。近侧词更大更实，远侧更小更淡，按真实透视缩放。
 *
 * 遮挡：大环横跨整页，右半边直接被玻璃卡盖住（卡片本身是半透明磨砂，环从背后
 * 透出柔化影子）；左栏的标语 / 说明 / 品牌 / 底部标签与演示账号链接、宠物这些
 * 纸面上的文字不做磨砂，落在它们身上的词直接隐藏并让出指针，保证不压字、不抢
 * 点击。所以环可以做得非常大，却始终不挡住重要内容。
 *
 * 交互：
 *   - 鼠标停在一个单词上满 0.6 秒 → 该词以红褐色加粗凸显，整条银河停止自转；
 *   - 鼠标移开 → 取消凸显、恢复自转；
 *   - 不到 0.6 秒就离开 → 什么都不发生。
 *
 * 实现取舍：
 *   - 170 个词用 DOM + rAF 直接写 transform，不用 canvas：逐词 hover 命中、
 *     字重与颜色变化最直接，文字也永远清晰。
 *   - 遮挡用逐词 AABB 判定（每 180ms 重读一次受保护区域，尺寸变化即刷新），
 *     不走 CSS mask：任意形状的文字行都能精确避让，且隐藏的词 pointer-events
 *     一并关掉，不会隔着标语 / 链接抢点击。
 *   - 固定层 z-index 2：在纸面星层之上，在左栏文案(z3)、流星(z4)、玻璃卡(z5)之下。
 *   - 窄屏（< 900px）直接不显示：小屏没有让大环舒展的空间。
 */

type Rect = { l: number; t: number; r: number; b: number };

type RingWord = {
  id: string;
  text: string;
  size: number;
  baseAngle: number;
  /** 该词所在词带的半径比例（相对整条银河半径 R） */
  radius: number;
  speed: number;
  elevationSin: number;
  elevationCos: number;
  cosTilt: number;
  sinTilt: number;
};

type Band = {
  key: string;
  radius: number;
  /** 侧面俯视角（度）：越小椭圆越扁、越像从侧面看 */
  elevation: number;
  /** 椭圆斜放角度（度）：负值右高左低 */
  tilt: number;
  speed: number;
  angleOffset: number;
  size: number;
  words: string[];
};

const BANDS: Band[] = [
  {
    key: "a",
    radius: 1.0,
    elevation: 28,
    tilt: -21,
    speed: 1.0,
    angleOffset: 0.0,
    size: 11.4,
    words: [
      "abandon",
      "ability",
      "absorb",
      "academic",
      "accurate",
      "achieve",
      "acquire",
      "adapt",
      "advocate",
      "analyze",
      "anticipate",
      "apparent",
      "approach",
      "assess",
      "assume",
      "available",
      "benefit",
      "capable",
      "clarify",
      "commit",
      "complex",
      "concentrate",
      "conclude",
      "confident",
      "consequence",
      "constant",
      "contribute",
      "convince",
      "crucial",
      "curious",
      "declare",
      "define",
      "demonstrate",
      "derive",
      "access",
      "account",
      "admit",
      "afford",
      "alter",
      "aim",
      "appeal",
      "apply",
      "arise",
      "arrange",
      "aspect",
      "condition",
      "defeat",
      "abolish",
      "absence",
      "abrupt",
      "accent",
      "accord",
    ],
  },
  {
    key: "b",
    radius: 0.942,
    elevation: 25,
    tilt: -26,
    speed: 1.06,
    angleOffset: 0.13,
    size: 11.0,
    words: [
      "deserve",
      "determine",
      "distinguish",
      "dominate",
      "eliminate",
      "emerge",
      "emphasize",
      "enhance",
      "evaluate",
      "eventually",
      "evidence",
      "exceed",
      "expand",
      "explore",
      "expose",
      "external",
      "familiar",
      "feature",
      "flexible",
      "fluctuate",
      "fundamental",
      "generate",
      "genuine",
      "gradually",
      "guarantee",
      "highlight",
      "identify",
      "ignore",
      "illustrate",
      "impact",
      "implement",
      "imply",
      "impress",
      "improve",
      "include",
      "increase",
      "independent",
      "judge",
      "launch",
      "limit",
      "locate",
      "manage",
      "mention",
      "defend",
      "deliver",
      "bachelor",
      "ban",
      "bare",
      "basis",
      "battle",
    ],
  },
  {
    key: "c",
    radius: 0.883,
    elevation: 29.5,
    tilt: -17,
    speed: 1.12,
    angleOffset: 0.27,
    size: 10.6,
    words: [
      "impose",
      "indicate",
      "inevitable",
      "influence",
      "initial",
      "inspire",
      "maintain",
      "modify",
      "motivate",
      "negotiate",
      "obtain",
      "obvious",
      "occupy",
      "occur",
      "opportunity",
      "optimistic",
      "participate",
      "perceive",
      "persist",
      "perspective",
      "phenomenon",
      "potential",
      "precise",
      "predict",
      "preserve",
      "previous",
      "primary",
      "principle",
      "priority",
      "proceed",
      "process",
      "produce",
      "profession",
      "profit",
      "progress",
      "prove",
      "provide",
      "publish",
      "purchase",
      "range",
      "reduce",
      "demand",
      "cancel",
      "carbon",
      "casual",
      "ceiling",
      "channel",
    ],
  },
  {
    key: "d",
    radius: 0.825,
    elevation: 26,
    tilt: -24,
    speed: 1.19,
    angleOffset: 0.41,
    size: 10.2,
    words: [
      "promote",
      "propose",
      "pursue",
      "react",
      "recognize",
      "recommend",
      "reflect",
      "reject",
      "relevant",
      "reliable",
      "remarkable",
      "require",
      "resemble",
      "reveal",
      "significant",
      "similar",
      "specific",
      "stable",
      "strategy",
      "substantial",
      "sufficient",
      "suggest",
      "sustain",
      "temporary",
      "tendency",
      "transform",
      "transmit",
      "ultimate",
      "transfer",
      "transport",
      "treasure",
      "trend",
      "typical",
      "undergo",
      "underline",
      "understand",
      "undertake",
      "unless",
      "update",
      "deny",
      "debate",
      "decade",
      "decline",
      "decorate",
    ],
  },
  {
    key: "e",
    radius: 0.767,
    elevation: 28.5,
    tilt: -19,
    speed: 1.25,
    angleOffset: 0.55,
    size: 9.8,
    words: [
      "unique",
      "urgent",
      "vary",
      "virtual",
      "visible",
      "vital",
      "abundant",
      "accelerate",
      "accommodate",
      "accomplish",
      "accumulate",
      "adequate",
      "adjust",
      "admire",
      "alternative",
      "ambitious",
      "annual",
      "appropriate",
      "approve",
      "approximate",
      "arbitrary",
      "artificial",
      "assign",
      "assist",
      "attempt",
      "attach",
      "attention",
      "attract",
      "balance",
      "barrier",
      "behavior",
      "belief",
      "budget",
      "burden",
      "calculate",
      "depend",
      "eager",
      "economy",
      "efficient",
      "elect",
      "element",
      "emotion",
    ],
  },
  {
    key: "f",
    radius: 0.708,
    elevation: 25,
    tilt: -22.5,
    speed: 1.32,
    angleOffset: 0.69,
    size: 9.4,
    words: [
      "associate",
      "attribute",
      "authority",
      "automatic",
      "aware",
      "boundary",
      "campaign",
      "capacity",
      "category",
      "challenge",
      "characteristic",
      "circumstance",
      "classify",
      "collapse",
      "combine",
      "commercial",
      "communicate",
      "community",
      "compensate",
      "compete",
      "complicated",
      "component",
      "compose",
      "comprehensive",
      "conduct",
      "confirm",
      "conflict",
      "conscious",
      "consume",
      "contemporary",
      "contract",
      "contrast",
      "convert",
      "describe",
      "employ",
      "enable",
      "encounter",
      "endure",
      "distinct",
      "district",
    ],
  },
  {
    key: "g",
    radius: 0.65,
    elevation: 27,
    tilt: -15,
    speed: 1.4,
    angleOffset: 0.83,
    size: 9.0,
    words: [
      "absolute",
      "abstract",
      "accompany",
      "acknowledge",
      "aggressive",
      "anxious",
      "applause",
      "appoint",
      "atmosphere",
      "attitude",
      "bargain",
      "beyond",
      "blame",
      "brand",
      "broadcast",
      "candidate",
      "career",
      "cautious",
      "ceremony",
      "citizen",
      "civil",
      "claim",
      "climate",
      "colleague",
      "comfort",
      "command",
      "comment",
      "concept",
      "concern",
      "disturb",
      "diverse",
      "domestic",
      "donate",
      "draft",
      "dramatic",
      "duration",
    ],
  },
];

function buildWords(): RingWord[] {
  const list: RingWord[] = [];
  for (const band of BANDS) {
    const elev = (band.elevation * Math.PI) / 180;
    const tilt = (band.tilt * Math.PI) / 180;
    band.words.forEach((text, i) => {
      list.push({
        id: `${band.key}-${i}`,
        text,
        size: band.size,
        baseAngle: (Math.PI * 2 * i) / band.words.length + band.angleOffset,
        radius: band.radius,
        speed: band.speed,
        elevationSin: Math.sin(elev),
        elevationCos: Math.cos(elev),
        cosTilt: Math.cos(tilt),
        sinTilt: Math.sin(tilt),
      });
    });
  }
  return list;
}

const WORDS = buildWords();

/** 与 CSS 里 .wg-stage 的 left / top 保持一致（53% / 50%） */
const STAGE_X_RATIO = 0.53;
const STAGE_Y_RATIO = 0.5;
/** 外圈约 42 秒转一圈：此前 118 秒/圈慢到看不出在转，演示时像静帧；42s 一眼可感又不抢注意力 */
const RAD_PER_SEC = (Math.PI * 2) / 42;
/** reduce-motion 下不冻结而是降到 35% 转速：演示机常关系统动画，全冻结会像坏了 */
const REDUCE_SPEED_SCALE = 0.35;
/** 每个词的漂浮振幅（px）与角频率（rad/ms）：约 7s 一个来回，整条环有呼吸感 */
const FLOAT_Y_PX = 5;
const FLOAT_X_PX = 3;
const FLOAT_Y_W = 0.0009;
const FLOAT_X_W = 0.00065;
/** 横向收窄系数：整条环横向压到 0.87，不铺满整屏但仍是大气的大环 */
const X_STRETCH = 0.87;
/** 相机距离（以整条银河半径 R 为单位）：近大远小；取 7 让近侧（底部）不被拉得太散，环更匀实 */
const CAMERA_DISTANCE = 7;
const HOVER_MS = 600;
/** 词与受保护界面区域之间的安全留白（px） */
const PROTECT_PAD = 8;
/** 等待 0.6s 期间指针可偏离该词的余量（px） */
const PENDING_PAD = 16;
/** 已凸显后指针离开该词周围多大圈才取消（px）：0.6s 内词最多漂移约 26px，留足余量 */
const ACTIVE_LEAVE_PAD = 60;

/** 不能被银河压住 / 透出来的界面区域 */
const PROTECT_SELECTOR = [
  ".auth-tagline-line",
  ".auth-tagline-hint",
  ".auth-content p",
  ".auth-tag",
  ".auth-demo-under",
  ".pet-root",
].join(",");

function computeRadius() {
  // 超级大环：1440×900 约 835px，1366×768 约 730px，1280×800 约 716px；
  // 环心偏右（53%）且横向 ×0.87 收窄；词带从 0.65R 起排，中间按手绘内圈留空。
  // 登录卡变大后（多了注册入口与演示账号入卡）盖住的右半边更多，半径比上一版
  // 放大一档，让露在卡片外的圆环与之前同样舒展。
  return Math.min(window.innerWidth * 0.58, window.innerHeight * 0.95, 880);
}

export function WordGalaxy() {
  const stageRef = useRef<HTMLDivElement>(null);
  const wordRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const angleRef = useRef(0);
  const frozenRef = useRef(false);
  const activeIdRef = useRef<string | null>(null);
  const hoverIdRef = useRef<string | null>(null);
  const hoverTimerRef = useRef<number | null>(null);
  /** 进入单词时的指针位置与最新指针位置：用于判断「人是否还停在词上」 */
  const entryRef = useRef<{ x: number; y: number } | null>(null);
  const pointerRef = useRef<{ x: number; y: number } | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);

  // 自动旋转 + 每帧把三圈词沿各自侧视椭圆做透视投影，并做界面遮挡
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let last = 0;
    /** 每个词未缩放时的盒子尺寸（offsetWidth/Height），避免每帧强制回流 */
    let sizes: Array<{ w: number; h: number }> = [];
    let protectRects: Rect[] = [];
    let lastProtectRead = -Infinity;

    const measure = () => {
      sizes = WORDS.map((_, i) => {
        const el = wordRefs.current[i];
        return el ? { w: el.offsetWidth, h: el.offsetHeight } : { w: 0, h: 0 };
      });
    };

    const readProtected = () => {
      const rects: Rect[] = [];
      document.querySelectorAll(PROTECT_SELECTOR).forEach((node) => {
        const el = node as HTMLElement;
        const style = window.getComputedStyle(el);
        if (style.display === "none" || style.visibility === "hidden" || parseFloat(style.opacity) === 0) {
          return;
        }
        const r = el.getBoundingClientRect();
        if (r.width > 1 && r.height > 1) {
          rects.push({ l: r.left, t: r.top, r: r.right, b: r.bottom });
        }
      });
      protectRects = rects;
    };

    const refreshGeometry = () => {
      // 小屏半径缩小，字号按比例跟着缩，词密度与桌面一致、不会糊成一团
      const R = computeRadius();
      const k = Math.min(1.12, Math.max(0.76, R / 680));
      WORDS.forEach((w, i) => {
        const el = wordRefs.current[i];
        if (el) el.style.fontSize = `${(w.size * k).toFixed(2)}px`;
      });
      measure();
      readProtected();
      lastProtectRead = performance.now();
    };

    const place = (nowMs: number) => {
      const stage = stageRef.current;
      if (!stage) return;
      const R = computeRadius();
      stage.style.setProperty("--wg-r", `${R}px`);
      const cx = window.innerWidth * STAGE_X_RATIO;
      const cy = window.innerHeight * STAGE_Y_RATIO;
      // 漂浮相位：每个词错开，整条环像有呼吸，而不是整体平移
      const t = nowMs;

      for (let i = 0; i < WORDS.length; i++) {
        const w = WORDS[i];
        const el = wordRefs.current[i];
        if (!el) continue;
        const a = w.baseAngle + angleRef.current * w.speed;
        const cosA = Math.cos(a);
        const sinA = Math.sin(a);

        // 环面坐标：x 水平，z 指向观察者（+ 为近侧）
        // 侧视压低：屏幕纵向 = z * sin(俯视角)；深度 = z * cos(俯视角)
        const depthFactor = sinA * w.elevationCos;
        const persp = CAMERA_DISTANCE / (CAMERA_DISTANCE - depthFactor * w.radius);
        const px = cosA * R * w.radius * persp * X_STRETCH;
        const py = sinA * w.elevationSin * R * w.radius * persp;

        // 每条词带按自己的斜放角度旋转
        const x = px * w.cosTilt - py * w.sinTilt;
        const y = px * w.sinTilt + py * w.cosTilt;

        // 逐词漂浮（reduce-motion 下关闭）：叠加在轨道运动上，让环始终「活着」
        const floatY = reduce ? 0 : Math.sin(t * FLOAT_Y_W + w.baseAngle * 2.7) * FLOAT_Y_PX;
        const floatX = reduce ? 0 : Math.cos(t * FLOAT_X_W + w.baseAngle * 1.9) * FLOAT_X_PX;

        // 界面遮挡：词的四角落到玻璃卡 / 标语 / 说明等区域里就隐藏并让出指针
        const halfW = ((sizes[i]?.w ?? 0) / 2) * persp;
        const halfH = ((sizes[i]?.h ?? 0) / 2) * persp;
        const wl = cx + x - halfW;
        const wr = cx + x + halfW;
        const wt = cy + y - halfH;
        const wb = cy + y + halfH;
        let masked = false;
        for (let k = 0; k < protectRects.length; k++) {
          const pr = protectRects[k];
          if (
            wr > pr.l - PROTECT_PAD &&
            wl < pr.r + PROTECT_PAD &&
            wb > pr.t - PROTECT_PAD &&
            wt < pr.b + PROTECT_PAD
          ) {
            masked = true;
            break;
          }
        }

        let isOn = activeIdRef.current === w.id;
        if (masked && isOn) {
          // 页签 / 语言切换导致受保护区域变化，凸显中的词被挡时及时松手
          activeIdRef.current = null;
          frozenRef.current = false;
          setActiveId(null);
          isOn = false;
        }

        const front = (sinA + 1) / 2;
        el.style.transform = `translate3d(calc(${(x + floatX).toFixed(2)}px - 50%), calc(${(y + floatY).toFixed(2)}px - 50%), 0) scale(${persp.toFixed(3)})`;
        el.style.opacity = masked ? "0" : isOn ? "1" : (0.36 + 0.58 * front).toFixed(3);
        el.style.pointerEvents = masked ? "none" : "auto";
        el.style.zIndex = isOn ? "99" : String(Math.round(front * 30));
      }
    };

    const tick = (now: number) => {
      if (!last) last = now;
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (!frozenRef.current) {
        // reduce-motion 降速到 35% 而不是冻结：演示机常关掉系统动画，
        // 全冻结会被当成「环坏了」；慢速漂移对前庭也友好。
        angleRef.current += dt * RAD_PER_SEC * (reduce ? REDUCE_SPEED_SCALE : 1);
      }
      if (now - lastProtectRead > 180) {
        readProtected();
        lastProtectRead = now;
      }
      place(now);
      raf = window.requestAnimationFrame(tick);
    };

    refreshGeometry();
    place(performance.now());
    // 字体加载完后宽度会变，重新量一次词的盒子
    void document.fonts?.ready.then(() => {
      measure();
      place(performance.now());
    });
    window.addEventListener("resize", refreshGeometry);
    raf = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", refreshGeometry);
      if (hoverTimerRef.current) {
        window.clearTimeout(hoverTimerRef.current);
        hoverTimerRef.current = null;
      }
    };
  }, []);

  const clearHoverTimer = () => {
    if (hoverTimerRef.current) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  };

  const cancelPending = () => {
    clearHoverTimer();
    hoverIdRef.current = null;
    entryRef.current = null;
  };

  // 全局指针跟踪：
  //   - 等待 0.6s 期间：指针真正离开那个词（跟着它缓慢移动也算停住）→ 取消；
  //     鼠标按住不动时词自己滑走不算离开，到点仍会凸显并冻结。
  //   - 已凸显冻结后：指针离开该词周围一大圈（覆盖 0.6s 内的漂移距离）→
  //     取消凸显并恢复自转。
  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      pointerRef.current = { x: event.clientX, y: event.clientY };
      const active = activeIdRef.current;
      if (active) {
        const index = WORDS.findIndex((w) => w.id === active);
        const el = index >= 0 ? wordRefs.current[index] : null;
        if (el) {
          const r = el.getBoundingClientRect();
          const outside =
            event.clientX < r.left - ACTIVE_LEAVE_PAD ||
            event.clientX > r.right + ACTIVE_LEAVE_PAD ||
            event.clientY < r.top - ACTIVE_LEAVE_PAD ||
            event.clientY > r.bottom + ACTIVE_LEAVE_PAD;
          if (outside) {
            activeIdRef.current = null;
            frozenRef.current = false;
            setActiveId(null);
          }
        }
        return;
      }
      const pending = hoverIdRef.current;
      if (pending) {
        const index = WORDS.findIndex((w) => w.id === pending);
        const el = index >= 0 ? wordRefs.current[index] : null;
        if (!el) {
          cancelPending();
          return;
        }
        const r = el.getBoundingClientRect();
        const outside =
          event.clientX < r.left - PENDING_PAD ||
          event.clientX > r.right + PENDING_PAD ||
          event.clientY < r.top - PENDING_PAD ||
          event.clientY > r.bottom + PENDING_PAD;
        if (outside) cancelPending();
      }
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, []);

  const handleEnter = (word: RingWord, index: number) => (event: React.PointerEvent<HTMLSpanElement>) => {
    if (event.pointerType === "touch") return;
    if (activeIdRef.current) return;
    if (hoverIdRef.current === word.id) return;
    clearHoverTimer();
    hoverIdRef.current = word.id;
    entryRef.current = { x: event.clientX, y: event.clientY };
    pointerRef.current = { x: event.clientX, y: event.clientY };

    hoverTimerRef.current = window.setTimeout(() => {
      hoverTimerRef.current = null;
      if (hoverIdRef.current !== word.id) return;
      const el = wordRefs.current[index];
      if (!el) return;
      // 词在 0.6s 里可能正好转到标语 / 卡片后面：被遮住就不算停在它上面
      if (parseFloat(window.getComputedStyle(el).opacity) < 0.1) {
        cancelPending();
        return;
      }
      hoverIdRef.current = null;
      entryRef.current = null;
      frozenRef.current = true;
      activeIdRef.current = word.id;
      setActiveId(word.id);
    }, HOVER_MS);
  };

  return (
    <div className="wg-root" aria-hidden="true">
      <div ref={stageRef} className="wg-stage">
        {WORDS.map((word, index) => (
          <span
            key={word.id}
            ref={(el) => {
              wordRefs.current[index] = el;
            }}
            className={`wg-word${activeId === word.id ? " is-on" : ""}`}
            onPointerEnter={handleEnter(word, index)}
          >
            <span className="wg-word-text">{word.text}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
