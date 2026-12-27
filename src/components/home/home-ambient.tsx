"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

/**
 * 全站环境背景（纯装饰，pointer-events: none，不挡任何点击）。
 * 2026-12-26 起挂在 root layout，除登录页（自带星点/插画视觉，不叠这层）外所有板块共用。
 *
 * 1) 底层 canvas：4 团有机形状的淡色柔光——淡黄 / 淡粉 / 淡绿 / 淡蓝，各占一角；
 *    每团由 10 个控制点的闭合曲线围成，半径受多条不同频率的正弦叠加驱动持续变形，
 *    位置按 10~25 秒周期漂移并带横向风摆，整幅画面像被风吹动的画布在流动；
 *    低分辨率作画再拉满全屏，每帧只是 4 次模糊填充，几乎不占 GPU
 *    （不支持 ctx.filter 的内核退化为同节奏的径向渐变椭圆）。
 *    色彩参考图：很浅的彩色光晕交融在白底上，色值 190~252、alpha 0.28~0.32，整体仍是浅色系。
 * 2) 天蓝光晕：跟着鼠标走（约 400px），和画布同处 .home-ambient 这一背景层（z-index:-1，
 *    在纸底之上、正文/卡片之下，不会盖在组件上形成阴影）；天蓝 multiply 只轻压背景的红绿通道，
 *    纸底上是一团透亮的天蓝；缓动跟随，鼠标离开窗口淡出；触屏不显示。
 * 减少动态偏好时只画一帧静态柔光，不跑动画循环；标签页隐藏时停表。
 *
 * 兜底（2026-12-26）：.home-ambient::before 用纯 CSS 画同样四色的静态柔光；
 * 画布成功画出第一帧后给容器加 home-ambient--live 把 CSS 底层收掉（避免两层叠色）。
 * 这样脚本没跑 / 画布上下文拿不到 / 绘制抛错 / 极老内核时，背景依然有，不会整片变回纯纸色。
 */

const SCALE = 0.25;
const MORPH_POINTS = 10;
/** 背景柔光限帧 30fps：装饰层无需 60fps，限帧后 CPU 约减半、肉眼无感差 */
const FRAME_MS = 1000 / 30;

type Blob = {
  rgb: [number, number, number];
  alpha: number;
  /** 基准位置（视口比例）与漂移幅度 */
  baseX: number;
  baseY: number;
  ampX: number;
  ampY: number;
  /** 基准半径（相对视口长边）与横纵拉扁系数 */
  rad: number;
  sx: number;
  sy: number;
  speed: number;
  phase: number;
};

/* 四个色：淡黄 / 淡粉 / 淡绿 / 淡蓝（色相 ~48° / ~355° / ~106° / ~200°），各占一角、彼此交融；
   alpha 0.28~0.32 叠在纸底上是很浅的彩色晕，浅色系、整体仍柔和通透 */
const BLOBS: Blob[] = [
  { rgb: [251, 240, 186], alpha: 0.3, baseX: 0.22, baseY: 0.24, ampX: 0.2, ampY: 0.16, rad: 0.45, sx: 1.16, sy: 0.84, speed: 1.2, phase: 0.3 },
  { rgb: [251, 208, 220], alpha: 0.3, baseX: 0.78, baseY: 0.26, ampX: 0.18, ampY: 0.18, rad: 0.42, sx: 0.94, sy: 1.1, speed: 1.0, phase: 1.7 },
  { rgb: [202, 234, 210], alpha: 0.28, baseX: 0.68, baseY: 0.76, ampX: 0.2, ampY: 0.15, rad: 0.44, sx: 1.2, sy: 0.82, speed: 0.9, phase: 3.1 },
  { rgb: [192, 220, 243], alpha: 0.3, baseX: 0.24, baseY: 0.78, ampX: 0.17, ampY: 0.13, rad: 0.42, sx: 1.06, sy: 0.92, speed: 1.15, phase: 4.4 },
];

