/**
 * 给线上两个演示账号补学习数据 + Agent/MCP 使用痕迹（走 HTTP，不碰线上库文件）。
 *
 * 为什么不能用 seed-demo-analytics.mjs：
 *   线上运行时库在沙箱 $HOME/.cet-data/cet.db，发布包里的 prisma/*.db 不会覆盖它。
 *   只能以演示账号身份打真实 API，让服务端自己写库 —— 这样 AiCallLog 的
 *   toolCalls / token / 耗时都是真跑出来的，不是编的。
 *
 * 覆盖面（在限流内尽量密）：
 *   - 登录 → LoginDay
 *   - 签到 → SignIn
 *   - 批量作答（带错题）→ Answer + UserStats + Checkin
 *   - 生词 → VocabWord
 *   - 收藏 / 创作
 *   - AI 助手 ×N（触发工具环，产生 toolCalls>0 的 AiCallLog）
 *   - MCP tools/call（学情总览 / 薄弱题型 / 到期词）
 *   - 学习 Agent 工作流（agent-planner 入口）
 *
 * 用法：
 *   node scripts/seed-demo-live.mjs
 *   LIVE_BASE=... SHARE_CODE=... node scripts/seed-demo-live.mjs
 */
const BASE = (process.env.LIVE_BASE ?? "https://cet-reading-02555.app.workbuddy.host").replace(/\/$/, "");
const SC = process.env.SHARE_CODE ?? "2AI33QQETY";
const PAPER = process.env.SEED_PAPER ?? "cet4-2025-12-s1";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const ACCOUNTS = [
  {
    email: "demo@cet.local",
    password: process.env.DEMO_PASSWORD ?? "demo1234",
    words: [
      "inevitable",
      "cognitive",
      "reluctant",
      "compelling",
      "advocate",
      "diminish",
      "intricate",
      "consecutive",
      "substantial",
      "perspective",
    ],
    assistantTurns: 6,
    label: "小明",
  },
  {
    email: "alice@cet.local",
    password: process.env.DEMO_PASSWORD ?? "demo1234",
    words: [
      "sustainable",
      "infrastructure",
      "curriculum",
      "hypothesis",
      "integrate",
      "vulnerable",
      "allocate",
    ],
    assistantTurns: 4,
    label: "Alice",
  },
];

const ASSISTANT_PROMPTS = [
  { scope: "study", text: "我最近正确率怎么样？哪些题型最薄弱？帮我排一下本周复习计划。" },
  { scope: "mistakes", text: "看看我的错题，归纳一下反复错的题型和原因，给三条改法。" },
  { scope: "vocab", text: "今天该复习哪些生词？按优先级列出来，并给一个记忆技巧。" },
  { scope: "study", text: "用知识库检索一下阅读细节题的解题方法，结合我的情况讲讲。" },
  { scope: "general", text: "查一下 inevitable 的用法，再根据我的学习总览给一句鼓励。" },
  { scope: "mistakes", text: "我错题消化得怎样？还有哪些没改对？下一步做什么？" },
];

const MCP_TOOLS = ["get_study_overview", "get_weak_types", "get_mistake_stats", "get_due_vocab"];

function url(p) {
  return `${BASE}${p}${p.includes("?") ? "&" : "?"}sharecode=${SC}`;
}

