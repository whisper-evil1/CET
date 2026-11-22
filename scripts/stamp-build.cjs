/**
 * 构建结束后落「源码指纹」，供启动器判断产物是否与源码一致。
 * 由 npm script build 自动调用，不需要手动跑。
 *
 * 为什么不用 build-meta.cjs：那套实现写的是 `DIST/.src-hash`，
 * 而 server.cjs 读的是 `BUILD_STAMP`，两个文件互不相认——
 * `npm run build` 写下的指纹等于白写，启动器照样判「不一致」再编一遍。
 * 现在统一走 build-stamp.cjs，一个算法、一个文件。
 */
const { sourceHash, writeStamp } = require("./build-stamp.cjs");

const fp = sourceHash();
const target = writeStamp(fp);
console.log(`[stamp-build] 已记录源码指纹 ${fp} → ${target}`);
