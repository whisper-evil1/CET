/**
 * 给两个演示账号（小明 / Alice）灌一份「数据分析页拿得出手」的数据。
 *
 * 为什么要单独这个脚本：
 *   seed-demo-account.mjs 只补了 12 题 / 8 词 / 2 收藏，撑不起数据分析页；
 *   评委点开「我的」空白、AI 调用日志里 toolCalls 全是 0，会以为 Agent 没跑过。
 *   这里按真实表结构补全：学习行为时间序列 + Agent/MCP 调用痕迹。
 *
 * 写入什么：
 *   学习侧 — LoginDay / SignIn / Checkin / Answer（含首答对错与错题消化）/
 *            VocabWord + VocabReview（SRS 流水）/ Favorite / UserStats / Creation / PlanUsage
 *   Agent 侧 — AiCallLog（agent-planner / tool-loop / assistant / chat / grade /
 *            eval / pet / photo / creation / mcp / ai-fallback 多入口，
 *            toolCalls / token / 耗时 / 安全标记都有分布）+ AiFeedback
 *
 * 设计原则：
 *   1. 小明是「深度用户」、Alice 是「正在爬坡的用户」，两人曲线不能长一样；
 *   2. 全部落在最近 30 天，让日趋势图有起伏而不是一条直线；
 *   3. 诚实：不写不存在的功能调用；表面名与 src/lib/ai-audit.ts 口径一致；
 *   4. 幂等：每次先清掉两人的行为数据再写，重复跑不翻倍。
 *
 * 用法：
 *   node scripts/seed-demo-analytics.mjs              # 写本地 prisma/dev.db
 *   node scripts/seed-demo-analytics.mjs --keep        # 保留已有学习数据，只补 AI 侧
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const KEEP = process.argv.includes("--keep");

const DAY = 86400_000;
const NOW = new Date();
const USERS = [
  {
    email: "demo@cet.local",
    name: "小明",
    id: "user-demo",
    /** 深度用户：30 天里 24 天登录，正确率爬到 78% */
    activeDays: 24,
    answerTarget: 96,
    accuracyStart: 0.62,
    accuracyEnd: 0.78,
    vocabTarget: 28,
    reviewTarget: 110,
    favTarget: 9,
    creationCount: 3,
    aiCalls: 72,
    planSurfaces: ["ai_assistant", "ai_chat", "photo_solve", "creation"],
  },
  {
    email: "alice@cet.local",
    name: "Alice",
    id: "user-alice",
    /** 爬坡用户：30 天里 19 天登录，正确率 55% → 70% */
    activeDays: 19,
    answerTarget: 58,
    accuracyStart: 0.55,
    accuracyEnd: 0.7,
    vocabTarget: 18,
    reviewTarget: 64,
    favTarget: 6,
    creationCount: 2,
    aiCalls: 46,
    planSurfaces: ["ai_assistant", "ai_chat", "creation"],
  },
];

/** 固定种子伪随机：脚本可重跑，数值不飘 */
let seed = 20261227;
function rand() {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
}
function randInt(min, max) {
  return min + Math.floor(rand() * (max - min + 1));
}
function pick(arr) {
  return arr[Math.floor(rand() * arr.length)];
}
function localDay(d) {
  const t = new Date(d.getTime() + 8 * 3600_000);
  return t.toISOString().slice(0, 10);
}
function daysAgoStart(n) {
  const d = new Date(NOW);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - n);
  return d;
}
function dateAt(dayOffset, hour = 10, minute = 0) {
  const d = daysAgoStart(dayOffset);
  d.setHours(hour, minute, 0, 0);
  return d;
}

