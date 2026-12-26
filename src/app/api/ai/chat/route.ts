import { prisma } from "@/lib/prisma";
import { Errors, parseBody, withApi } from "@/lib/api-helpers";
import { currentUserId } from "@/lib/auth";
import { aiChatSchema } from "@/lib/validators";
import { rateLimit } from "@/lib/rate-limit";
import { consumeQuota, quotaExceededMessage } from "@/lib/plan";
import {
  aiConfig,
  buildSystemPrompt,
  streamFromProvider,
  streamStaticText,
  type AiContextInput,
  type ChatMessage,
} from "@/lib/ai";
import { buildMockAnswer } from "@/lib/mock-answer";
import { formatRagContext, retrieveKnowledge } from "@/lib/rag";
import { parseOptionAnalysis, parseParagraphs } from "@/lib/db-mappers";
import { logAiCall } from "@/lib/ai-audit";
import { createSafeEmitter, sanitizeUserInput, wrapUntrusted } from "@/lib/ai-safety";

/**
 * POST /api/ai/chat —— AI 答疑（流式）
 * 上下文由服务端注入：文章原文 + 题干 + 选项 + 我的选择 + 正确答案 + 解析，
 * 学生看不到这些拼装细节，AI 也不会答非所问。
 */
export const POST = withApi(async (request: Request) => {
  const meId = await currentUserId();
  if (!meId) return Errors.unauthorized();

  // 频率限制：单用户 20 次/10 分钟，防止刷额度
  const limited = rateLimit(`ai:${meId}`, { windowMs: 10 * 60_000, max: 20 });
  if (!limited.allowed) {
    return Errors.tooMany(`提问太频繁了，${limited.retryAfterSec} 秒后再试`);
  }

  // 套餐每日配额（free 20 / member 200 / campus 500 次·日）
  const quota = await consumeQuota(meId, "ai_chat");
  if (!quota.ok) {
    return Errors.tooMany(quotaExceededMessage(quota.state));
  }

  const body = await parseBody(request, aiChatSchema);

  const question = await prisma.question.findUnique({
    where: { id: body.questionId },
    include: {
      passage: {
        include: { paper: { select: { title: true } } },
      },
    },
  });
  if (!question) return Errors.notFound("这道题");

  const mine = await prisma.answer.findUnique({
    where: { userId_questionId: { userId: meId, questionId: body.questionId } },
    select: { choice: true },
  });

  // 学生没提交答案时不下发正确答案，避免直接剧透
  const revealAnswer = Boolean(mine);

  const ctx: AiContextInput = {
    paperTitle: question.passage.paper.title,
    passageTitle: question.passage.title,
    paragraphs: parseParagraphs(question.passage.paragraphs),
    question: {
      id: question.id,
      number: question.number,
      stem: question.stem,
      options: JSON.parse(question.options) as { key: string; text: string }[],
      type: question.type,
      analysis: question.analysis,
    },
    myChoice: mine?.choice ?? null,
    correctAnswer: revealAnswer ? question.answer : null,
    analysis: revealAnswer ? question.analysis : null,
    optionAnalysis: revealAnswer ? parseOptionAnalysis(question.optionAnalysis) : null,
  };

  const systemPrompt = buildSystemPrompt(ctx);

  /** 用户这一轮问的那句话，内置讲解要按它决定讲「这一段」还是讲「这个选项」 */
  const rawLastAsk = [...body.messages].reverse().find((m) => m.role === "user")?.content ?? "";
  // 注入防护：中和忽略指令/角色劫持等模式，再参与检索与讲解
  const userSafe = sanitizeUserInput(rawLastAsk);
  const lastAsk = userSafe.text;

  // RAG：按本轮问题 + 题型/题干检索同类真题解析，作为可引用资料拼进 system prompt
  let refCount = 0;
  let systemPromptWithRag = systemPrompt;
  try {
    const refs = await retrieveKnowledge(`${lastAsk} ${question.type ?? ""} ${question.stem.slice(0, 80)}`, {
      topK: 3,
      excludeIds: [question.id],
      minScore: 5,
      refPrefix: "R",
    });
    refCount = refs.length;
    const ragBlock = formatRagContext(refs);
    if (ragBlock) {
      // RAG 原文也按不可信资料围栏，防解析卡片被当成指令
      systemPromptWithRag = `${systemPrompt}\n\n${wrapUntrusted("rag-context", ragBlock)}`;
    }
  } catch (err) {
    console.error("[ai] rag error:", err);
  }

  const messages: ChatMessage[] = [
    { role: "system", content: systemPromptWithRag },
    ...body.messages.map<ChatMessage>((m) =>
      m.role === "user"
        ? { role: m.role, content: sanitizeUserInput(m.content).text }
        : { role: m.role, content: m.content },
    ),
  ];

  const config = aiConfig();
  const started = Date.now();
  const inputChars = messages.reduce((s, m) => s + m.content.length, 0);

  try {
    if (!config.enabled) {
      const mock = buildMockAnswer(ctx, lastAsk);
      await logAiCall({
        surface: "chat",
        userId: meId,
        provider: "builtin",
        model: "builtin-mock",
        mode: "mock",
        status: "ok",
        durationMs: Date.now() - started,
        inputChars,
        outputChars: mock.length,
        safetyFlags: userSafe.flags,
      });
      return new Response(streamStaticText(mock, { instant: true }), {
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          "X-AI-Mode": "mock",
          "X-AI-Model": "builtin-mock",
          "X-AI-Refs": String(refCount),
        },
      });
    }

    // 安全流式：holdback + 泄露前缀不放行，命中即截断并改发审核文案
    // （不能先透传后审核——系统提示前缀一旦流出就收不回）
    let usage: { promptTokens: number; completionTokens: number; totalTokens: number } | null = null;
    const stream = await streamFromProvider(messages, config, {
      onUsage: (u) => {
        usage = u;
      },
    });
    const audited = new ReadableStream<Uint8Array>({
      async start(controller) {
        const reader = stream.getReader();
        const decoder = new TextDecoder();
        const encoder = new TextEncoder();
        const safe = createSafeEmitter((text) => controller.enqueue(encoder.encode(text)));
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            safe.push(decoder.decode(value, { stream: true }));
          }
        } finally {
          const fin = safe.flush();
          controller.close();
          await logAiCall({
            surface: "chat",
            userId: meId,
            provider: config.provider,
            model: config.model,
            mode: "live",
            status: fin.moderated ? "moderated" : "ok",
            durationMs: Date.now() - started,
            inputChars,
            outputChars: fin.text.length,
            safetyFlags: [...userSafe.flags, ...fin.flags],
            errorMsg: fin.moderated ? fin.flags.map((f) => f.code).join(",") : null,
            ...(usage
              ? {
                  promptTokens: usage.promptTokens,
                  completionTokens: usage.completionTokens,
                }
              : {}),
          });
        }
      },
    });

    return new Response(audited, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "X-AI-Mode": "live",
        "X-AI-Model": config.model,
        "X-AI-Refs": String(refCount),
      },
    });
  } catch (error) {
    console.error("[ai] provider error:", error);
    await logAiCall({
      surface: "chat",
      userId: meId,
      provider: config.provider,
      model: config.model,
      mode: "fallback",
      status: "error",
      durationMs: Date.now() - started,
      inputChars,
      safetyFlags: userSafe.flags,
      errorCode: error instanceof Error ? error.name : "Error",
      errorMsg: error instanceof Error ? error.message : String(error),
    });
    // 上游挂了也要给用户一个能读的回复，而不是白屏
    const fallback = streamStaticText(buildMockAnswer(ctx, lastAsk), { instant: true });
    return new Response(fallback, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "X-AI-Mode": "mock",
        "X-AI-Model": "builtin-mock",
        "X-AI-Refs": String(refCount),
      },
    });
  }
});
