/**
 * 逐日正确率纯函数单测（不连数据库、不起服务）：node _test_daily_accuracy.mjs
 * 覆盖：UTC+8 日界切分、无作答为 null、窗口过滤与排序、isToday、weekday、days 参数归一化、柱高映射。
 */
import assert from "node:assert/strict";
import {
  barHeightPx,
  buildDailyAccuracy,
  dayKeyOf,
  normalizeDays,
  TZ_OFFSET_MINUTES,
  weekdayOfDayKey,
  windowStartMs,
} from "./src/lib/daily-accuracy.ts";

let pass = 0;
const t = (name, fn) => {
  try {
    fn();
    pass++;
    console.log("PASS", name);
  } catch (e) {
    console.log("FAIL", name, e.message);
    process.exitCode = 1;
  }
};
const at = (iso) => new Date(iso);

t("时区常量为 +480 分钟", () => assert.equal(TZ_OFFSET_MINUTES, 480));

t("日界按 UTC+8：北京时间 00:30 算今天，23:30 算前一天", () => {
  const now = at("2026-12-23T16:30:00.000Z"); // 北京 2026-12-24 00:30
  assert.equal(dayKeyOf(now.getTime()), "2026-12-24");
  const late = at("2026-12-23T15:30:00.000Z"); // 北京 2026-12-23 23:30
  assert.equal(dayKeyOf(late.getTime()), "2026-12-23");
});

t("weekday：2026-12-24 是周四(4)，2026-12-27 是周日(0)", () => {
  assert.equal(weekdayOfDayKey("2026-12-24"), 4);
  assert.equal(weekdayOfDayKey("2026-12-27"), 0);
});

t("窗口起点 = 6 天前北京 00:00（UTC 前一天 16:00）", () => {
  const now = at("2026-12-24T10:00:00.000+08:00");
  assert.equal(new Date(windowStartMs(now, 7)).toISOString(), "2026-12-17T16:00:00.000Z");
});

t("buildDailyAccuracy：逐日正确率、无作答为 null、窗口外忽略、升序、isToday 只在最后一天", () => {
  const now = at("2026-12-24T20:52:00.000+08:00");
  const rows = [
    // 窗口外（12-17 北京 23:59）应被忽略
    { isCorrect: true, createdAt: at("2026-12-17T23:59:00.000+08:00") },
    // 12-18：2 题 1 对 → 50
    { isCorrect: true, createdAt: at("2026-12-18T00:00:00.000+08:00") },
    { isCorrect: false, createdAt: at("2026-12-18T09:00:00.000+08:00") },
    // 12-20：5 题 4 对 → 80
    { isCorrect: true, createdAt: at("2026-12-20T08:00:00.000+08:00") },
    { isCorrect: true, createdAt: at("2026-12-20T09:00:00.000+08:00") },
    { isCorrect: true, createdAt: at("2026-12-20T10:00:00.000+08:00") },
    { isCorrect: true, createdAt: at("2026-12-20T11:00:00.000+08:00") },
    { isCorrect: false, createdAt: at("2026-12-20T12:00:00.000+08:00") },
    // 今天 12-24：3 题 2 对 → 67（UTC 仍是 12-23，验证没按 UTC 切日）
    { isCorrect: true, createdAt: at("2026-12-24T00:10:00.000+08:00") },
    { isCorrect: true, createdAt: at("2026-12-24T08:00:00.000+08:00") },
    { isCorrect: false, createdAt: at("2026-12-24T20:00:00.000+08:00") },
  ];
  const s = buildDailyAccuracy(rows, { days: 7, now });
  assert.equal(s.days.length, 7);
  assert.deepEqual(
    s.days.map((d) => d.date),
    ["2026-12-18", "2026-12-19", "2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24"],
  );
  assert.deepEqual(
    s.days.map((d) => d.accuracy),
    [50, null, 80, null, null, null, 67],
  );
  assert.deepEqual(
    s.days.map((d) => d.answered),
    [2, 0, 5, 0, 0, 0, 3],
  );
  assert.deepEqual(
    s.days.map((d) => d.isToday),
    [false, false, false, false, false, false, true],
  );
  assert.deepEqual(
    s.days.map((d) => d.weekday),
    [5, 6, 0, 1, 2, 3, 4],
  );
  // 整窗汇总：10 题 7 对 → 70（窗口外那条不计入）
  assert.equal(s.answered, 10);
  assert.equal(s.correct, 7);
  assert.equal(s.accuracy, 70);
});

t("全空窗口：每天 accuracy=null，汇总 accuracy=null", () => {
  const s = buildDailyAccuracy([], { days: 7, now: at("2026-12-24T12:00:00.000+08:00") });
  assert.equal(s.days.length, 7);
  assert.ok(s.days.every((d) => d.accuracy === null && d.answered === 0));
  assert.equal(s.accuracy, null);
  assert.equal(s.answered, 0);
});

t("当天 0 分：accuracy=0（不是 null）", () => {
  const s = buildDailyAccuracy(
    [{ isCorrect: false, createdAt: new Date("2026-12-24T10:00:00.000+08:00") }],
    { days: 7, now: new Date("2026-12-24T20:00:00.000+08:00") },
  );
  assert.equal(s.days[6].accuracy, 0);
  assert.equal(s.days[6].answered, 1);
});

t("normalizeDays：非法/越界回默认 7，合法取整", () => {
  assert.equal(normalizeDays("7"), 7);
  assert.equal(normalizeDays("3"), 3);
  assert.equal(normalizeDays("30"), 30);
  assert.equal(normalizeDays("31"), 7);
  assert.equal(normalizeDays("0"), 7);
  assert.equal(normalizeDays("-1"), 7);
  assert.equal(normalizeDays("abc"), 7);
  assert.equal(normalizeDays(""), 7);
  assert.equal(normalizeDays(null), 7);
  assert.equal(normalizeDays(undefined), 7);
  assert.equal(normalizeDays("2.9"), 2);
  assert.equal(normalizeDays("14", 7), 14);
});

t("barHeightPx：null→4 占位，0→6，50→52，100→104，越界夹紧", () => {
  assert.equal(barHeightPx(null), 4);
  assert.equal(barHeightPx(0), 6);
  assert.equal(barHeightPx(50), 52);
  assert.equal(barHeightPx(100), 104);
  assert.equal(barHeightPx(150), 104);
  assert.equal(barHeightPx(-5), 6);
});

console.log(`\n${pass} passed`);
