#!/usr/bin/env node
/**
 * 把 prod-artifacts 打成随包产物 app-bundle.tar.gz。
 *
 * 为什么必须有这个脚本：
 *   server.cjs 的 restoreBundle() 解压后要比对 BUILD_STAMP，
 *   不一致就直接判「随包产物与当前源码不一致，忽略」并现场 next build。
 *   而包里的 BUILD_STAMP 是打包那一刻的指纹 —— 只要之后改过任何源码
 *   却没有重新打包，冷启动就必然白编 25~55 秒（部署机上实测 72 秒）。
 *   这个脚本把「写指纹 + 打包」绑成一件事，杜绝指纹与包脱钩。
 *
 * 排除 cache：那是 Next 的编译缓存，343MB，运行时用不到。
 * 带上它包会从 3MB 涨到 40MB+，上传与解压都变慢，得不偿失。
 *
 * 用法：node scripts/pack-bundle.cjs
 */
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { sourceHash, writeStamp, readStamp, distDir } = require("./build-stamp.cjs");

const ROOT = process.cwd();
const DIST = distDir();
const BUNDLE = "app-bundle.tar.gz";

function main() {
  const distPath = path.join(ROOT, DIST);
  if (!fs.existsSync(path.join(distPath, "BUILD_ID"))) {
    console.error(`[pack] ${DIST}/BUILD_ID 不存在，先跑 next build`);
    process.exit(1);
  }

  // 1) 指纹以当前源码为准，覆盖产物里的旧值
  const fp = sourceHash();
  const saved = writeStamp(fp);
  if (readStamp() !== fp) {
    console.error(`[pack] 指纹写入失败：${saved}`);
    process.exit(1);
  }
  console.log(`[pack] 指纹 ${fp} 已写入 ${DIST}/BUILD_STAMP`);

  // 2) 先删旧包再打：tar 是追加式覆盖，旧包里的多余条目会残留
  const bundlePath = path.join(ROOT, BUNDLE);
  if (fs.existsSync(bundlePath)) fs.unlinkSync(bundlePath);

  // 3) 打包。--exclude 用相对 DIST 的路径写法，tar 会匹配包内路径
  execFileSync(
    "tar",
    [
      "-czf",
      BUNDLE,
      `--exclude=${DIST}/cache`,
      `--exclude=${DIST}/trace`,
      DIST,
    ],
    { cwd: ROOT, stdio: "inherit" }
  );

  const size = fs.statSync(bundlePath).size;
  console.log(`[pack] ${BUNDLE} 已生成：${(size / 1024 / 1024).toFixed(2)} MB`);
}

main();