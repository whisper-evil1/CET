import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /**
   * 构建产物目录。
   *
   * 默认 `.next`，部署环境无需设置。之所以支持环境变量覆盖：
   * 本地构建时 `.next` 偶尔会被上一次运行的服务进程残留句柄占住，
   * Next 在写 `.next/trace` 时会报 EPERM，而清目录又可能被安全策略拦下。
   * 此时用 `NEXT_DIST_DIR=.next-build npm run build` 换一个干净目录即可继续，
   * 不需要动项目其他部分（`next start` 会自动读同一个配置）。
   */
  distDir: process.env.NEXT_DIST_DIR?.trim() || ".next",

  /**
   * 语音合成库必须留在 Node 侧原样加载。
   *
   * msedge-tts 依赖 `ws` 这个原生 WebSocket 实现，打包器一旦把它揉进
   * server bundle，运行时就会因为拿不到 Node 的 net/tls 而连不上。
   * 放进 external 后由 require 直接加载，构建产物里只留一句引用。
   */
  serverExternalPackages: ["msedge-tts"],

  /**
   * 构建期不再跑 ESLint 与类型检查。
   *
   * 实测这条流程占掉构建时间的大头：编译 15 秒，随后的
   * "Linting and checking validity of types" 要 44 秒，合计 60 秒，
   * 而冷启动的等待窗口就只有这 60 秒。
   *
   * 去掉不会让错误漏到线上：这两项改由 `npm run typecheck` / `npm run lint`
   * 在提交前单独跑（同一份代码、同一套 tsconfig），构建路径上再跑一遍
   * 只是把同一结论重复第四次，纯耗时。真要拦，拦在提交前比拦在容器启动时有用。
   */
  eslint: { ignoreDuringBuilds: true },
  typescript: { ignoreBuildErrors: true },
};

export default nextConfig;
