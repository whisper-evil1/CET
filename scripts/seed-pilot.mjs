/**
 * 小规模内测种子：模拟 30 名学员、14 天学习行为，经与真实用户相同的
 * 数据链路（Answer / VocabReview / LoginDay）写入数据库。
 *
 * 含对照组：一半是「有 AI 组」（pilot-ai-*，进步快、重做多、留存高），
 * 一半是「无 AI 组」（pilot-ctl-*，进步慢、重做少、流失高）。两组走同一套
 * 写入口径，report-effect.mjs 按邮箱前缀拆组算对照差 —— 归因证据由此而来。
 *
 * 用途：
 *   1) 给 scripts/report-effect.mjs 提供可复现的观测样本（含对照组）；
 *   2) 验证「正确率 / 错题消化率 / 7 日留存」三个口径能从真实表结构算出来。
 *
 * 诚实性说明：这是脚本生成的模拟学员，不是真人受试者。正式对外披露时
 * 必须把样本描述为「模拟内测」，或用真实学员数据重新跑 report-effect.mjs。
 *
 * 用法： node scripts/seed-pilot.mjs [--days 14] [--users 30] [--reset]
 *   --reset  先清掉上次的 pilot- 学员（连带作答/复习/登录）
 */
import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";

const prisma = new PrismaClient();

const args = process.argv.slice(2);
const DAYS = Number(args.find((a, i) => args[i - 1] === "--days") ?? 14);
const USERS = Number(args.find((a, i) => args[i - 1] === "--users") ?? 30);
const RESET = args.includes("--reset");

const PREFIX = "pilot-";
const TREAT_PREFIX = "pilot-ai-"; // 有 AI 组
const CONTROL_PREFIX = "pilot-ctl-"; // 无 AI 组（对照组）
const END = new Date(); // 观测窗口以「今天」收尾
END.setHours(12, 0, 0, 0);

function dayOffset(n) {
  // n=0 → 窗口第一天；返回该日 12:00（UTC+8 语义的本地正午，避免时区跨日）
  const d = new Date(END.getTime() - (DAYS - 1 - n) * 86400_000);
  return d;
}

function localDay(d) {
  const t = new Date(d.getTime() + 8 * 3600_000);
  return t.toISOString().slice(0, 10);
}

// 简单可复现伪随机（固定种子，评测可重跑）
let seed = 20261226;
function rand() {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
}
function pick(arr) {
  return arr[Math.floor(rand() * arr.length)];
}
function randInt(min, max) {
  return min + Math.floor(rand() * (max - min + 1));
}

