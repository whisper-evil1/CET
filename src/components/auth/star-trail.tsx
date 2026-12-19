"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";

/**
 * 登录页全屏氛围层：红褐色小星星闪烁 + 指针划过的流星拖尾 + 定时/双击划过流星。
 *
 * 取舍：
 * 登录页（默认）与首页（variant="home"）共用：首页把整层压到内容之下作背景，
 * 另加一层低透明度星点浮在卡片上；登录页保持原来的「底星 + 玻璃卡上蒙星」。
 *  - 星星用 DOM 小元素（80 颗），纯 CSS 动画，SSR/客户端共用同一个确定性
 *    随机种子，避免水合不一致；不用 canvas 画整片星空，没必要。
 *  - 整层固定铺满视口：左栏露在纸底上，右栏压在液态玻璃卡下面，透过磨砂玻璃
 *    变成柔化的星斑（被蒙住一点的效果）。
 *  - 拖尾用一张透明 canvas：只有指针移动才产生轨迹点，空闲后 rAF 自动停止，
 *    不给登录页留常驻开销。
 *  - 双击任意位置划过 1–2 颗流星。
 *  - prefers-reduced-motion 下只留静态星点，不放流星。
 */

type Star = {
  /** 每次刷新换一个新 key，让节点重新挂载、播放淡入 */
  key: number;
  x: number;
  y: number;
  size: number;
  color: string;
  delay: number;
  duration: number;
  cross: boolean;
};

/** 确定性伪随机：同一个 seed 在服务端和浏览器生成同样的星图 */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 红褐色系为主，偶尔一颗暖琥珀做亮点 */
const STAR_COLORS = ["#b54834", "#c0654b", "#a03c2c", "#cf7d5f", "#b54834", "#d0955c"];

let starSeq = 0;

function makeStar(rnd: () => number, cross: boolean): Star {
  return {
    key: ++starSeq,
    // 百分比定位，窗口怎么变都跟着走
    x: 1 + rnd() * 98,
    y: 2 + rnd() * 96,
    size: cross ? 7 + rnd() * 5 : 1.5 + rnd() * 2,
    color: STAR_COLORS[Math.floor(rnd() * STAR_COLORS.length)],
    delay: -rnd() * 6,
    duration: 2.6 + rnd() * 3.4,
    cross,
  };
}

function buildStars(): Star[] {
  const rnd = mulberry32(20261217);
  const stars: Star[] = [];
  const COUNT = 80;
  for (let i = 0; i < COUNT; i++) {
    stars.push(makeStar(rnd, i % 7 === 0)); // 约 12 颗四角星，其余为小圆点
  }
  return stars;
}

type TrailPoint = { x: number; y: number; t: number; size: number };
type Spark = { x: number; y: number; vx: number; vy: number; age: number; life: number; r: number; c: string };

type Shooting = {
  key: number;
  x: number; // 起点百分比
  y: number;
  len: number;
  dx: number;
  dy: number;
  dur: number;
};

let shootSeq = 0;

const TRAIL_LIFE = 380; // 拖尾寿命 ms：短尾轻拖一下即可
const MAX_POINTS = 60;
const MAX_SPARKS = 80;