function makeJar() {
  const jar = new Map();
  return {
    jar,
    from(res) {
      for (const c of res.headers.getSetCookie?.() ?? []) {
        const [pair] = c.split(";");
        const i = pair.indexOf("=");
        if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
      }
    },
    cookie() {
      return [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    },
  };
}

async function api(jarObj, path, init = {}) {
  const res = await fetch(url(path), {
    ...init,
    headers: {
      "user-agent": UA,
      cookie: jarObj.cookie(),
      ...(init.body ? { "content-type": "application/json" } : {}),
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* SSE 或非 JSON */
  }
  return { status: res.status, json, text };
}

async function login(email, password) {
  const j = makeJar();
  const csrfRes = await fetch(url("/api/auth/csrf"), { headers: { "user-agent": UA } });
  j.from(csrfRes);
  const { csrfToken } = await csrfRes.json();
  const loginRes = await fetch(url("/api/auth/callback/credentials"), {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      "user-agent": UA,
      cookie: j.cookie(),
      origin: BASE,
      referer: url("/login"),
    },
    body: new URLSearchParams({
      csrfToken,
      email,
      password,
      callbackUrl: `${BASE}/`,
      json: "true",
    }),
    redirect: "manual",
  });
  j.from(loginRes);
  const ok = [...j.jar.keys()].some((k) => /session-token$/.test(k));
  return { j, ok };
}

async function drainSSE(res) {
  // 助手接口是 SSE：读完流，确保服务端把 AiCallLog 写完再返回
  try {
    const reader = res.body?.getReader();
    if (!reader) return;
    const dec = new TextDecoder();
    let acc = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      acc += dec.decode(value, { stream: true });
      if (acc.length > 200_000) break;
    }
  } catch {
    /* 断开就算了，服务端多半已落库 */
  }
}

async function seedAccount(acc) {
  console.log(`\n========== ${acc.label}（${acc.email}） ==========`);
  const { j, ok } = await login(acc.email, acc.password);
  if (!ok) {
    console.error(`登录失败：${acc.email}`);
    return;
  }
  console.log("登录 OK");

  // 签到
  const signin = await api(j, "/api/signin", { method: "POST", body: "{}" });
  console.log("签到", signin.status, JSON.stringify(signin.json?.data ?? signin.json).slice(0, 120));

  // 作答 24 题（轮选 A/B/C/D，天然带错题）
  const paperRes = await api(j, `/api/papers/${PAPER}`);
  const paper = paperRes.json?.data ?? paperRes.json;
  const qs = (paper?.sections ?? []).flatMap((s) =>
    (s.passages ?? []).flatMap((p) => p.questions ?? []),
  );
  const picked = qs.filter((q) => (q.options ?? []).length > 0).slice(0, 24);
  if (picked.length) {
    const CYCLE = ["A", "B", "C", "D"];
    const answers = picked.map((q, i) => ({ questionId: q.id, choice: CYCLE[i % 4] }));
    const submit = await api(j, "/api/answers/batch", {
      method: "POST",
      body: JSON.stringify({ answers }),
    });
    const r = submit.json?.data ?? submit.json;
    console.log("作答", submit.status, `${r?.correctCount ?? "?"}/${r?.total ?? answers.length}`);
  }

  // 收藏 4 题（接口是切换，先读列表防翻回）
  const favList = await api(j, "/api/favorites");
  const favText = favList.text ?? "";
  for (const q of picked.slice(0, 4)) {
    if (favText.includes(q.id)) continue;
    const fav = await api(j, `/api/favorites/${encodeURIComponent(q.id)}`, { method: "POST" });
    console.log("收藏", q.id.slice(-6), fav.status);
  }

  // 生词
  let added = 0;
  for (const word of acc.words) {
    const look = await api(j, "/api/lookup", { method: "POST", body: JSON.stringify({ word }) });
    const entry = look.json?.data?.entry ?? look.json?.entry;
    const definitions = (entry?.definitions ?? []).map((d) => ({ pos: d.pos ?? "", zh: d.zh ?? "" }));
    if (!definitions.length) continue;
    const post = await api(j, "/api/vocab", {
      method: "POST",
      body: JSON.stringify({
        word,
        phonetic: entry?.phonetic ?? null,
        definitions,
        sourceContext: `从 ${PAPER} 的阅读里点到的词`,
      }),
    });
    if (post.status < 400) added += 1;
  }
  console.log(`生词 ${added}/${acc.words.length}`);

  // 创作 2 条
  for (const payload of [
    {
      kind: "novel",
      sourceText: "小溪流下去，绕山岨流，约三里便汇入茶峒的大河。",
      options: { style: "literary", audience: "general" },
    },
    {
      kind: "video",
      sourceText: "家家户户贴春联，孩子们等着压岁钱。",
      options: { platform: "tiktok", duration: 30 },
    },
  ]) {
    const c = await api(j, "/api/create/generate", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    console.log("创作", payload.kind, c.status);
  }

  // AI 助手：打真实工具环，让服务端记 toolCalls
  for (let i = 0; i < acc.assistantTurns; i++) {
    const p = ASSISTANT_PROMPTS[i % ASSISTANT_PROMPTS.length];
    const res = await fetch(url("/api/ai/assistant"), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "user-agent": UA,
        cookie: j.cookie(),
        accept: "text/event-stream",
      },
      body: JSON.stringify({
        scope: p.scope,
        messages: [{ role: "user", content: p.text }],
      }),
    });
    await drainSSE(res);
    console.log(`助手 #${i + 1} [${p.scope}] HTTP ${res.status}`);
  }

  // MCP JSON-RPC tools/call
  for (const name of MCP_TOOLS) {
    const res = await api(j, "/api/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: name,
        method: "tools/call",
        params: { name, arguments: {} },
      }),
    });
    console.log(`MCP ${name}`, res.status);
  }

  // 学习 Agent 工作流（agent-planner）
  const agent = await fetch(url("/api/insights/agent"), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "user-agent": UA,
      cookie: j.cookie(),
      accept: "text/event-stream",
    },
    body: JSON.stringify({ scope: "insights" }),
  });
  await drainSSE(agent);
  console.log("学习 Agent", agent.status);

  // 复核
  const stats = await api(j, "/api/me/stats");
  const s = stats.json?.data ?? stats.json;
  console.log(
    `复核：生词 ${s?.vocabTotal ?? "?"} · 作答 ${s?.answeredCount ?? "?"} · 正确率 ${s?.accuracy ?? "?"}% · 收藏 ${s?.favoriteCount ?? "?"}`,
  );
}

async function main() {
  console.log(`目标 ${BASE}  sharecode=${SC}`);
  for (const acc of ACCOUNTS) {
    await seedAccount(acc);
  }
  console.log("\n线上演示数据补充完成");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
