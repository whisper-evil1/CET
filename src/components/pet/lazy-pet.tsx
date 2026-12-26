"use client";

/**
 * 宠物伙伴的动态加载边界。
 *
 * PetAssistant 挂在 RootLayout 上、每页都拉，内部还有对话状态与动画；
 * 用 next/dynamic 拆成独立 chunk，首屏 JS 不再背这份 1100+ 行组件。
 * ssr:false —— 它是纯客户端挂件，服务端渲出来只会多一次空壳 hydration。
 *
 * 2026-12-26 加两层延迟：
 *   1. 空闲挂载 —— requestIdleCallback（2s 超时兜底）后才渲染，
 *      首屏主线程让给正文排版与首交互，宠物 chunk 不与关键路径抢带宽；
 *   2. dynamic loading 返回 null —— chunk 到达前不占位、不遮挡正文。
 */

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

const PetAssistantChunk = dynamic(
  () => import("./pet-assistant").then((m) => m.PetAssistant),
  {
    ssr: false,
    // 首屏不占位：宠物球晚到半拍不遮挡正文
    loading: () => null,
  },
);

/** 空闲后再挂载的宠物壳。API 与旧 LazyPetAssistant 一致（layout 直接当组件用）。 */
export function LazyPetAssistant() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const w = window as unknown as {
      requestIdleCallback?: (
        cb: () => void,
        opts?: { timeout: number },
      ) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === "function") {
      const id = w.requestIdleCallback(() => setReady(true), { timeout: 2000 });
      return () => w.cancelIdleCallback?.(id);
    }
    // 老内核没有 requestIdleCallback：退化成 300ms 后挂载，同样避开首帧
    const t = window.setTimeout(() => setReady(true), 300);
    return () => window.clearTimeout(t);
  }, []);

  if (!ready) return null;
  return <PetAssistantChunk />;
}
