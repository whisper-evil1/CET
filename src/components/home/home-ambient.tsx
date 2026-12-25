"use client";

import { useEffect, useRef } from "react";

/**
 * 首页环境背景（纯装饰，pointer-events: none，不挡任何点击）。
 *
 * 1) 底层 canvas：几团很大的柔光，位置与椭圆长短轴由多条不同频率的正弦叠加驱动，
 *    像一块画布被风慢慢吹着、形状一直在变；只在 1/5 分辨率上作画再拉满全屏，
 *    每帧只是 5 个径向渐变，几乎不占 GPU。
 * 2) 独立一层的暖黄光晕：跟着鼠标走（比米白纸底略深一点点），缓动跟随，鼠标离开窗口淡出；
 *    压在内容之上用 multiply 混合，玻璃卡上也能看到；触屏设备不显示。
 * 减少动态偏好时只画一帧静态柔光，不跑动画循环；标签页隐藏时停表。
 */

const SCALE = 0.2;

type Blob = {
  rgb: [number, number, number];
  alpha: number;
  /** 基准位置（视口比例）与漂移幅度 */
  baseX: number;
  baseY: number;
  ampX: number;
  ampY: number;
  /** 半径（相对视口长边） */
  rad: number;
  speed: number;
  phase: number;
};

const BLOBS: Blob[] = [
  { rgb: [246, 205, 150], alpha: 0.5, baseX: 0.24, baseY: 0.3, ampX: 0.16, ampY: 0.12, rad: 0.52, speed: 1.0, phase: 0.3 },
  { rgb: [244, 196, 204], alpha: 0.44, baseX: 0.78, baseY: 0.22, ampX: 0.14, ampY: 0.14, rad: 0.48, speed: 0.8, phase: 1.7 },
  { rgb: [247, 228, 170], alpha: 0.5, baseX: 0.62, baseY: 0.72, ampX: 0.18, ampY: 0.12, rad: 0.55, speed: 0.6, phase: 3.1 },
  { rgb: [198, 217, 231], alpha: 0.38, baseX: 0.16, baseY: 0.82, ampX: 0.12, ampY: 0.1, rad: 0.45, speed: 0.7, phase: 4.4 },
  { rgb: [232, 210, 180], alpha: 0.32, baseX: 0.5, baseY: 0.05, ampX: 0.2, ampY: 0.06, rad: 0.4, speed: 0.5, phase: 5.6 },
];

function drawBlob(ctx: CanvasRenderingContext2D, w: number, h: number, b: Blob, t: number) {
  const maxR = Math.max(w, h);
  const sp = b.speed;
  // 位置：两条慢波 + 一条快一点的细波，路径不会循环得一眼看出来
  const cx = (b.baseX + Math.sin(t * 0.09 * sp + b.phase) * b.ampX + Math.sin(t * 0.21 * sp + b.phase * 2) * b.ampX * 0.35) * w;
  const cy = (b.baseY + Math.cos(t * 0.07 * sp + b.phase * 1.3) * b.ampY + Math.sin(t * 0.17 * sp + b.phase) * b.ampY * 0.35) * h;
  // 形状：长短轴各自呼吸 + 整体缓慢旋转，像布面被风推着改形状
  const rx = b.rad * maxR * (0.88 + 0.16 * Math.sin(t * 0.11 * sp + b.phase * 0.7));
  const ry = b.rad * maxR * (0.72 + 0.22 * Math.cos(t * 0.13 * sp + b.phase * 1.1));
  const rot = 0.5 * Math.sin(t * 0.05 * sp + b.phase);
  const [r, g, bl] = b.rgb;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  ctx.scale(rx, ry);
  const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  grad.addColorStop(0, `rgba(${r},${g},${bl},${b.alpha})`);
  grad.addColorStop(0.5, `rgba(${r},${g},${bl},${b.alpha * 0.55})`);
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

  useEffect(() => {
    const canvas = canvasRef.current;
    const glow = glowRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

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

    // 光晕：目标点（鼠标）与当前点（缓动跟随）
    let tx = window.innerWidth / 2;
    let ty = window.innerHeight * 0.32;
    let gx = tx;
    let gy = ty;
    let glowOn = false;

    const paint = (now: number) => {
      const t = (now - t0) / 1000;
      ctx.clearRect(0, 0, w, h);
      for (const b of BLOBS) drawBlob(ctx, w, h, b, t);
      if (glow) {
        if (!reduce) {
          gx += (tx - gx) * 0.12;
          gy += (ty - gy) * 0.12;
        }
        glow.style.transform = `translate3d(${gx.toFixed(1)}px, ${gy.toFixed(1)}px, 0) translate(-50%, -50%)`;
        glow.style.opacity = glowOn ? "1" : "0";
      }
    };

    const loop = (now: number) => {
      if (!running) return;
      paint(now);
      raf = window.requestAnimationFrame(loop);
    };

    const onResize = () => {
      resize();
      if (reduce) paint(performance.now());
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      tx = e.clientX;
      ty = e.clientY;
      glowOn = true;
      if (reduce) {
        gx = tx;
        gy = ty;
        paint(performance.now());
      }
    };
    const onLeave = () => {
      glowOn = false;
      if (reduce) paint(performance.now());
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
      paint(performance.now());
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
  }, []);

  return (
    <>
      <div className="home-ambient" aria-hidden="true" data-home-ambient>
        <canvas ref={canvasRef} className="home-ambient-canvas" />
      </div>
      {/* 光晕单独一层（z-index 5）：压在内容之上、页头之下，用 multiply 只把底色与卡片压暖一点，
          指针事件穿透，文字对比几乎不变；这样鼠标移到玻璃卡上也能看到光晕跟着走。 */}
      <span ref={glowRef} className="home-ambient-glow" aria-hidden="true" />
    </>
  );
}