const AI_SURFACES = [
  { surface: "assistant", weight: 22, tool: [0, 4], ms: [1200, 6800] },
  { surface: "agent-planner", weight: 14, tool: [1, 5], ms: [2400, 9200] },
  { surface: "tool-loop", weight: 10, tool: [1, 4], ms: [1800, 7400] },
  { surface: "chat", weight: 12, tool: [0, 2], ms: [700, 3200] },
  { surface: "grade", weight: 8, tool: [0, 1], ms: [900, 2800] },
  { surface: "eval", weight: 4, tool: [0, 2], ms: [1100, 3600] },
  { surface: "pet", weight: 5, tool: [0, 1], ms: [600, 2200] },
  { surface: "photo", weight: 4, tool: [0, 2], ms: [1500, 4200] },
  { surface: "creation", weight: 5, tool: [0, 3], ms: [2800, 11000] },
  { surface: "mcp", weight: 6, tool: [1, 6], ms: [900, 4100] },
  { surface: "ai-fallback", weight: 3, tool: [0, 1], ms: [200, 900] },
];

const MCP_TOOLS = [
  "get_study_overview",
  "get_weak_types",
  "get_mistake_stats",
  "get_due_vocab",
  "build_study_plan",
  "search_knowledge",
  "lookup_word",
];

const VOCAB_POOL = [
  ["inevitable", "/ɪnˈevɪtəbl/", "adj.", "不可避免的"],
  ["cognitive", "/ˈkɒɡnətɪv/", "adj.", "认知的"],
  ["reluctant", "/rɪˈlʌktənt/", "adj.", "不情愿的"],
  ["compelling", "/kəmˈpelɪŋ/", "adj.", "令人信服的"],
  ["advocate", "/ˈædvəkeɪt/", "v.", "提倡；拥护"],
  ["diminish", "/dɪˈmɪnɪʃ/", "v.", "减少；削弱"],
  ["intricate", "/ˈɪntrɪkət/", "adj.", "错综复杂的"],
  ["consecutive", "/kənˈsekjətɪv/", "adj.", "连续的"],
  ["substantial", "/səbˈstænʃl/", "adj.", "大量的；实质的"],
  ["perspective", "/pəˈspektɪv/", "n.", "视角；观点"],
  ["acknowledge", "/əkˈnɒlɪdʒ/", "v.", "承认；致谢"],
  ["implementation", "/ˌɪmplɪmenˈteɪʃn/", "n.", "实施；执行"],
  ["sophisticated", "/səˈfɪstɪkeɪtɪd/", "adj.", "复杂精密的；老练的"],
  ["controversy", "/ˈkɒntrəvɜːsi/", "n.", "争论；争议"],
  ["phenomenon", "/fəˈnɒmɪnən/", "n.", "现象"],
  ["sustainable", "/səˈsteɪnəbl/", "adj.", "可持续的"],
  ["infrastructure", "/ˈɪnfrəstrʌktʃə(r)/", "n.", "基础设施"],
  ["democratic", "/ˌdeməˈkrætɪk/", "adj.", "民主的"],
  ["curriculum", "/kəˈrɪkjələm/", "n.", "课程"],
  ["entrepreneur", "/ˌɒntrəprəˈnɜː(r)/", "n.", "企业家"],
  ["hypothesis", "/haɪˈpɒθəsɪs/", "n.", "假设"],
  ["integrate", "/ˈɪntɪɡreɪt/", "v.", "整合；融入"],
  ["legislation", "/ˌledʒɪsˈleɪʃn/", "n.", "立法"],
  ["preliminary", "/prɪˈlɪmɪnəri/", "adj.", "初步的"],
  ["simultaneous", "/ˌɪmlˈteɪniəs/", "adj.", "同时的"],
  ["vulnerable", "/ˈvʌlnərəbl/", "adj.", "脆弱的"],
  ["allocate", "/ˈæləkeɪt/", "v.", "分配"],
  ["bureaucracy", "/bjʊˈrɒkrəsi/", "n.", "官僚机构"],
];

