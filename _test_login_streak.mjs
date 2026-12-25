/**
 * 连续登录天数纯函数单测（不连数据库、不起服务）：node _test_login_streak.mjs
 * 覆盖：UTC+8 日界（北京 00:30 算今天、23:30 算前一天）、今天/昨天起算、断签归零、重复日期、
 * 跨月跨年、中间缺一天只数到断点。
 */
import assert from "node:assert/strict";
import {
  LOGIN_TZ_OFFSET_MINUTES,
  calcLoginStreak,
  loginDayIndex,
  loginDayKey,
  loginDayKeyOfIndex,
} from "./src/lib/login-streak-core.ts";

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
const idxOf = (key) => loginDayIndex(new Date(`${key}T04:00:00.000Z`)); // 北京 12:00 当天

t("时区常量为 +480 分钟（UTC+8）", () => assert.equal(LOGIN_TZ_OFFSET_MINUTES, 480));

t("日界按 UTC+8：北京 00:30 算今天，23:30 算前一天", () => {
  assert.equal(loginDayKey(at("2026-12-24T16:30:00.000Z")), "2026-12-25"); // 北京 12-25 00:30
  assert.equal(loginDayKey(at("2026-12-24T15:30:00.000Z")), "2026-12-24"); // 北京 12-24 23:30
});

t("日期序号与日期键互逆", () => {
  const idx = idxOf("2026-12-25");
  assert.equal(loginDayKeyOfIndex(idx), "2026-12-25");
  assert.equal(loginDayKeyOfIndex(idx + 1), "2026-12-26");
  assert.equal(loginDayKeyOfIndex(idx - 1), "2026-12-24");
});

t("今天 + 昨天 + 前天连续 → 3 天", () => {
  const today = idxOf("2026-12-25");
  assert.equal(calcLoginStreak(["2026-12-23", "2026-12-24", "2026-12-25"], today), 3);
});

t("今天还没记但从昨天起连续 → 从昨天数（今天没过完不算断签）", () => {
  const today = idxOf("2026-12-25");
  assert.equal(calcLoginStreak(["2026-12-22", "2026-12-23", "2026-12-24"], today), 3);
});

t("今天与昨天都没有 → 0", () => {
  const today = idxOf("2026-12-25");
  assert.equal(calcLoginStreak(["2026-12-22", "2026-12-23"], today), 0);
  assert.equal(calcLoginStreak([], today), 0);
});

t("同一天重复记录只算一天", () => {
  const today = idxOf("2026-12-25");
  assert.equal(calcLoginStreak(["2026-12-25", "2026-12-25", "2026-12-24", "2026-12-24"], today), 2);
});

t("中间缺一天：只数到断点", () => {
  const today = idxOf("2026-12-25");
  assert.equal(calcLoginStreak(["2026-12-25", "2026-12-24", "2026-12-22", "2026-12-21"], today), 2);
});

t("跨月：12-29..01-01 连续 → 4 天", () => {
  const today = idxOf("2027-01-01");
  assert.equal(calcLoginStreak(["2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01"], today), 4);
});

t("跨年：12-31 与 01-01 连续 → 2 天", () => {
  const today = idxOf("2027-01-01");
  assert.equal(calcLoginStreak(["2026-12-31", "2027-01-01"], today), 2);
  const prevDayOnly = idxOf("2026-12-31");
  assert.equal(calcLoginStreak(["2026-12-31"], prevDayOnly), 1);
});

console.log(`\n${pass}/10 通过`);
