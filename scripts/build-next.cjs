#!/usr/bin/env node
/**
 * 跑 `next build`，并把产物目录钉成与 server.cjs / pack-bundle 一致的目录。
 *
 * 为什么要有这层包装：
 *   next.config.ts 的 distDir 读 `NEXT_DIST_DIR`，读不到就退回 `.next`；
 *   而 build-stamp.cjs 的 distDir() 默认给 `prod-artifacts`。
 *   两边不一致时，`next build` 把产物写进 `.next`，
 *   紧接着 pack-bundle.cjs 去 `prod-artifacts/BUILD_ID` 找不到就退 1 ——
 *   `npm run build` 变成「编译成功、打包失败」，而且看不出原因。
 *
 *   直接写 `NEXT_DIST_DIR=prod-artifacts next build` 也不行：
 *   那套前置赋值在 Windows 的 cmd 下不生效（本项目开发机是 Windows）。
 *   所以统一在这里用 env 传给子进程，跨平台一致。
 *
 * 用法：node scripts/build-next.cjs （由 npm run build 调用）
 */
const { execFileSync } = require("node:child_process");
const { distDir } = require("./build-stamp.cjs");

const DIST = distDir();
console.log(`[build] 产物目录：${DIST}`);

execFileSync("next", ["build"], {
  stdio: "inherit",
  env: { ...process.env, NEXT_DIST_DIR: DIST },
  // Windows 下 next 是 .cmd，必须过 shell 才能解析；Linux 走 shell 也无害
  shell: true,
});