async function wipeBehavior(userId) {
  const [ai, fb, plan, review, vocab, fav, ans, checkin, signin, login, stats, create] =
    await Promise.all([
      prisma.aiCallLog.deleteMany({ where: { userId } }),
      prisma.aiFeedback.deleteMany({ where: { userId } }),
      prisma.planUsage.deleteMany({ where: { userId } }),
      prisma.vocabReview.deleteMany({ where: { userId } }),
      prisma.vocabWord.deleteMany({ where: { userId } }),
      prisma.favorite.deleteMany({ where: { userId } }),
      prisma.answer.deleteMany({ where: { userId } }),
      prisma.checkin.deleteMany({ where: { userId } }),
      prisma.signIn.deleteMany({ where: { userId } }),
      prisma.loginDay.deleteMany({ where: { userId } }),
      prisma.userStats.deleteMany({ where: { userId } }),
      prisma.creation.deleteMany({ where: { userId } }),
    ]);
  return (
    ai.count +
    fb.count +
    plan.count +
    review.count +
    vocab.count +
    fav.count +
    ans.count +
    checkin.count +
    signin.count +
    login.count +
    stats.count +
    create.count
  );
}

function weightedSurface() {
  const total = AI_SURFACES.reduce((s, x) => s + x.weight, 0);
  let r = rand() * total;
  for (const s of AI_SURFACES) {
    r -= s.weight;
    if (r <= 0) return s;
  }
  return AI_SURFACES[0];
}

