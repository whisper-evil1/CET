/**
 * 前端回归防护（npm run check:frontend）。
 *
 * 2026-12-26 前端加分项落地后，把「拆样式 / 压字体 / 懒加载 / token 统一」
 * 的成果固化成可自动失败的检查，防合并回退：
 *
 *   1. globals.css 必须保持薄入口 —— 剥掉注释后只剩 @import；
 *   2. @font-face 必须 woff2 优先（每条 src 第一个 url 是 .woff2）；
 *   3. 字体预算 —— public/fonts/*.woff2 合计 ≤ 120KB（当前约 60KB）；
 *   4. 懒加载隔离 —— 宠物（糯米）/ 图表（能力雷达）实现不得进 layout 主 chunk，
 *      且必须各自存在异步 chunk（防止被 webpack 又合并回主包）；
 *   5. 十六进制字面量预算 —— 令牌定义/信号色允许清单之外，
 *      src 内 hex 总数不得超过基线预算（当前 946，上限 1000）；
 *   6. tokens.css 完整性 —— 语义色与字体令牌必须齐（防拆分时误删）。
 *
 * 构建产物目录读 NEXT_DIST_DIR（默认 .next），与 next.config.ts 一致。
 * 4/5 依赖构建产物：若目录缺失，脚本会明确报错而不是静默跳过。
 */

import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const DIST = process.env.NEXT_DIST_DIR?.trim() || ".next";
const HEX_ALLOWLIST = new Set([
  "src/app/styles/tokens.css", // 令牌定义处，色值本体就是十六进制
  "src/components/charts/student-data-css.ts", // 仪表信号色（teal/blue/amber…），有意独立于纸感色板
  "src/components/admin-analytics-theme.tsx", // 管理端白天主题，独立主题板（dark 版已退役）
]);
const HEX_BUDGET = 1000; // 基线 946（2026-12-26）；只防增长，不追历史存量
const WOFF2_BUDGET_BYTES = 120 * 1024;

let failed = 0;
const ok = (msg) => console.log(`  ✓ ${msg}`);
const bad = (msg) => {
  failed += 1;
  console.error(`  ✗ ${msg}`);
};

/** 剥掉 /* *\/ 注释后的文本（保留字符串里的内容足够本检查用）。 */
function stripCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

console.log("check:frontend —— 样式 / 字体 / 懒加载 / token 回归防护");
console.log(`  构建产物目录: ${DIST}`);

/* ---------- 1. globals.css 薄入口 ---------- */
{
  const p = path.join(ROOT, "src/app/globals.css");
  const raw = fs.readFileSync(p, "utf-8");
  const body = stripCssComments(raw)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const illegal = body.filter((l) => !l.startsWith("@import"));
  if (illegal.length === 0 && body.length >= 8) {
    ok(`globals.css 为纯入口（${body.length} 条 @import，无散落规则）`);
  } else if (illegal.length > 0) {
    bad(`globals.css 出现非 @import 内容: ${illegal[0].slice(0, 60)}`);
  } else {
    bad(`globals.css @import 过少（${body.length}）—— 拆分文件可能丢失`);
  }
}

