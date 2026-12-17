/**
 * 星宠伙伴目录 —— 由 scripts/build-pet-assets.py 从 star-pet-language 仓库生成，不要手改。
 *
 * 帧图在 public/pet/<id>/<action>-<i>.webp。每只只保留站点用得到的 5 个姿态：
 *   idle（待机）/ greet（见面）/ interact（被摸）/ drag（被拎起）/ sleep（打盹）。
 * 素材为星宠语仓库自带宠物图；台词取自该仓库 pets.json，文案取自展示厅图鉴。
 */

export type PetAction = "idle" | "greet" | "interact" | "drag" | "sleep";

export type PetDef = {
  id: string;
  name: string;
  no: string;
  en: string;
  element: string;
  accent: string;
  tags: string[];
  desc: string;
  quote: string;
  /** 被摸时说的陪伴台词，取自 pets.json 的 lines */
  lines: string[];
  frames: Record<PetAction, number>;
};

export const PET_ACTIONS: PetAction[] = ["idle", "greet", "interact", "drag", "sleep"];

export const DEFAULT_PET_ID = "tuantuan";

export const PET_CATALOG: PetDef[] = [
  {
    id: "xinghu",
    name: "星狐",
    no: "01",
    en: "STAR FOX",
    element: "星辉",
    accent: "#f2c98a",
    tags: ["温柔", "守夜", "粘人"],
    desc: "从星尘里醒来的小狐狸，尾巴上挂着没送出去的星光。它习惯在你回来后，把今天攒下的第一缕光轻轻放到你手心里。",
    quote: "我把今天的第一缕星光留给你啦～",
    lines: ["我把今天的第一缕星光留给你啦～", "你回来啦！我等了好久好久呢。", "温柔的你，今天也要好好吃饭哦。", "我怕你孤单，所以一直待在这里。", "累了就摸摸我的头吧，我陪你。", "星光糖和烤棉花糖，分你一半～", "不开心的话，我就安静陪着你。", "你的一句话，就是我今天最开心的事。", "要不要一起看看窗外的云？", "别怕，我就坐在你的手边。"],
    frames: { idle: 1, greet: 1, interact: 2, drag: 2, sleep: 1 },
  },
  {
    id: "naitang",
    name: "奶糖",
    no: "02",
    en: "MARSHMALLOW CAT",
    element: "月铃",
    accent: "#f7b5cd",
    tags: ["慵懒", "撒娇", "怕冷"],
    desc: "粉白的长毛小猫，颈间铃铛一响就是一句想你。她会把最软的那块绒毛留着给你当枕头，然后假装自己只是路过。",
    quote: "喵～你终于回来啦，我等得尾巴都坐麻了。",
    lines: ["喵～你终于回来啦，我等得尾巴都坐麻了。", "让我靠一下，就一下下。", "今天也辛苦了，先喝口水好不好？", "我把最软的那块绒毛留给你枕。", "铃铛响一下，就是我在想你一下。", "困了就一起睡吧，我守着你。"],
    frames: { idle: 1, greet: 1, interact: 1, drag: 1, sleep: 1 },
  },
  {
    id: "tuantuan",
    name: "团团",
    no: "03",
    en: "CLOUD SHEEP",
    element: "云绵",
    accent: "#d9cdf7",
    tags: ["安静", "软糯", "慢热"],
    desc: "一朵会咩咩叫的云，头顶小花一直开着。它不催你，也不吵你，只是在你脚边慢慢滚过来，等你弯腰。",
    quote: "咩～云朵一样的我，滚到你脚边啦。",
    lines: ["咩～云朵一样的我，滚到你脚边啦。", "我头上的小花，今天也开得很好哦。", "抱一下嘛，我很轻的。", "你慢慢来，我在这里等你。", "羊毛可以借你揉一揉，限时的。", "咩咩咩，今天也要开心呀。"],
    frames: { idle: 1, greet: 1, interact: 1, drag: 1, sleep: 1 },
  },
  {
    id: "buding",
    name: "布丁",
    no: "04",
    en: "CUSTARD POODLE",
    element: "暖阳",
    accent: "#f5d9a8",
    tags: ["热情", "护主", "话多"],
    desc: "奶油卷毛的小泰迪，尾巴有自己的一套语言。肉干藏在枕头下面，但它觉得你看它一眼，比肉干更值钱。",
    quote: "汪！你回来啦，我尾巴都要摇断了！",
    lines: ["汪！你回来啦，我尾巴都要摇断了！", "今天有没有带肉干？没有也没关系，看你一眼就开心。", "你坐着的时候，我就趴在旁边守着你。", "我不困，我只是眼睛有点小……好吧我困了。", "要不要出去走走？我陪你跑到天边。", "你难过的时候，我就把头搁在你腿上。", "布丁不是甜点，布丁是我！", "我把最喜欢的肉干藏在枕头下面，分你一根。", "你摸摸我的卷毛，我就原地转三圈。", "明天也要一起醒来哦，我等你。"],
    frames: { idle: 1, greet: 1, interact: 1, drag: 1, sleep: 1 },
  },
  {
    id: "keke",
    name: "可可",
    no: "05",
    en: "COCO HAMSTER",
    element: "榛果",
    accent: "#b9d99a",
    tags: ["囤货", "慢生活", "小机灵"],
    desc: "脸颊鼓鼓的圆仓鼠，头顶两片小叶子。它把最大的那颗坚果留给你，并且坚称自己的储备粮只是「刚好够吃」。",
    quote: "我藏了好多好吃的，分你一半！",
    lines: ["我藏了好多好吃的，分你一半！", "瓜子要一颗一颗吃，才香。", "脸颊鼓鼓的？那里是我的储备粮。", "你忙你的，我就在这儿慢慢啃。", "别看我腿短，跑起来很快的。", "困了就睡吧，我帮你看着零食。", "头上的小叶子今天也很精神哦。", "没有什么事是一顿零食解决不了的。", "我把最大的那颗坚果留给你了。", "你回来的时候，记得敲敲我的小房子。"],
    frames: { idle: 1, greet: 1, interact: 1, drag: 1, sleep: 1 },
  },
  {
    id: "meimei",
    name: "莓莓",
    no: "06",
    en: "BERRY BEAR",
    element: "甜品",
    accent: "#ef9fb6",
    tags: ["热情", "大方", "甜甜的"],
    desc: "抱着草莓的小熊，如果你不开心，它就分你一半最甜的草莓。",
    quote: "这颗草莓是我今天最满意的一颗，分你一半——大的那半。",
    lines: ["这颗草莓是我今天最满意的一颗，分你一半——大的那半。", "你要是不开心，就先咬一口，甜的东西能治一半的难过。", "我把草莓藏在枕头下面了，不是小气，是留着等你回来。", "抱一下？我身上有草莓味，比香水好闻。", "今天也要好好吃饭哦，甜点不算饭，我知道的。", "你笑的时候，我头顶这颗草莓会跟着晃，你看见没？"],
    frames: { idle: 1, greet: 1, interact: 1, drag: 1, sleep: 1 },
  },
  {
    id: "paopao",
    name: "泡泡",
    no: "07",
    en: "BUBBLE OTTER",
    element: "海洋",
    accent: "#9fd6bd",
    tags: ["好奇", "聪明", "爱玩水"],
    desc: "会把烦恼装进泡泡的小水獭，吹口气，坏心情就飞走啦。",
    quote: "咕噜——我刚刚吹了一个特别大的泡泡，结果它自己跑掉了。",
    lines: ["咕噜——我刚刚吹了一个特别大的泡泡，结果它自己跑掉了。", "你身上有太阳的味道，比薄荷还好闻。", "别急着做事，先陪我发一分钟呆好不好？", "泡泡破了也没关系，我还能再吹一个。", "我把今天的坏心情都装进泡泡里，让它飞走了。", "你回来的时候，我脖子上的泡泡会亮一下，你看见了吗？"],
    frames: { idle: 1, greet: 1, interact: 1, drag: 1, sleep: 1 },
  },
  {
    id: "yaya",
    name: "芽芽",
    no: "08",
    en: "SPROUT",
    element: "森林",
    accent: "#9dbd77",
    tags: ["元气", "乐观", "爱分享"],
    desc: "来自森林深处的小精灵，头上的叶子会随着心情轻轻摇晃。",
    quote: "早上好呀——我今天又长高了一点点，叶子可以作证。",
    lines: ["早上好呀——我今天又长高了一点点，叶子可以作证。", "森林里最好闻的是下过雨的土，第二好闻的是你。", "我把这片叶子顶在头上，是因为它像我，一直在往上冒。", "不开心的时候可以蹲下来看我，我会一直笑着看你。", "我今天分了一朵小白花给路过的小虫子，它很开心。", "要是你累了，就靠着我坐一会儿，绿色的东西看了不累。"],
    frames: { idle: 1, greet: 1, interact: 1, drag: 1, sleep: 1 },
  },
  {
    id: "yunxi",
    name: "云汐",
    no: "09",
    en: "CLOUD DRAGON",
    element: "云朵",
    accent: "#9fc9e8",
    tags: ["安静", "贴心", "会发光"],
    desc: "来自云墟的小龙，翅膀小小的，却想为你挡住所有的坏心情。",
    quote: "我把今天的云捏成一小块冰，藏在袖子里给你。",
    lines: ["我把今天的云捏成一小块冰，藏在袖子里给你。", "龙也会怕冷的，你手借我一下。", "别看我小，我能把整个房间都喷上霜。", "你呼出的白气，和我的很像。", "下雨的时候我最开心，因为雨是云的眼泪，也是我的。", "等我再长大一点，就背你飞过整片冰原。"],
    frames: { idle: 1, greet: 1, interact: 1, drag: 1, sleep: 1 },
  },
];

const BY_ID = new Map(PET_CATALOG.map((p) => [p.id, p]));

export function getPet(id: string | null | undefined): PetDef {
  return (id && BY_ID.get(id)) || BY_ID.get(DEFAULT_PET_ID) || PET_CATALOG[0];
}

/** 姿态帧地址。超出帧数的下标夹回最后一帧，调用方不必自己判断。 */
export function petFrame(id: string, action: PetAction, index = 0): string {
  const n = getPet(id).frames[action] || 1;
  const i = Math.min(Math.max(0, index), n - 1);
  return `/pet/${getPet(id).id}/${action}-${i}.webp`;
}
