import { prisma } from "@/lib/prisma";
import type { PetUserContext } from "./pet-prompt";

/**
 * 糯米的学习数据 + 提示词拼装。
 *
 * 为什么抽到这里，而不是留在各自的 route 里：
 *   对话与讲句两个接口都要用；现在又多了一个 /api/pet/context（只下发提示词、
 *   由前端直连云模型），三处各写一份必然慢慢跑偏。集中一处，改口径只改这里。
 *
 * 为什么数据必须服务端查：
 *   前端直连云模型意味着 messages 在浏览器里拼。若把「查用户学习情况」也交给
 *   前端，等于把查库能力下发到浏览器，谁都能查别人。所以规则是：
 *   **服务端拼 system prompt（含真实数据），前端只负责把它和对话历史一起发给模型。**
 *   这也与 ai-drawer 的 /api/questions/[id]/ai-context 保持同一个模式。
 */

/**
 * 取这个人的真实学习情况。
 *
 * 全部走 count/findMany 的最小字段，不做聚合查询：
 * SQLite 上这几个 count 都在毫秒级，没必要为它建索引或写原生 SQL。
 * 任何一项查询失败都不该让对话挂掉 —— 数据是加分项，不是前置条件。
 */
export async function loadPetContext(userId: string, path: string): Promise<PetUserContext | null> {
  try {
    const [user, vocabTotal, vocabLearning, vocabMastered, answers, wrongCount, signedToday, signIns] =
      await Promise.all([
        prisma.user.findUnique({ where: { id: userId }, select: { name: true, email: true } }),
        prisma.vocabWord.count({ where: { userId } }),
        prisma.vocabWord.count({ where: { userId, status: "learning" } }),
        prisma.vocabWord.count({ where: { userId, status: "mastered" } }),
        prisma.answer.findMany({ where: { userId }, select: { isCorrect: true } }),
        prisma.answer.count({ where: { userId, isCorrect: false } }),
        prisma.signIn.findFirst({
          where: { userId },
          orderBy: { createdAt: "desc" },
          select: { createdAt: true },
        }),
        prisma.signIn.count({ where: { userId } }),
      ]);

    const correct = answers.filter((a) => a.isCorrect).length;
    const answered = answers.length;

    // 「今天已签」按本地时区判断，不用 UTC —— 用户看到的是自己的日历
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const signed = Boolean(signedToday && signedToday.createdAt >= startOfDay);

    return {
      name: user?.name ?? user?.email?.split("@")[0] ?? null,
      vocabTotal,
      vocabLearning,
      vocabMastered,
      answeredCount: answered,
      accuracy: answered ? Math.round((correct / answered) * 100) : 0,
      mistakeCount: wrongCount,
      signedToday: signed,
      streak: signIns,
      currentPath: path || "/",
    };
  } catch (error) {
    console.error("[pet] 读取学习数据失败:", error);
    return null;
  }
}

/** 用户生词本里最近的词，讲句时用来点「这个你收藏过」 */
export async function loadKnownWords(userId: string): Promise<string[]> {
  return prisma.vocabWord
    .findMany({ where: { userId }, select: { word: true }, take: 400, orderBy: { updatedAt: "desc" } })
    .then((rows) => rows.map((r) => r.word))
    .catch(() => [] as string[]);
}

/**
 * 讲句的 system prompt。
 *
 * 为什么要把结构钉死：通用对话里「这是什么意思」的答案质量全看模型当天心情 ——
 * 有时只给翻译，有时只讲语法，学生拿不到稳定的东西。这里固定成
 * 整句中文 → 主干 → 难点 → 语气/用法，可以预期，也方便前端按结构做视觉分层。
 */
export function buildExplainSystemPrompt(known: string[]): string {
  const knownLine = known.length
    ? `\n\n这个同学的生词本里有这些词（若句中恰好出现，可以顺口提一句「这个你收藏过」，没有就别硬提）：${known.slice(0, 60).join("、")}`
    : "";

  return `你在帮一个备考四六级的学生拆解一句英文。用中文讲，语气温和、像同伴，不像老师批改作业。

严格按这个顺序，用小标题分段（不要用 Markdown 的 #，用加粗或直接分句）：

**整句意思**：先给一句通顺的中文，不要逐字硬译。
**主干**：指出主语、谓语、宾语（或表语）分别是什么。
**难点**：只讲真正卡人的地方，1–2 处即可 —— 从句、非谓语、倒装、插入语、固定搭配、指代关系。不卡人的不要凑数。
**语气与用法**：这句适合什么场合，有没有言外之意。

要求：
- 句中若有生词，第一次出现时标出词性和中文，不要单独列单词表。
- 术语要给人话解释，比如「of which 是从句里把 which 挪到前面去了」，不要只丢术语。
- 全篇控制在 300 字以内。学生是在屏幕右下角的小气泡里读，写长了没人看。
- 不给跳转动作，不需要 [[go:...]]。
- 讲不准的语法不硬讲，说「这里有歧义，要看上下文」比编一个解释好。${knownLine}`;
}