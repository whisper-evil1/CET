"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

/**
 * 管理后台明暗背景切换按钮（客户端孤岛）。
 *
 * - 默认暗色：html 不带 data-an-theme 即暗色；点按切到浅色并写 localStorage["an-theme"]。
 * - 与 AnalyticsThemeLayer 的 THEME_BOOT 配套：BOOT 在解析期恢复偏好，这里只负责切换。
 */
const KEY = "an-theme";

export function AdminThemeToggle() {
  const [theme, setTheme] = useState<"dark" | "light">("dark");

  useEffect(() => {
    try {
      if (localStorage.getItem(KEY) === "light") setTheme("light");
    } catch {
      /* 隐私模式等场景拿不到 storage，保持默认暗色 */
    }
  }, []);

  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {
      /* ignore */
    }
    if (next === "light") {
      document.documentElement.setAttribute("data-an-theme", "light");
    } else {
      document.documentElement.removeAttribute("data-an-theme");
    }
  };

  return (
    <button
      type="button"
      className="an-chip asbtn"
      onClick={toggle}
      title={theme === "dark" ? "切换到浅色背景" : "切换到暗色背景"}
      aria-label={theme === "dark" ? "切换到浅色背景" : "切换到暗色背景"}
    >
      {theme === "dark" ? (
        <Sun size={13} strokeWidth={1.7} aria-hidden="true" />
      ) : (
        <Moon size={13} strokeWidth={1.7} aria-hidden="true" />
      )}
      {theme === "dark" ? "浅色" : "暗色"}
    </button>
  );
}
