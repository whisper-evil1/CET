/**
 * 站内跑一份平台数据分析报告并落库（给 /admin/analytics 页面展示）。
 * 用法：npx tsx scripts/run-platform-report.ts
 */
import { runPlatformAgent } from "../src/lib/platform-agent";

async function main() {
  const result = await runPlatformAgent(30);
  console.log("reportId:", result.reportId);
  console.log("mode:", result.mode, "model:", result.model);
  console.log("headline:", result.report?.headline?.slice(0, 100));
  console.log(
    "signals:",
    result.signals?.length ?? 0,
    "decisions:",
    result.report?.decisions?.length ?? 0,
    "actions:",
    result.report?.actions?.length ?? 0,
  );
  console.log("thinData:", result.snapshot?.thinData);
  console.log("users:", JSON.stringify(result.snapshot?.users));
  console.log("answers:", JSON.stringify(result.snapshot?.answers));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