export function StarTrail({ variant = "login" }: { variant?: "login" | "home" }) {
  const [stars, setStars] = useState<Star[]>(buildStars);
  const [shooting, setShooting] = useState<Shooting[]>([]);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // 隔几秒划过一颗浅色流星 + 双击任意位置划过流星，纯 CSS 位移 + 渐隐，播完即移除
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let spawnTimer = 0;
    let alive = true;

    const launch = (big = false) => {
      if (!alive) return;
      const key = ++shootSeq;
      const angle = (24 + Math.random() * 14) * (Math.PI / 180);
      const dist = big ? Math.max(window.innerWidth * 0.42, 260) + Math.random() * 160 : 200 + Math.random() * 90;
      const life = big ? 900 + Math.random() * 380 : 1400 + Math.random() * 500;
      const startX = big ? -6 + Math.random() * 16 : 4 + Math.random() * 78;
      const startY = big ? Math.random() * 42 : Math.random() * 52;
      setShooting((prev) => [
        ...prev.slice(-3),
        {
          key,
          x: startX,
          y: startY,
          len: big ? 150 + Math.random() * 80 : 90 + Math.random() * 60,
          dx: Math.cos(angle) * dist,
          dy: Math.sin(angle) * dist,
          dur: life,
        },
      ]);
      window.setTimeout(() => {
        setShooting((prev) => prev.filter((m) => m.key !== key));
      }, life + 80);
    };

    const ambient = () => {
      launch(false);
      spawnTimer = window.setTimeout(ambient, 2100 + Math.random() * 2400);
    };
    spawnTimer = window.setTimeout(ambient, 1200);

    const onDblClick = () => {
      launch(true);
      if (Math.random() < 0.5) window.setTimeout(() => launch(true), 120);
    };
    window.addEventListener("dblclick", onDblClick);

    return () => {
      alive = false;
      window.clearTimeout(spawnTimer);
      window.removeEventListener("dblclick", onDblClick);
    };
  }, []);

  // 闪烁的星星每隔一会儿随机挪几颗到新位置：换 key 重新挂载，配合 authStarIn 淡入
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => {
      setStars((prev) => {
        const next = prev.slice();
        const n = 1 + Math.floor(Math.random() * 2);
        for (let k = 0; k < n; k++) {
          const idx = Math.floor(Math.random() * next.length);
          next[idx] = makeStar(Math.random, next[idx].cross);
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let w = 0;
    let h = 0;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    const points: TrailPoint[] = [];
    const sparks: Spark[] = [];
    let last: { x: number; y: number } | null = null;
    let raf = 0;

    const resize = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (w === 0 || h === 0) return;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const draw = (now: number) => {
      raf = 0;
      if (w === 0 || h === 0) return;

      ctx.clearRect(0, 0, w, h);

      // 丢掉过期的轨迹点
      while (points.length && now - points[0].t > TRAIL_LIFE) points.shift();

      // 拖尾：相邻点连线，越旧越细越淡
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1];
        const b = points[i];
        const age = now - b.t;
        const k = Math.max(0, 1 - age / TRAIL_LIFE);
        if (k <= 0) continue;
        // 极细分段也留一点线宽，避免长距离拖动时看起来断线
        const width = Math.max(0.6, b.size * (0.35 + k * 1.15));
        ctx.strokeStyle = `rgba(206, 124, 98, ${k * k * 0.55})`;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();

        // 外圈柔光：同一条轨迹再铺一层便宜的暖色晕
        if (k > 0.35) {
          ctx.strokeStyle = `rgba(233, 180, 146, ${k * 0.16})`;
          ctx.lineWidth = width * 3;
          ctx.stroke();
        }
      }

      // 流星头部：最新点上一个暖白到红褐的径向光点
      const head = points[points.length - 1];
      if (head) {
        const hk = Math.max(0, 1 - (now - head.t) / 180);
        if (hk > 0) {
          const g = ctx.createRadialGradient(head.x, head.y, 0, head.x, head.y, 13);
          g.addColorStop(0, `rgba(255, 246, 234, ${0.85 * hk})`);
          g.addColorStop(0.35, `rgba(250, 206, 172, ${0.4 * hk})`);
          g.addColorStop(1, "rgba(206, 124, 98, 0)");
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(head.x, head.y, 13, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 星屑：缓慢向下飘、渐隐
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.age += 16;
        if (s.age >= s.life) {
          sparks.splice(i, 1);
          continue;
        }
        const k = 1 - s.age / s.life;
        s.x += s.vx;
        s.y += s.vy;
        ctx.fillStyle = `rgba(${s.c}, ${k * 0.55})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r * (0.5 + k * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }

      if (points.length || sparks.length) schedule();
    };

    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(draw);
    };

    const onMove = (e: PointerEvent) => {
      if (w === 0 || h === 0) resize();
      if (w === 0 || h === 0) return;
      const x = e.clientX;
      const y = e.clientY;
      if (x < 0 || y < 0 || x > w || y > h) return;

      const now = performance.now();
      if (last) {
        const dist = Math.hypot(x - last.x, y - last.y);
        if (dist < 2.5) return;
        // 鼠标移得快时隔几像素补一个点，拖尾才连贯，不会变成一串孤立的点
        const steps = Math.min(10, Math.max(1, Math.round(dist / 9)));
        for (let i = 1; i <= steps; i++) {
          points.push({
            x: last.x + ((x - last.x) * i) / steps,
            y: last.y + ((y - last.y) * i) / steps,
            t: now,
            size: 1.1 + Math.random() * 1.5,
          });
        }
      } else {
        points.push({ x, y, t: now, size: 1.6 });
      }
      if (points.length > MAX_POINTS) points.splice(0, points.length - MAX_POINTS);

      // 星屑：偶尔一到两粒
      if (sparks.length < MAX_SPARKS && Math.random() < 0.55) {
        sparks.push({
          x: x + (Math.random() - 0.5) * 10,
          y: y + (Math.random() - 0.5) * 10,
          vx: (Math.random() - 0.5) * 0.55,
          vy: 0.18 + Math.random() * 0.5,
          age: 0,
          life: 420 + Math.random() * 520,
          r: 0.8 + Math.random() * 1.5,
          c: Math.random() < 0.3 ? "220, 164, 110" : "202, 126, 100",
        });
      }

      last = { x, y };
      schedule();
    };

    const onLeave = () => {
      last = null;
    };

    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);

    return () => {
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  const renderStars = () =>
    stars.map((s) => (
      <span
        key={s.key}
        className="auth-star"
        data-k={s.cross ? "cross" : "dot"}
        style={
          {
            left: `${s.x}%`,
            top: `${s.y}%`,
            "--sz": `${s.size}px`,
            "--c": s.color,
            "--dur": `${s.duration}s`,
            "--delay": `${s.delay}s`,
          } as CSSProperties
        }
      >
        <span className="auth-star-core" />
      </span>
    ));

  // 首页：整层背景压在内容之下（星点透过玻璃卡变成柔化星斑），另外点一层低透明度
  // 的星点浮在卡片上保持「看得见的闪烁」；流星与指针拖尾都留在背景层，不扫过正文。
  if (variant === "home") {
    return (
      <>
        <div className="home-stars" aria-hidden="true">
          <div className="auth-stars">{renderStars()}</div>
          <div className="auth-shoots">
            {shooting.map((m) => (
              <span
                key={m.key}
                className="auth-shoot"
                style={
                  {
                    left: `${m.x}%`,
                    top: `${m.y}%`,
                    width: `${m.len}px`,
                    "--tx": `${m.dx}px`,
                    "--ty": `${m.dy}px`,
                    "--sd": `${m.dur}ms`,
                  } as CSSProperties
                }
              />
            ))}
          </div>
          <canvas ref={canvasRef} className="auth-meteor" />
        </div>
        <div className="auth-stars home-stars-top" aria-hidden="true">
          {renderStars()}
        </div>
      </>
    );
  }

  return (
    <>
      <div className="auth-stars" aria-hidden="true">
        {renderStars()}
      </div>
      {/* 右栏液态玻璃卡上面的同一批星星：半透明压在玻璃上，呈现「被蒙住一点」的闪烁 */}
      <div className="auth-stars auth-stars-glass" aria-hidden="true">
        {renderStars()}
      </div>
      <div className="auth-shoots" aria-hidden="true">
        {shooting.map((m) => (
          <span
            key={m.key}
            className="auth-shoot"
            style={
              {
                left: `${m.x}%`,
                top: `${m.y}%`,
                width: `${m.len}px`,
                "--tx": `${m.dx}px`,
                "--ty": `${m.dy}px`,
                "--sd": `${m.dur}ms`,
              } as CSSProperties
            }
          />
        ))}
      </div>
      <canvas ref={canvasRef} className="auth-meteor" aria-hidden="true" />
    </>
  );
}
