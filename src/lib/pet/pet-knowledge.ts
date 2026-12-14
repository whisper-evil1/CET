/**
 * 站内功能地图 —— 糯米的「向导」知识来源。
 *
 * 为什么要单独抽一份文件，而不是把页面说明直接塞进提示词：
 *   1. 提示词里写死路由，页面一改就悄悄过期，而且没人会发现。
 *      集中在这里，改动时只动一处，还能被测试直接读。
 *   2. 「带我去 X」需要**真实路由**做导航，不能靠模型自由发挥 ——
 *      模型编一个 /wordbook 出来，点了就是 404。
 *   3. 同一份数据结构既能喂模型，也能渲染成快捷入口，不会两边说法不一致。
 *
 * 维护规则：新增页面就往 features 里加一条，path 必须与 src/app 下真实路由一致。
 */

export type PetFeature = {
  /** 稳定标识，用于模型引用与埋点 */
  key: string;
  /** 真实路由，必须与 src/app 下存在对应 page.tsx */
  path: string;
  /** 口语化的名字，用户可能这么叫它 */
  name: string;
  /** 一句话说清这里能干什么 */
  what: string;
  /** 用户常这么说时该带他去这里（口语别名，喂给模型做意图匹配） */
  alsoKnownAs: string[];
};

export const PET_FEATURES: PetFeature[] = [
  {
    key: "home",
    path: "/",
    name: "首页",
    what: "今天要做什么、最近学了多少，都从这里进",
    alsoKnownAs: ["主页", "首页", "回到首页"],
  },
  {
    key: "papers",
    path: "/papers",
    name: "真题卷",
    what: "历年四六级真题，选一套就能开始练",
    alsoKnownAs: ["真题", "试卷", "刷真题", "套卷"],
  },
  {
    key: "vocab",
    path: "/vocab",
    name: "生词本",
    what: "所有收藏的生词都在这里，按记忆曲线安排复习",
    alsoKnownAs: ["单词", "生词", "词库", "背单词", "复习单词"],
  },
  {
    key: "vocab-stats",
    path: "/vocab/stats",
    name: "词汇统计",
    what: "生词的增长与掌握情况，看得出哪一块还薄",
    alsoKnownAs: ["词汇量", "单词统计", "掌握情况"],
  },
  {
    key: "mistakes",
    path: "/mistakes",
    name: "错题本",
    what: "做错的题都收在这儿，可以按题型重做",
    alsoKnownAs: ["错题", "错题本", "做错的题"],
  },
  {
    key: "insights",
    path: "/insights",
    name: "学习数据",
    what: "正确率、做题节奏、薄弱题型的汇总",
    alsoKnownAs: ["数据", "统计", "学情", "我的水平"],
  },
  {
    key: "favorites",
    path: "/favorites",
    name: "收藏",
    what: "收藏过的文章与题目",
    alsoKnownAs: ["收藏夹", "我收藏的"],
  },
  {
    key: "arcade",
    path: "/arcade",
    name: "闯关",
    what: "用游戏的方式练词、练听力、练写作，十几款小游戏",
    alsoKnownAs: ["小游戏", "游戏", "闯关游戏", "玩一玩"],
  },
  {
    key: "leaderboard",
    path: "/leaderboard",
    name: "排行榜",
    what: "看看这周谁学得最久",
    alsoKnownAs: ["排名", "榜", "排行榜"],
  },
  {
    key: "create",
    path: "/create",
    name: "创作",
    what: "用英语写小说、做短视频，学到的词用出去",
    alsoKnownAs: ["写作", "创作", "写小说"],
  },
  {
    key: "photo",
    path: "/solve/photo",
    name: "拍照搜题",
    what: "拍下纸质题目，直接看解析",
    alsoKnownAs: ["拍照", "扫题", "拍题"],
  },
  {
    key: "profile",
    path: "/profile",
    name: "我的",
    what: "昵称、密码、绑定的手机号",
    alsoKnownAs: ["个人中心", "账号", "设置", "我的资料"],
  },
];

/**
 * 给模型的页面清单（纯文本）。
 * 只喂 name / path / what，不喂 alsoKnownAs —— 别名是给本地匹配用的，
 * 混进提示词会白占 token，还容易让模型以为那就是用户看到的文案。
 */
export function featureDigest(): string {
  return PET_FEATURES.map((f) => `- ${f.name}（${f.path}）：${f.what}`).join("\n");
}

/**
 * 本地兜底匹配：模型没吐 action 时，靠用户原话猜一个页面。
 *
 * 为什么要在本地再猜一遍：
 *   模型偶尔只回文字不给动作（尤其是想「先解释再引导」的时候），
 *   用户明明说了「带我去生词本」，却只得到一段介绍，体验上是断的。
 *   这里按关键词命中最长的那条，命中就给按钮 —— 猜错也只是多一个按钮，不误导。
 */
export function guessFeature(text: string): PetFeature | null {
  const q = text.trim().toLowerCase();
  if (!q) return null;

  let best: { f: PetFeature; len: number } | null = null;
  for (const f of PET_FEATURES) {
    for (const alias of [f.name, ...f.alsoKnownAs]) {
      const a = alias.toLowerCase();
      if (!a || !q.includes(a)) continue;
      // 同名优先取更长的别名：「生词本」比「生词」更具体
      if (!best || a.length > best.len) best = { f, len: a.length };
    }
  }
  return best?.f ?? null;
}

/** 路由是否真实存在：避免把模型编的路径塞给 router.push */
export function isKnownPath(path: string): boolean {
  const p = path.split("?")[0].replace(/\/+$/, "") || "/";
  return PET_FEATURES.some((f) => f.path === p);
}