/** 位置：主漂移 + 反向慢摆 + 横向风摆（快一档的细波），周期 10~25 秒，肉眼能清楚看到在流 */
function centerOf(b: Blob, w: number, h: number, t: number) {
  const s = b.speed;
  const cx =
    (b.baseX +
      Math.sin(t * 0.52 * s + b.phase) * b.ampX * 0.72 +
      Math.sin(t * 0.27 * s + b.phase * 1.9) * b.ampX * 0.42 +
      Math.sin(t * 1.05 * s + b.phase * 0.6) * b.ampX * 0.09) * w;
  const cy =
    (b.baseY +
      Math.cos(t * 0.42 * s + b.phase * 1.3) * b.ampY * 0.72 +
      Math.sin(t * 0.22 * s + b.phase) * b.ampY * 0.42) * h;
  return { cx, cy };
}

/** 有机轮廓：半径绕一圈受 3 条不同频率的正弦驱动，边界持续推拉，像布面被风顶着改形状 */
function outline(b: Blob, t: number, w: number, h: number): Array<[number, number]> {
  const maxR = Math.max(w, h);
  const s = b.speed;
  const { cx, cy } = centerOf(b, w, h, t);
  const base = b.rad * maxR;
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < MORPH_POINTS; i++) {
    const a = (i / MORPH_POINTS) * Math.PI * 2;
    const wob =
      1 +
      0.3 * Math.sin(t * 0.74 * s + b.phase + i * 1.7) +
      0.22 * Math.sin(t * 1.08 * s + b.phase * 1.9 + i * 0.9) +
      0.12 * Math.sin(t * 0.37 * s + b.phase * 0.4 + i * 2.4);
    const r = base * wob;
    pts.push([cx + Math.cos(a) * r * b.sx, cy + Math.sin(a) * r * b.sy]);
  }
  return pts;
}

/** 相邻点取中点作锚点、原点作控制点的二次曲线，闭合后没有尖角 */
function tracePath(ctx: CanvasRenderingContext2D, pts: Array<[number, number]>) {
  const n = pts.length;
  const mid = (a: [number, number], b: [number, number]): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  ctx.beginPath();
  const start = mid(pts[n - 1], pts[0]);
  ctx.moveTo(start[0], start[1]);
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const m = mid(p, pts[(i + 1) % n]);
    ctx.quadraticCurveTo(p[0], p[1], m[0], m[1]);
  }
  ctx.closePath();
}