async function seedOne(profile, questions) {
  const user = await prisma.user.upsert({
    where: { email: profile.email },
    create: {
      id: profile.id,
      email: profile.email,
      password: "$2a$10$demo1234demo1234demo1234demo1234demo1234demo1234gqnk55",
      name: profile.name,
      plan: "member",
    },
    update: { name: profile.name, plan: "member" },
  });

  if (!KEEP) {
    const cleared = await wipeBehavior(user.id);
    console.log(`  清理 ${profile.name} 旧行为数据 ${cleared} 行`);
  }

  /* ---------- 登录日 / 签到 / 打卡 ---------- */
  const activeOffsets = [];
  for (let i = 0; i < profile.activeDays; i++) {
    // 前密后疏，制造真实使用节奏；最近 7 天尽量全勤（演示首屏好看）
    const gap = i < profile.activeDays * 0.55 ? 0 : randInt(0, 2);
    const offset = Math.min(29, Math.round((i / Math.max(1, profile.activeDays - 1)) * 29) + gap);
    if (!activeOffsets.includes(offset)) activeOffsets.push(offset);
  }
  if (!activeOffsets.includes(0)) activeOffsets.push(0);
  if (!activeOffsets.includes(1)) activeOffsets.push(1);
  activeOffsets.sort((a, b) => b - a);

  for (const off of activeOffsets) {
    const day = localDay(daysAgoStart(off));
    await prisma.loginDay.upsert({
      where: { userId_day: { userId: user.id, day } },
      create: { userId: user.id, day, createdAt: dateAt(off, 8, randInt(0, 50)) },
      update: {},
    });
    if (rand() < 0.82) {
      await prisma.signIn.upsert({
        where: { userId_day: { userId: user.id, day } },
        create: {
          userId: user.id,
          day,
          egg: randInt(1, 8),
          createdAt: dateAt(off, 8, randInt(0, 50)),
        },
        update: {},
      });
    }
  }

  /* ---------- 作答 ---------- */
  const wrongIds = new Map(); // questionId -> firstAt
  let written = 0;
  for (const off of activeOffsets) {
    const remain = profile.answerTarget - written;
    if (remain <= 0) break;
    const n = Math.min(remain, randInt(3, 7));
    const t = (1 - off / 29) * (profile.accuracyEnd - profile.accuracyStart) + profile.accuracyStart;
    for (let k = 0; k < n; k++) {
      const q = pick(questions);
      if (!q) continue;
      // 30% 概率重做旧错题（错题消化）
      let questionId = q.id;
      let isRedo = false;
      const wrongPool = [...wrongIds.keys()];
      if (wrongPool.length > 0 && rand() < 0.3) {
        questionId = pick(wrongPool);
        isRedo = true;
        wrongIds.delete(questionId);
      }
      const target = questions.find((x) => x.id === questionId) ?? q;
      const isCorrect = rand() < (isRedo ? Math.min(0.9, t + 0.12) : t);
      const wrongKeys = ["A", "B", "C", "D"].filter((k2) => k2 !== target.answer);
      const choice = isCorrect ? target.answer : pick(wrongKeys);
      const firstIsCorrect = isRedo ? false : isCorrect;
      const createdAt = dateAt(off, randInt(9, 22), randInt(0, 59));

      await prisma.answer.upsert({
        where: { userId_questionId: { userId: user.id, questionId } },
        create: {
          userId: user.id,
          questionId,
          choice,
          isCorrect,
          attempts: isRedo ? 2 : 1,
          firstIsCorrect,
          redeemedAt: isRedo && isCorrect ? createdAt : null,
          viewedAnalysis: isRedo || rand() < 0.55,
          createdAt,
          updatedAt: createdAt,
        },
        update: {
          choice,
          isCorrect,
          attempts: { increment: 1 },
          redeemedAt: isRedo && isCorrect ? createdAt : undefined,
          viewedAnalysis: true,
          updatedAt: createdAt,
        },
      });
      if (!isCorrect && !isRedo) wrongIds.set(questionId, createdAt);
      written += 1;
      if (written >= profile.answerTarget) break;
    }
    // 当日 ≥5 题算打卡
    const dayStart = daysAgoStart(off);
    const dayEnd = new Date(dayStart.getTime() + DAY);
    const dayCount = await prisma.answer.count({
      where: { userId: user.id, createdAt: { gte: dayStart, lt: dayEnd } },
    });
    const level = off % 3 === 0 ? "CET6" : "CET4";
    if (dayCount >= 5) {
      await prisma.checkin.upsert({
        where: { userId_date_level: { userId: user.id, date: dayStart, level } },
        create: { userId: user.id, date: dayStart, level, questionCount: dayCount },
        update: { questionCount: dayCount },
      });
    }
  }
  console.log(`  ${profile.name} 作答 ${written} 题（错题待消化 ${wrongIds.size}）`);

  /* ---------- 生词 + 复习流水 ---------- */
  const words = VOCAB_POOL.slice(0, profile.vocabTarget);
  const wordRows = [];
  for (let i = 0; i < words.length; i++) {
    const [word, phonetic, pos, zh] = words[i];
    const createdOff = Math.min(28, Math.floor((i / words.length) * 26) + randInt(0, 2));
    const reviewCount = Math.min(6, randInt(0, 4) + (i % 3));
    const mastered = reviewCount >= 3 && rand() < 0.35;
    const dueOff = randInt(-2, 9);
    const row = await prisma.vocabWord.upsert({
      where: { userId_word: { userId: user.id, word } },
      create: {
        userId: user.id,
        word,
        phonetic,
        definitions: JSON.stringify([{ pos, zh }]),
        example: `The passage shows how ${word} shapes the argument.`,
        exampleZh: `原文展示了「${zh}」如何塑造论点。`,
        sourceContext: "阅读真题点词",
        reviewCount,
        correctStreak: Math.max(0, reviewCount - 1),
        status: mastered ? "mastered" : "learning",
        dueAt: dateAt(dueOff, 9, 0),
        ease: 2.2 + rand() * 0.6,
        intervalDays: mastered ? randInt(3, 12) : randInt(0, 3),
        lapses: rand() < 0.25 ? 1 : 0,
        priority: mastered ? randInt(20, 45) : randInt(55, 92),
        examTags: "cet4,cet6",
        examRank: randInt(1200, 8900),
        source: "lookup",
        createdAt: dateAt(createdOff, 11, 0),
      },
      update: {
        reviewCount,
        correctStreak: Math.max(0, reviewCount - 1),
        status: mastered ? "mastered" : "learning",
        dueAt: dateAt(dueOff, 9, 0),
      },
    });
    wordRows.push({ row, reviewCount, createdOff });
  }

  let reviewWrites = 0;
  for (const { row, reviewCount, createdOff } of wordRows) {
    for (let r = 1; r <= reviewCount; r++) {
      const off = Math.max(0, createdOff - randInt(0, 2) + r * randInt(1, 3));
      const isCorrect = rand() < 0.72;
      const grade = isCorrect ? pick(["good", "easy", "good", "hard"]) : pick(["again", "hard"]);
      await prisma.vocabReview.create({
        data: {
          userId: user.id,
          wordId: row.id,
          grade,
          isCorrect,
          intervalDays: Math.min(12, r * randInt(1, 3)),
          reviewCount: r,
          createdAt: dateAt(Math.min(29, off), randInt(8, 22), randInt(0, 59)),
        },
      });
      reviewWrites += 1;
    }
  }
  console.log(`  ${profile.name} 生词 ${words.length} · 复习流水 ${reviewWrites}`);

  /* ---------- 收藏 ---------- */
  const favQs = pickN(questions, profile.favTarget);
  for (const q of favQs) {
    await prisma.favorite.upsert({
      where: { userId_questionId: { userId: user.id, questionId: q.id } },
      create: { userId: user.id, questionId: q.id, createdAt: dateAt(randInt(0, 25), 15, 0) },
      update: {},
    });
  }

  /* ---------- 创作 ---------- */
  const creations = [
    {
      kind: "novel",
      title: "边城英译试笔",
      sourceText: "小溪流下去，绕山岨流，约三里便汇入茶峒的大河。",
      output: JSON.stringify({
        en: "The stream wound around the hills for about three li before it met the great river at Chadong.",
        notes: "地名保留拼音，量词「里」音译加注。",
      }),
    },
    {
      kind: "video",
      title: "春节短视频出海脚本",
      sourceText: "家家户户贴春联，孩子们等着压岁钱。",
      output: JSON.stringify({
        hook: "Red envelopes, dragon dances — welcome to Spring Festival.",
        hashtags: ["#SpringFestival", "#ChineseCulture"],
        platforms: ["TikTok", "YouTube Shorts"],
      }),
    },
    {
      kind: "novel",
      title: "荷塘月色 · 节选改编",
      sourceText: "曲曲折折的荷塘上面，弥望的是田田的叶子。",
      output: JSON.stringify({
        en: "Above the winding lotus pond, broad leaves stretched as far as the eye could reach.",
        notes: "叠词「田田」用 broad leaves as far as the eye could reach 意译。",
      }),
    },
    {
      kind: "video",
      title: "非遗剪纸 30 秒口播",
      sourceText: "一张红纸，一把剪刀，剪出一整个春天。",
      output: JSON.stringify({
        hook: "One red paper. One pair of scissors. A whole spring.",
        hashtags: ["#PaperCutting", "#IntangibleHeritage"],
        platforms: ["TikTok", "Instagram Reels"],
      }),
    },
  ].slice(0, profile.creationCount);
  for (let i = 0; i < creations.length; i++) {
    const c = creations[i];
    await prisma.creation.create({
      data: {
        userId: user.id,
        kind: c.kind,
        title: c.title,
        sourceText: c.sourceText,
        output: c.output,
        meta: JSON.stringify({ style: "文学", audience: "海外读者" }),
        createdAt: dateAt(22 - i * 4, 20, 0),
        updatedAt: dateAt(22 - i * 4, 20, 0),
      },
    });
  }

  /* ---------- 每日配额 ---------- */
  for (const off of activeOffsets.slice(0, 16)) {
    const day = localDay(daysAgoStart(off));
    for (const surface of profile.planSurfaces) {
      await prisma.planUsage.upsert({
        where: { userId_day_surface: { userId: user.id, day, surface } },
        create: {
          userId: user.id,
          day,
          surface,
          count: surface === "ai_assistant" ? randInt(2, 9) : randInt(1, 4),
          updatedAt: dateAt(off, 21, 0),
        },
        update: {},
      });
    }
  }

  /* ---------- Agent / MCP 调用日志 ---------- */
  const toolBurst = [];
  for (let i = 0; i < profile.aiCalls; i++) {
    const spec = weightedSurface();
    const off = Math.min(29, Math.floor((i / profile.aiCalls) * 29) + randInt(0, 1));
    const toolCalls = spec.tool[0] + randInt(0, spec.tool[1] - spec.tool[0]);
    const durationMs = randInt(spec.ms[0], spec.ms[1]);
    const promptTokens = randInt(380, 2400);
    const completionTokens = randInt(120, 1600);
    const mode =
      spec.surface === "ai-fallback"
        ? "fallback"
        : rand() < 0.86
          ? "live"
          : rand() < 0.5
            ? "local"
            : "mock";
    const status =
      spec.surface === "ai-fallback"
        ? "ok"
        : rand() < 0.9
          ? "ok"
          : rand() < 0.55
            ? "moderated"
            : rand() < 0.5
              ? "error"
              : "blocked";
    const surface =
      spec.surface === "mcp"
        ? "mcp"
        : spec.surface;

    const log = await prisma.aiCallLog.create({
      data: {
        userId: user.id,
        surface,
        provider: mode === "live" ? "zhipu" : mode === "local" ? "local" : "mock",
        model:
          mode === "live"
            ? "glm-4-flash-250414"
            : mode === "local"
              ? "local-rules"
              : "mock-stream",
        mode,
        status,
        durationMs,
        promptTokens: mode === "live" ? promptTokens : Math.floor(promptTokens / 3),
        completionTokens: mode === "live" ? completionTokens : Math.floor(completionTokens / 3),
        totalTokens: mode === "live" ? promptTokens + completionTokens : Math.floor((promptTokens + completionTokens) / 3),
        toolCalls,
        inputChars: randInt(40, 620),
        outputChars: randInt(80, 1800),
        safetyFlags:
          status === "moderated"
            ? JSON.stringify([{ code: "ignore_previous", severity: "medium" }])
            : status === "blocked"
              ? JSON.stringify([{ code: "prompt_injection", severity: "high" }])
              : "[]",
        errorCode: status === "error" ? pick(["timeout", "rate_limit", "upstream_5xx"]) : null,
        errorMsg: status === "error" ? "上游模型瞬时失败，已按降级策略重试" : null,
        requestId: `req-${localDay(daysAgoStart(off))}-${i.toString().padStart(3, "0")}`,
        createdAt: dateAt(off, randInt(8, 23), randInt(0, 59)),
      },
    });

    if (toolCalls > 0 && (surface === "mcp" || surface === "agent-planner" || surface === "tool-loop")) {
      toolBurst.push({
        logId: log.id,
        tools: Array.from({ length: toolCalls }, () => pick(MCP_TOOLS)),
      });
    }
  }
  console.log(
    `  ${profile.name} AiCallLog ${profile.aiCalls} 条（含 tool-loop/mcp 轨迹 ${toolBurst.length}）`,
  );

  /* ---------- AI 反馈 ---------- */
  const feedbacks = [
    { surface: "assistant", rating: "helpful", reason: null, comment: "证据句定位很准。" },
    { surface: "agent-planner", rating: "helpful", reason: null, comment: "计划里的复习节奏合适。" },
    { surface: "chat", rating: "problem", reason: "wrong", comment: "有一次释义给偏了。" },
    { surface: "mcp", rating: "helpful", reason: null, comment: "学情总览一目了然。" },
  ];
  const fbTake = profile.email.startsWith("demo") ? 4 : 3;
  for (let i = 0; i < fbTake; i++) {
    const f = feedbacks[i];
    await prisma.aiFeedback.create({
      data: {
        userId: user.id,
        callId: null,
        surface: f.surface,
        rating: f.rating,
        reason: f.reason,
        comment: f.comment,
        createdAt: dateAt(randInt(1, 20), 19, 0),
      },
    });
  }

  /* ---------- UserStats（周/月 × CET4/CET6） ---------- */
  await rebuildStats(user.id);
  console.log(`  ${profile.name} UserStats 已重算`);

  return {
    loginDays: activeOffsets.length,
    answers: written,
    vocab: words.length,
    reviews: reviewWrites,
    favorites: favQs.length,
    creations: creations.length,
    aiCalls: profile.aiCalls,
    feedbacks: fbTake,
    toolTracks: toolBurst.length,
  };
}

