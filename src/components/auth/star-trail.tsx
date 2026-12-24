"use client";

import { useEffect, useState, type CSSProperties } from "react";

/**
 * 登录页全屏氛围层：红褐色小星星闪烁 + 定时/双击划过流星。
 *
 * 取舍：
 *  - 只在登录页使用；首页不再铺星点背景（用户反馈首页要素净）。
 *  - 指针划过不再绘制拖尾（去掉透明 canvas 与 pointermove 监听），
 *    减少常驻绘制开销，鼠标也更跟手。
 *  - 星星用 DOM 小元素（80 颗），纯 CSS 动画，SSR/客户端共用同一个确定性
 *    随机种子，避免水合不一致。
 *  - 双击任意位置划过 1–2 颗流星；prefers-reduced-motion 下只留静态星点。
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

export function StarTrail() {
  const [stars, setStars] = useState<Star[]>(buildStars);
  const [shooting, setShooting] = useState<Shooting[]>([]);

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
    </>
  );
}