function drawBlob(ctx: CanvasRenderingContext2D, w: number, h: number, b: Blob, t: number, canBlur: boolean) {
  const [r, g, bl] = b.rgb;
  if (canBlur) {
    const pts = outline(b, t, w, h);
    const maxR = Math.max(w, h);
    ctx.save();
    // 低分辨率画布上 blur 12~20px ≈ 屏幕上 50~80px 的柔边：轮廓形状看得清，交叠处又有水墨过渡
    ctx.filter = `blur(${Math.max(4, maxR * 0.045).toFixed(1)}px)`;
    ctx.fillStyle = `rgba(${r},${g},${bl},${b.alpha})`;
    tracePath(ctx, pts);
    ctx.fill();
    ctx.restore();
    return;
  }
  // 不支持 ctx.filter 的内核：同中心/同节奏的径向渐变椭圆，动态不丢、只是边缘更圆润
  const { cx, cy } = centerOf(b, w, h, t);
  const s = b.speed;
  const base = b.rad * Math.max(w, h);
  const rx = base * b.sx * (1 + 0.2 * Math.sin(t * 0.62 * s + b.phase));
  const ry = base * b.sy * (1 + 0.2 * Math.cos(t * 0.71 * s + b.phase));
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(rx, ry);
  const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  grad.addColorStop(0, `rgba(${r},${g},${bl},${b.alpha})`);
  grad.addColorStop(0.55, `rgba(${r},${g},${bl},${b.alpha * 0.6})`);
  grad.addColorStop(1, `rgba(${r},${g},${bl},0)`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function HomeAmbient() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const glowRef = useRef<HTMLSpanElement>(null);
  // 画布是否已真实画出第一帧：只有画出来了才把 CSS 兜底柔光隐掉
  const [live, setLive] = useState(false);
  // 登录页保留自己的星点 / 插画舞台，不叠这层动态背景
  const pathname = usePathname();
  const hidden = pathname === "/login" || (pathname?.startsWith("/login/") ?? false);

  useEffect(() => {
    if (hidden) return;
    // 每次重新挂载都先让 CSS 兜底顶住，首帧画出来后再切到画布
    setLive(false);
    const canvas = canvasRef.current;
    const glow = glowRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const canBlur = typeof ctx.filter === "string";

    let w = 2;
    let h = 2;
    const resize = () => {
      w = Math.max(2, Math.ceil(window.innerWidth * SCALE));
      h = Math.max(2, Math.ceil(window.innerHeight * SCALE));
      canvas.width = w;
      canvas.height = h;
    };
    resize();

    const t0 = performance.now();
    let raf = 0;
    let running = true;
    let lastPaintAt = 0;

    // 光晕：目标点（鼠标）与当前点（缓动跟随）
    let tx = window.innerWidth / 2;
    let ty = window.innerHeight * 0.32;
    let gx = tx;
    let gy = ty;
    let glowOn = false;
    let painted = false;

    const paint = (now: number) => {
      const t = (now - t0) / 1000;
      ctx.clearRect(0, 0, w, h);
      for (const b of BLOBS) drawBlob(ctx, w, h, b, t, canBlur);
      if (glow) {
        if (!reduce) {
          gx += (tx - gx) * 0.14;
          gy += (ty - gy) * 0.14;
        }
        glow.style.transform = `translate3d(${gx.toFixed(1)}px, ${gy.toFixed(1)}px, 0) translate(-50%, -50%)`;
        glow.style.opacity = glowOn ? "1" : "0";
      }
      if (!painted) {
        painted = true;
        setLive(true);
      }
    };

    // 画布绘制异常（极老内核 / 画布被策略禁掉等）：停下循环，保留 CSS 兜底柔光，不让异常冒到控制台
    const safePaint = (now: number) => {
      try {
        paint(now);
      } catch {
        running = false;
      }
    };

    const loop = (now: number) => {
      if (!running) return;
      // 限帧：距上一帧不足 FRAME_MS 时只挂下一帧不重绘
      if (now - lastPaintAt >= FRAME_MS) {
        lastPaintAt = now;
        safePaint(now);
      }
      if (!running) return;
      raf = window.requestAnimationFrame(loop);
    };

    const onResize = () => {
      resize();
      if (reduce) safePaint(performance.now());
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      tx = e.clientX;
      ty = e.clientY;
      glowOn = true;
      if (reduce) {
        gx = tx;
        gy = ty;
        safePaint(performance.now());
      }
    };
    const onLeave = () => {
      glowOn = false;
      if (reduce) safePaint(performance.now());
    };
    const onVisibility = () => {
      if (reduce) return;
      if (document.hidden) {
        running = false;
        window.cancelAnimationFrame(raf);
      } else if (!running) {
        running = true;
        raf = window.requestAnimationFrame(loop);
      }
    };

    window.addEventListener("resize", onResize);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("mouseleave", onLeave);
    document.addEventListener("visibilitychange", onVisibility);

    if (reduce) {
      safePaint(performance.now());
    } else {
      raf = window.requestAnimationFrame(loop);
    }

    return () => {
      running = false;
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("mouseleave", onLeave);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [hidden]);

  if (hidden) return null;

  // 首页用原饱和度；其它板块整层再浅一档（见 globals.css .home-ambient--soft）
  const soft = pathname !== "/";

  return (
    <div className={`home-ambient${soft ? " home-ambient--soft" : ""}${live ? " home-ambient--live" : ""}`} aria-hidden="true" data-home-ambient>
      <canvas ref={canvasRef} className="home-ambient-canvas" />
      {/* 光晕放在同一背景层（容器 z-index:-1，在纸底之上、正文之前）：永远在卡片/文字下面，
          只染背景纸底，不会盖在组件上压出阴影；饱和金黄 multiply 让纸底略深一点、偏暖不透灰。 */}
      <span ref={glowRef} className="home-ambient-glow" aria-hidden="true" />
    </div>
  );
}