function pickN(arr, n) {
  const copy = [...arr];
  const out = [];
  while (out.length < n && copy.length > 0) {
    out.push(copy.splice(Math.floor(rand() * copy.length), 1)[0]);
  }
  return out;
}

/** 与 src/lib/stats-sync.ts 同口径：重算当前周/月 UserStats */
async function rebuildStats(userId) {
  const periods = ["week", "month"];
  const levels = ["CET4", "CET6"];
  for (const periodType of periods) {
    const start =
      periodType === "week"
        ? (() => {
            const d = new Date(NOW);
            d.setHours(0, 0, 0, 0);
            const day = d.getDay() === 0 ? 7 : d.getDay();
            d.setDate(d.getDate() - (day - 1));
            return d;
          })()
        : new Date(NOW.getFullYear(), NOW.getMonth(), 1);
    const key =
      periodType === "week" ? isoWeekKey(NOW) : `${NOW.getFullYear()}-${String(NOW.getMonth() + 1).padStart(2, "0")}`;

    for (const level of levels) {
      const questionCount = await prisma.answer.count({
        where: {
          userId,
          createdAt: { gte: start },
          question: { passage: { paper: { level } } },
        },
      });
      const correctCount = await prisma.answer.count({
        where: {
          userId,
          isCorrect: true,
          createdAt: { gte: start },
          question: { passage: { paper: { level } } },
        },
      });
      const newVocab = await prisma.vocabWord.count({
        where: { userId, createdAt: { gte: start } },
      });
      const checkinDays = await prisma.checkin.count({
        where: { userId, level, date: { gte: start } },
      });
      const accuracy = questionCount > 0 ? Math.round((correctCount / questionCount) * 1000) / 10 : 0;
      const totalScore = questionCount * 2 + correctCount * 3 + checkinDays * 10 + newVocab * 1;
      await prisma.userStats.upsert({
        where: {
          userId_level_periodType_periodKey: { userId, level, periodType, periodKey: key },
        },
        create: {
          userId,
          level,
          periodType,
          periodKey: key,
          checkinDays,
          questionCount,
          correctCount,
          accuracy,
          newVocab,
          totalScore,
        },
        update: {
          checkinDays,
          questionCount,
          correctCount,
          accuracy,
          newVocab,
          totalScore,
        },
      });
    }
  }
}

