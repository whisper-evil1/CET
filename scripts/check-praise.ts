/**
 * 鼓励语阶梯的自检（纯函数，无 DOM 依赖）。
 *
 * 跑法：npx tsx scripts/check-praise.ts
 * 退出码非 0 即失败，可接进 CI。
 */
import { praiseFor, praiseGap, PRAISE_MAX_AT, PRAISE_LINES } from "../src/lib/praise";

let failed = 0;

function check(name: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) {
    failed += 1;
    console.error(`✗ ${name}\n  期望 ${JSON.stringify(expected)}\n  实际 ${JSON.stringify(actual)}`);
  } else {
    console.log(`✓ ${name}`);
  }
}

// 答错 / 未作答：没有鼓励
check("0 连无鼓励", praiseFor(0), null);
check("负数无鼓励", praiseFor(-3), null);
check("NaN 无鼓励", praiseFor(Number.NaN), null);

// 逐级上升的锚点
check("1 连 Nice", praiseFor(1)?.text, "Nice!");
check("2 连 Great", praiseFor(2)?.text, "Great!");
check("3 连 Great job", praiseFor(3)?.text, "Great job!");
check("4 连 Well done", praiseFor(4)?.text, "Well done!");
check("5 连 On fire", praiseFor(5)?.text, "On fire!");
check("8 连 Unstoppable", praiseFor(8)?.text, "Unstoppable!");
check("12 连 Legendary", praiseFor(12)?.text, "Legendary!");
check("超过最高档保持最高档", praiseFor(99), praiseFor(PRAISE_MAX_AT));

// 阶梯必须单调：tier 不下降，且文案在升档点一定变化
let lastTier = 0;
let lastText = "";
let lastAt = 0;
for (let streak = 1; streak <= 30; streak += 1) {
  const p = praiseFor(streak)!;
  if (!p || !p.text || !p.say) {
    failed += 1;
    console.error(`✗ ${streak} 连返回空文案`);
  }
  if (p.tier < lastTier) {
    failed += 1;
    console.error(`✗ ${streak} 连档位回退：${lastTier} → ${p.tier}`);
  }
  if (p.tier > lastTier) {
    lastAt = streak;
    if (p.text === lastText) {
      failed += 1;
      console.error(`✗ ${streak} 连升档但文案未变：${p.text}`);
    }
  }
  lastTier = p.tier;
  lastText = p.text;
}
console.log(`✓ 1~30 连文案非空且档位单调（最后升档于 ${lastAt} 连）`);

// 画面文案与语音必须是同一句的语义（避免「写 Great、念 Nice」）
for (let streak = 1; streak <= 30; streak += 1) {
  const p = praiseFor(streak)!;
  const said = p.say.toLowerCase().replace(/[^a-z]/g, "");
  const shown = p.text.toLowerCase().replace(/[^a-z]/g, "");
  if (!said.includes(shown)) {
    failed += 1;
    console.error(`✗ ${streak} 连图文不一致：显示 "${p.text}"，念 "${p.say}"`);
  }
}
console.log("✓ 1~30 连音画文案一致");

// 预取清单：页面挂载时按这份清单下载音频，漏一条就有一条鼓励念不出声
check("预取清单条数", PRAISE_LINES.length, 9);
check("预取清单无空项", PRAISE_LINES.every((line) => line.trim().length > 0), true);
check("预取清单无重复", new Set(PRAISE_LINES).size, PRAISE_LINES.length);
check(
  "预取清单覆盖每一档",
  Array.from({ length: PRAISE_MAX_AT }, (_, i) => praiseFor(i + 1)!.say).every((say) =>
    PRAISE_LINES.includes(say),
  ),
  true,
);

// 还差几次升档
check("0 连差 1 次升级", praiseGap(0), 1);
check("1 连差 1 次升级", praiseGap(1), 1);
check("4 连差 1 次升级", praiseGap(4), 1);
check("5 连差 1 次升级", praiseGap(5), 1);
check("7 连差 1 次升级", praiseGap(7), 1);
check("9 连差 1 次升级", praiseGap(9), 1);
check("最高档不再升级", praiseGap(PRAISE_MAX_AT), 0);

if (failed > 0) {
  console.error(`\n${failed} 项未通过`);
  process.exit(1);
}
console.log("\n全部通过");
