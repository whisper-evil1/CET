"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { sharecodeFromUrl, persistSharecode, currentSharecode } from "@/lib/share-code";

/**
 * 分享码同步器（无 UI，纯副作用）。
 *
 * 挂在根 layout 里，做三件事：
 *   1. 首次访问带 ?sharecode=... 的链接时，把 sharecode 存到 sessionStorage
 *   2. 站内跳转后把 sharecode 写回地址栏 —— 这一条解决的是「地址栏链接发给别人是 403」：
 *      Link 跳转产生的 URL 不带参数，用户从地址栏复制出去，对方浏览器没有平台种下的
 *      __wb_rsc cookie，网关直接返回 403「链接不完整」。把参数补回地址栏后，
 *      复制出去的链接就是能用的。
 *   3. 监听 apiFetch 抛出的「平台 403 拦截」事件，跳回带 sharecode 的入口重新种 cookie
 *
 * 不渲染任何 DOM，只 return null。
 */
export function ShareCodeSync() {
  const pathname = usePathname();

  // 1 + 2：持久化，并把 sharecode 补回地址栏
  useEffect(() => {
    const fromUrl = sharecodeFromUrl();
    if (fromUrl) persistSharecode(fromUrl);

    const code = currentSharecode();
    if (!code) return;

    const url = new URL(window.location.href);
    if (url.searchParams.get("sharecode") === code) return;

    url.searchParams.set("sharecode", code);
    // replaceState 不产生历史记录、不触发路由，仅改地址栏
    window.history.replaceState(
      window.history.state,
      "",
      url.pathname + url.search + url.hash,
    );
  }, [pathname]);

  // 3：平台拦截后跳回入口
  useEffect(() => {
    const onPlatformBlock = () => {
      const code = currentSharecode();
      if (!code) {
        // 连 sessionStorage 里也没有，说明用户不是从分享链接进来的，
        // 这种情况没法自动恢复，停在原地让用户看到错误提示即可
        return;
      }
      const next = `${window.location.origin}/?sharecode=${encodeURIComponent(code)}`;
      // 用 replace 避免在历史栈里留下错误页，按返回键能回到来源站
      window.location.replace(next);
    };
    window.addEventListener("cet:platform-block", onPlatformBlock);

    return () => {
      window.removeEventListener("cet:platform-block", onPlatformBlock);
    };
  }, []);

  return null;
}