/* ---------- 2. @font-face woff2 优先 ---------- */
{
  const p = path.join(ROOT, "src/app/styles/fonts.css");
  const css = fs.readFileSync(p, "utf-8");
  const srcBlocks = [...css.matchAll(/src:\s*([\s\S]*?);/g)].map((m) => m[1]);
  // 只认行首的规则声明，注释里提到「@font-face」不算
  const faces = (css.match(/^\s*@font-face\b/gm) || []).length;
  let badBlocks = 0;
  for (const block of srcBlocks) {
    const first = block.match(/url\(["']?([^"')]+)/);
    if (!first || !first[1].endsWith(".woff2")) badBlocks += 1;
  }
  if (faces === 0) {
    bad("styles/fonts.css 没有 @font-face —— 字体来源丢失");
  } else if (badBlocks === 0 && srcBlocks.length === faces) {
    ok(`@font-face ${faces} 条，全部 woff2 优先、ttf 兜底`);
  } else {
    bad(`@font-face src 顺序不合规（非 woff2 优先的 ${badBlocks} 条 / src 块 ${srcBlocks.length} vs face ${faces}）`);
  }
  // 组件侧不得再私写 @font-face
  const offenders = [];
  for (const f of walk(path.join(ROOT, "src"))) {
    if (!/\.(ts|tsx|css)$/.test(f)) continue;
    const rel = path.relative(ROOT, f).replace(/\\/g, "/");
    if (rel === "src/app/styles/fonts.css") continue;
    const t = fs.readFileSync(f, "utf-8");
    if (/^\s*@font-face\b/m.test(t)) offenders.push(rel);
  }
  if (offenders.length === 0) {
    ok("无组件私写 @font-face（唯一来源 styles/fonts.css）");
  } else {
    bad(`以下文件私写 @font-face: ${offenders.join(", ")}`);
  }
}

/* ---------- 3. 字体体积预算 ---------- */
{
  const dir = path.join(ROOT, "public/fonts");
  const files = walk(dir).filter((f) => f.endsWith(".woff2"));
  const total = files.reduce((n, f) => n + fs.statSync(f).size, 0);
  if (files.length === 0) {
    bad("public/fonts 下没有 woff2 —— 压缩产物丢失");
  } else if (total <= WOFF2_BUDGET_BYTES) {
    ok(
      `woff2 合计 ${(total / 1024).toFixed(1)}KB ≤ 预算 ${WOFF2_BUDGET_BYTES / 1024}KB（${files.length} 个文件）`,
    );
  } else {
    bad(`woff2 合计 ${(total / 1024).toFixed(1)}KB 超预算 ${WOFF2_BUDGET_BYTES / 1024}KB`);
  }
}

/* ---------- 4. 懒加载隔离（依赖构建产物） ---------- */
{
  const chunkDir = path.join(ROOT, DIST, "static/chunks");
  const chunks = walk(chunkDir).filter((f) => f.endsWith(".js"));
  if (chunks.length === 0) {
    bad(`未找到 ${DIST}/static/chunks —— 请先构建（npm run build / next build）再跑本检查`);
  } else {
    const layoutChunks = chunks.filter((f) => {
      const rel = path.relative(chunkDir, f).replace(/\\/g, "/");
      const base = path.basename(f);
      // app router 的 layout 编译产物：chunks/app/**/layout-<hash>.js
      return (
        rel.startsWith("app/") &&
        (base.startsWith("layout-") || base.startsWith("layout."))
      );
    });
    const scan = (marker) => {
      const hit = [];
      for (const f of chunks) {
        const t = fs.readFileSync(f, "utf-8");
        if (t.includes(marker)) hit.push({ f, size: fs.statSync(f).size });
      }
      return hit;
    };
    // 宠物实现体内有「糯米」对话文案；图表实现体内有「能力雷达」标题
    for (const [name, marker] of [
      ["宠物 PetAssistant", "糯米"],
      ["图表 insight-charts", "能力雷达"],
    ]) {
      const hit = scan(marker);
      if (hit.length === 0) {
        bad(`${name}：产物中找不到含「${marker}」的 chunk —— 拆分失效或文案变更`);
        continue;
      }
      const leaked = hit.filter((h) => layoutChunks.includes(h.f));
      const total = hit.reduce((n, h) => n + h.size, 0);
      if (leaked.length > 0) {
        bad(`${name} 泄漏进 layout 主 chunk: ${leaked.map((h) => path.basename(h.f)).join(", ")}`);
      } else if (total > 200 * 1024) {
        bad(`${name} 合并 chunk 过大 ${(total / 1024).toFixed(0)}KB —— 可能被并回主包`);
      } else {
        ok(
          `${name} 隔离正常（${hit.length} 个异步 chunk，合计 ${(total / 1024).toFixed(1)}KB，未进 layout 主包）`,
        );
      }
    }
  }
}

/* ---------- 5. 十六进制字面量预算 ---------- */
{
  let total = 0;
  const perFile = [];
  for (const f of walk(path.join(ROOT, "src"))) {
    if (!/\.(ts|tsx|css)$/.test(f)) continue;
    const rel = path.relative(ROOT, f).replace(/\\/g, "/");
    if (HEX_ALLOWLIST.has(rel)) continue;
    const t = fs.readFileSync(f, "utf-8");
    const n = (t.match(/#[0-9a-fA-F]{3,8}\b/g) || []).length;
    if (n > 0) {
      total += n;
      perFile.push([rel, n]);
    }
  }
  if (total <= HEX_BUDGET) {
    ok(`十六进制字面量 ${total} 处 ≤ 预算 ${HEX_BUDGET}（允许清单 ${HEX_ALLOWLIST.size} 个文件外）`);
  } else {
    bad(`十六进制字面量 ${total} 处超预算 ${HEX_BUDGET} —— 新样式请用 var(--color-*) 语义令牌`);
    perFile
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .forEach(([f, n]) => console.error(`      ${n}  ${f}`));
  }
}

/* ---------- 6. tokens.css 完整性 ---------- */
{
  const css = fs.readFileSync(
    path.join(ROOT, "src/app/styles/tokens.css"),
    "utf-8",
  );
  const required = [
    "--color-paper",
    "--color-paper-deep",
    "--color-ink",
    "--color-accent",
    "--color-correct",
    "--color-line",
    "--font-num",
    "--font-sans",
  ];
  const missing = required.filter((k) => !css.includes(k));
  if (missing.length === 0) {
    ok(`tokens.css 语义令牌齐（${required.length} 个关键项在位）`);
  } else {
    bad(`tokens.css 缺少令牌: ${missing.join(", ")}`);
  }
}

console.log(failed === 0 ? "check:frontend 全部通过" : `check:frontend 失败 ${failed} 项`);
process.exit(failed === 0 ? 0 : 1);
