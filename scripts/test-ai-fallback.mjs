/**
 * 多模型降级纯逻辑单测（npm run test:ai-fallback）。
 * 只打配置解析与事件队列，不发真实请求。
 */
import {
  aiConfig,
  fallbackConfig,
  consumeFallbackEvents,
} from "../src/lib/ai.ts";

let failed = 0;
function check(name, cond, detail) {
  if (cond) {
    console.log(`PASS  ${name}`);
  } else {
    failed += 1;
    console.error(`FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

/** 环境快照：跑完还原，避免污染同进程其它测试 */
const ENV_KEYS = [
  "AI_PROVIDER",
  "AI_API_KEY",
  "AI_BASE_URL",
  "AI_MODEL",
  "AI_FALLBACK_API_KEY",
  "AI_FALLBACK_PROVIDER",
  "AI_FALLBACK_MODEL",
  "AI_FALLBACK_BASE_URL",
];
const saved = {};
for (const k of ENV_KEYS) saved[k] = process.env[k];
function restore() {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
}

try {
  /* ---- 无备援 key：fallbackConfig 为 null ---- */
  delete process.env.AI_FALLBACK_API_KEY;
  check("fallback null without key", fallbackConfig() === null);

  /* ---- 有备援 key：解析出完整配置 ---- */
  process.env.AI_FALLBACK_API_KEY = "sk-fb-test";
  process.env.AI_FALLBACK_PROVIDER = "deepseek";
  process.env.AI_FALLBACK_MODEL = "deepseek-chat";
  process.env.AI_FALLBACK_BASE_URL = "https://api.deepseek.com/v1";
  const fb = fallbackConfig();
  check("fallback enabled with key", fb !== null && fb.enabled === true);
  check("fallback provider", fb?.provider === "deepseek", `got ${fb?.provider}`);
  check("fallback model", fb?.model === "deepseek-chat");
  check("fallback baseUrl", fb?.baseUrl === "https://api.deepseek.com/v1");
  check("fallback apiKey kept", fb?.apiKey === "sk-fb-test");

  /* ---- 未知 provider 落 deepseek 预设 ---- */
  process.env.AI_FALLBACK_PROVIDER = "nonexistent";
  delete process.env.AI_FALLBACK_MODEL;
  delete process.env.AI_FALLBACK_BASE_URL;
  const fb2 = fallbackConfig();
  check("unknown provider falls to deepseek preset", fb2?.provider === "nonexistent");
  check(
    "unknown provider uses deepseek preset base",
    fb2?.baseUrl === "https://api.deepseek.com/v1",
    `got ${fb2?.baseUrl}`,
  );

  /* ---- 主配置解析不受备援影响 ---- */
  process.env.AI_API_KEY = "sk-main";
  process.env.AI_PROVIDER = "zhipu";
  const main = aiConfig();
  check("main config enabled", main.enabled === true);
  check("main provider zhipu", main.provider === "zhipu");
  check("main key not fallback", main.apiKey === "sk-main");

  /* ---- 事件队列：消费即清空 ---- */
  const drained1 = consumeFallbackEvents();
  check("events start drained", Array.isArray(drained1));
  const drained2 = consumeFallbackEvents();
  check("events empty after drain", drained2.length === 0);
} finally {
  restore();
}

console.log(failed === 0 ? "ai-fallback: all pass" : `ai-fallback: ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