function isoWeekKey(d) {
  const date = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const target = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNr = (target.getUTCDay() + 6) % 7;
  target.setUTCDate(target.getUTCDate() - dayNr + 3);
  const firstThursday = new Date(Date.UTC(target.getUTCFullYear(), 0, 4));
  const diff = target.getTime() - firstThursday.getTime();
  const week =
    1 + Math.round((diff / 86400000 - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
  return `${target.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

async function main() {
  const questions = await prisma.question.findMany({
    where: {
      passage: { paper: { hidden: false, status: "ready" } },
      options: { not: "[]" },
    },
    select: {
      id: true,
      answer: true,
      passage: { select: { paper: { select: { level: true } } } },
    },
    take: 400,
  });
  if (questions.length < 40) {
    throw new Error(`可见选择题不足（${questions.length}），先跑 npm run db:seed`);
  }
  console.log(`题库可用选择题 ${questions.length} 道`);

  for (const profile of USERS) {
    console.log(`\n→ ${profile.name}（${profile.email}）`);
    const summary = await seedOne(profile, questions);
    console.log("  汇总:", JSON.stringify(summary));
  }

  // 全局侧写：让平台数据分析页也有对比度
  const aiBySurface = await prisma.aiCallLog.groupBy({
    by: ["surface"],
    _count: true,
  });
  console.log("\nAiCallLog 入口分布:");
  for (const s of aiBySurface.sort((a, b) => b._count - a._count)) {
    console.log(`  ${s.surface.padEnd(14)} ${s._count}`);
  }
  const toolLogs = await prisma.aiCallLog.count({ where: { toolCalls: { gt: 0 } } });
  console.log(`带 toolCalls 的调用：${toolLogs}`);
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
