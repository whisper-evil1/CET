"use client";

import { useEffect, useRef } from "react";

/**
 * 首页环境背景（纯装饰，pointer-events: none，不挡任何点击）。
 *
 * 1) 底层 canvas：6 团有机形状的浅暖色柔光（浅杏/浅粉/奶黄/浅桃/蜜金/米黄），每团由 10 个控制点的闭合曲线
 *    围成，半径受多条不同频率的正弦叠加驱动持续变形，位置按 10~25 秒周期漂移并带横向风摆，
 *    整幅画面像被风吹动的画布在流动；低分辨率作画再拉满全屏，每帧只是 6 次模糊填充，
 *    几乎不占 GPU（不支持 ctx.filter 的内核退化为同节奏的径向渐变椭圆）。
 *    深浅取两版中点：比「最浅那版」略深一档（颜色更暖、alpha 0.24~0.27），比上一版暖杏（alpha 0.25~0.30）浅一档。
 * 2) 暖黄光晕：跟着鼠标走（约 400px），和画布同处 .home-ambient 这一背景层（z-index:0，
 *    在正文/卡片之下，不会盖在组件上形成阴影）；饱和金黄 multiply 只轻压背景的绿蓝通道，
 *    纸底上是比背景略深一点的暖黄；缓动跟随，鼠标离开窗口淡出；触屏不显示。
 * 减少动态偏好时只画一帧静态柔光，不跑动画循环；标签页隐藏时停表。
 */

const SCALE = 0.25;
const MORPH_POINTS = 10;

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

/* 颜色 / alpha 均取「浅暖第一版」（[251,221,182]×0.30 等）与「最浅版」（[252,230,204]×0.24 等）两版中点 */
const BLOBS: Blob[] = [
  { rgb: [252, 226, 193], alpha: 0.27, baseX: 0.2, baseY: 0.26, ampX: 0.2, ampY: 0.16, rad: 0.42, sx: 1.2, sy: 0.82, speed: 1.2, phase: 0.3 },
  { rgb: [251, 220, 220], alpha: 0.235, baseX: 0.8, baseY: 0.2, ampX: 0.18, ampY: 0.18, rad: 0.36, sx: 0.9, sy: 1.12, speed: 1.0, phase: 1.7 },
  { rgb: [253, 238, 202], alpha: 0.27, baseX: 0.62, baseY: 0.72, ampX: 0.2, ampY: 0.15, rad: 0.44, sx: 1.18, sy: 0.8, speed: 0.9, phase: 3.1 },
  { rgb: [252, 225, 208], alpha: 0.235, baseX: 0.15, baseY: 0.82, ampX: 0.16, ampY: 0.12, rad: 0.35, sx: 1.05, sy: 0.9, speed: 1.15, phase: 4.4 },
  { rgb: [252, 229, 195], alpha: 0.235, baseX: 0.5, baseY: 0.05, ampX: 0.24, ampY: 0.07, rad: 0.34, sx: 1.35, sy: 0.72, speed: 1.4, phase: 5.6 },
  { rgb: [253, 242, 221], alpha: 0.25, baseX: 0.9, baseY: 0.68, ampX: 0.1, ampY: 0.18, rad: 0.31, sx: 0.92, sy: 1.14, speed: 1.5, phase: 2.4 },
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

  useEffect(() => {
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

    // 光晕：目标点（鼠标）与当前点（缓动跟随）
    let tx = window.innerWidth / 2;
    let ty = window.innerHeight * 0.32;
    let gx = tx;
    let gy = ty;
    let glowOn = false;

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
    <div className="home-ambient" aria-hidden="true" data-home-ambient>
      <canvas ref={canvasRef} className="home-ambient-canvas" />
      {/* 光晕放在同一背景层（容器 z-index:0，DOM 在 main 之前）：永远在卡片/文字下面，
          只染背景纸底，不会盖在组件上压出阴影；饱和金黄 multiply 让纸底略深一点、偏暖不透灰。 */}
      <span ref={glowRef} className="home-ambient-glow" aria-hidden="true" />
    </div>
  );
}