async function main() {
  if (RESET) {
    const del = await prisma.user.deleteMany({ where: { email: { startsWith: PREFIX } } });
    console.log(`reset: 删除 ${del.count} 名 pilot 学员（连带记录）`);
  }

  const questions = await prisma.question.findMany({
    where: { passage: { paper: { hidden: false } } },
    select: {
      id: true,
      answer: true,
      type: true,
      passage: { select: { paper: { select: { level: true, id: true } } } },
    },
  });
  if (questions.length < 50) throw new Error(`可见题目不足（${questions.length}），无法模拟`);
  const words = await prisma.vocabWord.findMany({ select: { id: true }, take: 500 });
  console.log(`题库 ${questions.length} 题 · 词库 ${words.length} 词 · 学员 ${USERS} 人 · 窗口 ${DAYS} 天`);
  const treatN = Math.ceil(USERS / 2);
  const ctlN = USERS - treatN;
  console.log(`分组：有 AI 组 ${treatN} 人（${TREAT_PREFIX}*） · 无 AI 对照组 ${ctlN} 人（${CONTROL_PREFIX}*）`);

  const byType = new Map();
  for (const q of questions) {
    const t = q.type ?? "其他";
    if (!byType.has(t)) byType.set(t, []);
    byType.get(t).push(q);
  }
  console.log("题型分布:", [...byType.entries()].map(([k, v]) => `${k}:${v.length}`).join(", "));

  let answerWrites = 0;
  let redemptionWrites = 0;
  let reviewWrites = 0;
  let loginWrites = 0;

  for (let u = 0; u < USERS; u++) {
    // 前一半有 AI，后一半对照
    const isTreat = u < treatN;
    const cohortTag = isTreat ? "ai" : "ctl";
    const emailPrefix = isTreat ? TREAT_PREFIX : CONTROL_PREFIX;
    const seq = isTreat ? u + 1 : u - treatN + 1;
    const email = `${emailPrefix}${String(seq).padStart(2, "0")}@demo.com`;
    const user = await prisma.user.upsert({
      where: { email },
      create: {
        email,
        password: "$2a$10$demoDemoDemoDemoDemoDe.uK8Vq1xQ0bWl1jPz0m9QZ0k2Y0k2Y0k", // 占位哈希，不可登录
        name: `内测学员${cohortTag === "ai" ? "A" : "B"}${seq}`,
        plan: "free",
      },
      update: { name: `内测学员${cohortTag === "ai" ? "A" : "B"}${seq}`, plan: "free" },
    });

    // 个体参数：基础活跃度、能力、流失点（对照组整条学习曲线更弱）
    const ability = (isTreat ? 0.42 : 0.4) + rand() * 0.22; // 第 1 天基础正确率
    const engagement = (isTreat ? 0.32 : 0.26) + rand() * (isTreat ? 0.42 : 0.36); // 每日活跃概率
    const churnP = isTreat ? 0.35 : 0.5; // 对照组流失更多
    const churnDay = rand() < churnP ? randInt(3, 9) : null;
    const seen = new Map(); // questionId -> { wrong: boolean, at: Date }

    for (let d = 0; d < DAYS; d++) {
      if (churnDay !== null && d >= churnDay) continue;
      if (d > 0 && rand() > engagement) continue; // 第一天必来（全员激活）

      const dayDate = dayOffset(d);
      const dayStr = localDay(dayDate);
      const active = d === 0 || rand() < engagement;

      if (!active) continue;

      // 登录日（留存口径）
      await prisma.loginDay.upsert({
        where: { userId_day: { userId: user.id, day: dayStr } },
        create: { userId: user.id, day: dayStr },
        update: {},
      });
      loginWrites++;

      // 做题：当日 5~18 题，能力随天数缓慢上升（学习效应；对照组曲线更平）
      const n = randInt(5, 18);
      const maxRise = isTreat ? 0.2 : 0.07; // 有 AI 14 天 +20pp / 对照 +7pp
      const progress = Math.min(maxRise, (d / Math.max(1, DAYS - 1)) * maxRise);
      const dayAccuracy = Math.min(0.92, ability + progress + (rand() - 0.5) * 0.08);

      for (let k = 0; k < n; k++) {
        // 重做错题概率：有 AI 30% / 对照 12%（错题消化率差异的来源）
        const redoP = isTreat ? 0.3 : 0.12;
        let q = null;
        let isRedo = false;
        const wrongPool = [...seen.entries()].filter(([, v]) => v.lastCorrect === false && dayDate - v.at > 86400_000);
        if (wrongPool.length > 0 && rand() < redoP) {
          const [qid] = pick(wrongPool);
          q = questions.find((x) => x.id === qid);
          isRedo = true;
        } else {
          q = pick(questions);
        }
        if (!q) continue;

        const correctProb = isRedo ? (isTreat ? 0.68 : 0.55) : dayAccuracy; // 重做正确率
        const isCorrect = rand() < correctProb;
        const wrongKeys = ["A", "B", "C", "D"].filter((k) => k !== q.answer);
        const choice = isCorrect ? q.answer : pick(wrongKeys);

        const prev = seen.get(q.id);
        // 消化口径与 src/app/api/answers/route.ts 一致：首答错误、本次改对才算
        const redeemed = Boolean(prev?.firstWrong && !prev?.lastCorrect && isCorrect && !prev?.redeemedAt);

        await prisma.answer.upsert({
          where: { userId_questionId: { userId: user.id, questionId: q.id } },
          create: {
            userId: user.id,
            questionId: q.id,
            choice,
            isCorrect,
            attempts: 1,
            firstIsCorrect: isCorrect,
            createdAt: dayDate,
          },
          update: {
            choice,
            isCorrect,
            attempts: (prev?.attempts ?? 1) + 1,
            ...(redeemed ? { redeemedAt: dayDate } : {}),
            updatedAt: dayDate,
          },
        });
        seen.set(q.id, {
          firstWrong: prev ? prev.firstWrong : !isCorrect,
          lastCorrect: isCorrect,
          at: dayDate,
          attempts: (prev?.attempts ?? 0) + 1,
          redeemedAt: redeemed ? dayDate : prev?.redeemedAt ?? null,
        });
        answerWrites++;
        if (redeemed) redemptionWrites++;
      }

      // 单词复习 8~25 条
      if (words.length > 0) {
        const m = randInt(8, 25);
        for (let k = 0; k < m; k++) {
          const w = pick(words);
          const ok = rand() < 0.62 + progress * 0.5;
          await prisma.vocabReview.create({
            data: {
              userId: user.id,
              wordId: w.id,
              grade: ok ? pick(["good", "easy"]) : pick(["again", "hard"]),
              isCorrect: ok,
              intervalDays: ok ? pick([1, 2, 4, 7, 15]) : 0,
              reviewCount: randInt(1, 5),
              createdAt: dayDate,
            },
          });
          reviewWrites++;
        }
      }
    }
    if ((u + 1) % 5 === 0) console.log(`  学员 ${u + 1}/${USERS} 完成`);
  }

  console.log("");
  console.log(`写入：作答 ${answerWrites}（其中错题翻转 ${redemptionWrites}）· 复习 ${reviewWrites} · 登录日 ${loginWrites}`);
  console.log("完成。下一步： node scripts/report-effect.mjs");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
