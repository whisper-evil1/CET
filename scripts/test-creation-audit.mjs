/**
 * 创作产出确定性质检单测（npm run test:creation 可挂）。
 * 只打 auditNovelOutput / auditVideoOutput 纯函数，不发模型请求。
 */
import { auditNovelOutput, auditVideoOutput } from "../src/lib/creation.ts";

let failed = 0;
function check(name, cond, detail) {
  if (cond) {
    console.log(`PASS  ${name}`);
  } else {
    failed += 1;
    console.error(`FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

function novel(over = {}) {
  return {
    title: "My Old Home",
    subtitle: "故乡",
    paragraphs: [
      {
        zh: "我冒了严寒，回到相隔二千余里，别了二十余年的故乡去。",
        en: "I braved the bitter cold and set out for my old home, the place I had left more than twenty years ago.",
      },
    ],
    glossary: [{ term: "故乡", gloss: "hometown" }],
    notes: ["long sentence split"],
    wordCount: 22,
    ...over,
  };
}

// ---- novel ----
check("完整产出 0 待修", auditNovelOutput(novel()).length === 0, JSON.stringify(auditNovelOutput(novel())));

check(
  "空段落列表被拦",
  auditNovelOutput(novel({ paragraphs: [] })).includes("没有生成任何段落"),
);

check(
  "漏译英文被计数",
  auditNovelOutput(
    novel({
      paragraphs: [
        { zh: "甲段", en: "ok sentence here" },
        { zh: "乙段", en: "  " },
      ],
    }),
  ).some((i) => i.includes("1 段没有英文译文")),
);

check(
  "Untitled 篇名被拦",
  auditNovelOutput(novel({ title: "Untitled" })).some((i) => i.includes("篇名")),
);

check(
  "译文过短被拦",
  auditNovelOutput(
    novel({
      paragraphs: [
        {
          zh: "这一段中文原文其实挺长的，超过了三十个字符的门槛，后面还要再补一点字数。",
          en: "Too short.",
        },
      ],
    }),
  ).some((i) => i.includes("偏短")),
);

check(
  "正常长度译文不误报",
  !auditNovelOutput(
    novel({
      paragraphs: [
        {
          zh: "这一段中文原文其实挺长的，超过了三十个字符的门槛，后面还要再补一点字数。",
          en: "This English version is definitely long enough to pass the short-translation heuristic check.",
        },
      ],
    }),
  ).some((i) => i.includes("偏短")),
);

check(
  "缺中文对照被拦",
  auditNovelOutput(novel({ paragraphs: [{ zh: "", en: "orphan english line" }] })).some((i) =>
    i.includes("缺中文"),
  ),
);

// ---- video（回归：确认既有规则没被改动） ----
function video(over = {}) {
  return {
    title: "Chengdu Hotpot",
    hooks: ["a", "b", "c"],
    scenes: [{ sec: "0-3s", visual: "x", voiceover: "y", caption: "z" }],
    hashtags: ["#FoodTok"],
    coverText: "cover",
    ...over,
  };
}
check("视频完整产出 0 待修", auditVideoOutput(video()).length === 0);
check(
  "视频标题超长被拦",
  auditVideoOutput(video({ title: "x".repeat(61) })).some((i) => i.includes("超过 60")),
);

console.log(failed === 0 ? "ALL PASS" : `FAILED ${failed}`);
process.exit(failed === 0 ? 0 : 1);
