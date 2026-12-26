import { Link } from "next-view-transitions";
import { SiteHeader } from "@/components/site-header";
import { auth } from "@/lib/auth";
import { loadVocabAnalytics, type VocabAnalytics } from "@/lib/vocab-analytics";
import { BadgeIcon, BannerArt, MilestonePath, MilestoneRow } from "@/components/arcade/arcade-art";
import {
  IconGameVocab,
  IconGameBlast,
  IconGameMole,
  IconGameSnake,
  IconGameGuard,
  IconGameMemory,
  IconGameSpell,
  IconGameFlappy,
  IconGameDictation,
  IconGameListen,
  IconGameSprint,
  IconGameReading,
  IconGameSentence,
  IconGameWriting,
} from "@/components/icons";

export const dynamic = "force-dynamic";

type Tint = "rose" | "sky" | "lilac" | "peach" | "mint";

type Game = {
  href: string;
  title: string;
  desc: string;
  /** 自绘图标组件。原先存 emoji 字符，跨系统字形差异太大 */
  icon: (p: { size?: number; className?: string }) => React.ReactElement;
  tint: Tint;
  /** 底部一行规则提示：说清时长/命数/判定方式，不用星级 */
  meta: string;
};

/**
 * 三个区的划分沿用原来的语义，只是把「一整个大白框装一区」换成了
 * 「区标题 + 每关一张独立卡片」：卡片之间靠留白分开，扫视时一眼一关。
 */
const VOCAB_GAMES: Game[] = [
  {
    href: "/arcade/vocab",
    title: "趣味背单词",
    desc: "释义四选一，答对拉长间隔，答错 10 分钟后再来。",
    icon: IconGameVocab,
    tint: "rose",
    meta: "20 秒一题 · 3 条命",
  },
  {
    href: "/arcade/blast",
    title: "词义消除",
    desc: "点英文再点中文，配对消除；另有 12 关闯关模式，卡片里可切换。",
    icon: IconGameBlast,
    tint: "rose",
    meta: "90 秒 / 12 关 · 连击加分",
  },
  {
    href: "/arcade/mole",
    title: "单词打地鼠",
    desc: "和消除同一批词，但要求眼疾手快：地鼠只冒头两秒。",
    icon: IconGameMole,
    tint: "peach",
    meta: "60 秒 · 只看手速",
  },
  {
    href: "/arcade/snake",
    title: "单词贪吃蛇",
    desc: "照着释义吃掉正确的词，吃错立刻结束。",
    icon: IconGameSnake,
    tint: "mint",
    meta: "吃对变长 · 越吃越快",
  },
  {
    href: "/arcade/guard",
    title: "单词保卫战",
    desc: "照释义打出单词击落陨石，守住下面的城市。",
    icon: IconGameGuard,
    tint: "lilac",
    meta: "打字击落 · 守住 3 座城",
  },
  {
    href: "/arcade/memory",
    title: "翻牌配对",
    desc: "纯记忆：翻开英文卡与中文卡，找出所有配对。",
    icon: IconGameMemory,
    tint: "sky",
    meta: "12 张牌 · 步数越少分越高",
  },
  {
    href: "/arcade/spell",
    title: "拼写达人",
    desc: "看中文释义，把单词一个字母一个字母拼回去。",
    icon: IconGameSpell,
    tint: "lilac",
    meta: "首尾字母提示 · 3 条命",
  },
  {
    href: "/arcade/flappy",
    title: "笨鸟先飞",
    desc: "拍翅膀穿过管道，中途弹单词关，答对才能继续飞。",
    icon: IconGameFlappy,
    tint: "sky",
    meta: "每 3 道管 · 答对续飞",
  },
];

const LISTEN_GAMES: Game[] = [
  {
    href: "/arcade/dictation",
    title: "听写填空",
    desc: "听一整句再写下来，逐词标出拼错与漏写，可 0.85× 慢放。",
    icon: IconGameDictation,
    tint: "mint",
    meta: "8 句 · 逐词判分",
  },
  {
    href: "/arcade/listen",
    title: "听音辨词",
    desc: "听单词发音选释义，练耳朵对单词的敏感度。",
    icon: IconGameListen,
    tint: "peach",
    meta: "10 轮 · 每轮一词",
  },
  {
    href: "/arcade/sprint",
    title: "60 秒快问快答",
    desc: "词义、听音、选词混着来，60 秒里极限连击。",
    icon: IconGameSprint,
    tint: "sky",
    meta: "60 秒 · 三种题型混答",
  },
];

const OUTPUT_GAMES: Game[] = [
  {
    href: "/arcade/reading",
    title: "趣味阅读闯关",
    desc: "从卷库随机抽 5 题，答完即判并给解析。",
    icon: IconGameReading,
    tint: "sky",
    meta: "随机 5 题 · 每题 45 秒",
  },
  {
    href: "/arcade/sentence",
    title: "句子重组",
    desc: "看中文句意，把打乱的英文单词拼回正确语序。",
    icon: IconGameSentence,
    tint: "mint",
    meta: "5 句 · 每句整句判分",
  },
  {
    href: "/arcade/writing",
    title: "趣味写作 / 翻译",
    desc: "当场写、当场批改，逐项给分并指出该改的句子。",
    icon: IconGameWriting,
    tint: "lilac",
    meta: "限时 15 分钟 · 逐项给分",
  },
];

/** 掌握度环：渐变描边 + 发光（stroke-dasharray，不引图表库） */
function ScoreRing({ pct, hasData }: { pct: number; hasData: boolean }) {
  const r = 34;
  const c = 2 * Math.PI * r;
  const len = (Math.max(0, Math.min(100, pct)) / 100) * c;
  return (
    <div className="relative h-[102px] w-[102px] shrink-0">
      <svg viewBox="0 0 84 84" className="h-full w-full -rotate-90" aria-hidden="true">
        <defs>
          <linearGradient id="ringGlow" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--glow-coral)" />
            <stop offset="100%" stopColor="var(--glow-amber)" />
          </linearGradient>
        </defs>
        <circle cx="42" cy="42" r={r} fill="none" stroke="#f3ece2" strokeWidth="8" />
        {hasData && pct > 0 && (
          <circle
            cx="42"
            cy="42"
            r={r}
            fill="none"
            stroke="url(#ringGlow)"
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={`${len} ${c - len}`}
            style={{ filter: "drop-shadow(0 2px 5px rgba(239,109,79,0.4))" }}
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-mono text-[22px] leading-none font-semibold g-ink">
          {hasData ? `${pct}%` : "—"}
        </span>
        <span className="mt-1 text-[10px] font-medium g-mute">已掌握</span>
      </div>
    </div>
  );
}

/** 近 14 天复习量迷你柱：渐变柱 + 顶部光点 */
function MiniTrend({ trend }: { trend: VocabAnalytics["trend"] }) {
  const max = Math.max(...trend.map((t) => t.total), 1);
  const H = 52;
  return (
    <div
      className="flex items-end gap-[4px] border-b border-[#f1ece4] pb-[2px]"
      style={{ height: H }}
      aria-hidden="true"
    >
      {trend.map((t) => {
        const h = t.total ? Math.max(Math.round((t.total / max) * H), 5) : 3;
        return (
          <span
            key={t.key}
            className={`min-w-0 flex-1 ${t.total ? "trend-glow-bar" : "rounded-t-[3px]"}`}
            style={{
              height: h,
              background: t.total ? undefined : "#efe8dd",
            }}
          />
        );
      })}
    </div>
  );
}

/** 闯关卡片：渐变图标块 + 居中标题/说明 + 底部规则药丸 */
function GameCard({ game }: { game: Game }) {
  const Icon = game.icon;
  return (
    <Link href={game.href} className="arc-card">
      {/* 图标颜色跟随 currentColor，由 .arc-emoji 的 tint 渐变决定 */}
      <span className={`arc-emoji arc-tint-${game.tint}`} aria-hidden="true">
        <Icon size={28} />
      </span>
      <span className="arc-card-title">{game.title}</span>
      <span className="arc-card-desc">{game.desc}</span>
      <span className="arc-card-meta">{game.meta}</span>
    </Link>
  );
}

/** 分区：渐变序号 + 标题在卡片之外，卡片各自独立 */
function GameSection({
  index,
  title,
  intro,
  games,
  cols,
}: {
  index: string;
  title: string;
  intro: string;
  games: Game[];
  cols: string;
}) {
  return (
    <section className="mt-11">
      <div className="border-b border-white/60 pb-3">
        <p className="arc-kicker">{index}</p>
        <h2 className="mt-2 font-serif text-[22px] leading-tight g-ink">{title}</h2>
        <p className="mt-1.5 max-w-[68ch] text-[11.5px] leading-[1.75] g-mute">{intro}</p>
      </div>
      <div className={`mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 ${cols}`}>
        {games.map((g) => (
          <GameCard key={g.href} game={g} />
        ))}
      </div>
    </section>
  );
}

export default async function ArcadePage() {
  const session = await auth();
  const userId = session?.user?.id;
  const a = userId ? await loadVocabAnalytics(userId) : null;

  const total = a?.totals.total ?? 0;
  const mastered = a?.totals.mastered ?? 0;
  const pct = total ? Math.round((mastered / total) * 100) : 0;
  const dueToday = a?.totals.dueToday ?? 0;
  const reviewedToday = a?.totals.reviewedToday ?? 0;
  const streakDays = a?.totals.streakDays ?? 0;
  const target = reviewedToday + dueToday;
  const dayPct = target ? Math.round((reviewedToday / target) * 100) : 0;

  const doneRound = reviewedToday > 0;
  const doneDue = dueToday === 0;

  return (
    <div className="min-h-screen">
      <SiteHeader active="arcade" />
      <main className="arcade-skin glass-scope mx-auto w-full max-w-[1180px] px-4 pt-5 pb-16 sm:px-5 sm:pt-7">
        <div className="grid gap-4 lg:grid-cols-12">
          {/* ---------- 主 Banner：暖光斑 hero ---------- */}
          <section className="arc-hero lg:col-span-12">
            <span className="arc-float arc-float-a" aria-hidden="true" />
            <span className="arc-float arc-float-b" aria-hidden="true" />
            <span className="arc-float arc-float-c" aria-hidden="true" />
            <div className="relative flex flex-col-reverse sm:grid sm:grid-cols-[minmax(0,1fr)_320px] sm:items-center">
              <div className="min-w-0 px-6 py-7 sm:px-9 sm:py-9">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="arc-chip">Arcade</span>
                  {userId && streakDays > 0 && (
                    <span className="arc-pill-gold arc-pill">🔥 连续 {streakDays} 天</span>
                  )}
                  {userId && (
                    <span className="arc-pill-jade arc-pill">已掌握 {mastered} 词</span>
                  )}
                </div>
                <h1 className="mt-3.5 font-serif text-[27px] leading-[1.22] g-ink sm:text-[36px]">
                  每一次挑战，都是一次成长
                </h1>
                {/* 题词：用户给定的两句，原句不改。 */}
                <p className="mt-3 max-w-[48ch] text-[12.5px] leading-[1.9] sm:text-[13.5px]">
                  <span className="block g-ink">学海无涯，贵在日积月累；求知有径，始于步履不停。</span>
                  <span className="mt-1 block g-mute">
                    将知识融入挑战，把坚持化作习惯，在点滴积累中厚植语言功底，于循序渐进中遇见更好的自己。
                  </span>
                </p>
                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <Link href="/arcade/vocab" className="btn-tact-lg">
                    开始闯关
                    <span aria-hidden="true">→</span>
                  </Link>
                  <Link href="/create" className="btn-tact-ghost-lg">
                    成为创作者
                  </Link>
                </div>
              </div>
              <div className="h-[136px] sm:h-[248px] sm:pr-5">
                <BannerArt />
              </div>
            </div>
          </section>

          {/* ---------- 数据可视化 ---------- */}
          <section className="card-game flex flex-col p-5 lg:col-span-7">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-[15px] font-semibold g-ink">我的词汇量</h2>
              <Link href="/vocab/stats" className="shrink-0 text-[12px] g-blue hover:underline">
                完整数据面板 ›
              </Link>
            </div>

            {userId && a ? (
              <>
                <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-4">
                  <ScoreRing pct={pct} hasData={total > 0} />
                  <div className="grid min-w-0 flex-1 grid-cols-3 gap-2">
                    {[
                      { label: "词库总量", value: total, unit: "词" },
                      { label: "连续打卡", value: streakDays, unit: "天" },
                      { label: "今日待复习", value: dueToday, unit: "词" },
                    ].map((k) => (
                      <div key={k.label} className="min-w-0">
                        <p className="text-[10.5px] g-mute">{k.label}</p>
                        <p className="mt-1 flex items-baseline gap-0.5">
                          <span className="font-mono text-[21px] leading-none font-semibold g-ink">
                            {k.value}
                          </span>
                          <span className="text-[10.5px] g-mute">{k.unit}</span>
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="mt-5">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-[11.5px] g-mute">今日复习进度</p>
                    <p className="font-mono text-[11.5px] font-semibold g-ink">
                      {reviewedToday} / {target}
                    </p>
                  </div>
                  <div className="bar-glow mt-2">
                    <span style={{ width: dayPct === 0 ? "0%" : `${Math.max(dayPct, 3)}%` }} />
                  </div>
                </div>

                <div className="mt-5">
                  <p className="text-[11.5px] g-mute">近 14 天复习量</p>
                  <div className="mt-2">
                    <MiniTrend trend={a.trend} />
                  </div>
                  {a.totals.logsTotal === 0 && (
                    <p className="mt-2 text-[11px] leading-relaxed g-mute">
                      还没有复习流水，打一关词或复习一次生词，柱子就会长出来。
                    </p>
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-4">
                  <ScoreRing pct={0} hasData={false} />
                  <p className="min-w-0 flex-1 text-[12.5px] leading-[1.85] g-mute">
                    登录后这里会显示你的掌握度环、连续打卡天数和今日待复习量。
                  </p>
                </div>
                <Link href="/login?next=/arcade" className="btn-tact mt-5 self-start">
                  登录查看我的数据
                </Link>
              </>
            )}
          </section>

          {/* ---------- 今日进度 ---------- */}
          <section className="card-game flex flex-col p-5 lg:col-span-5">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-[15px] font-semibold g-ink">今日进度</h2>
              <Link href="/vocab" className="shrink-0 text-[12px] g-blue hover:underline">
                去生词本 ›
              </Link>
            </div>

            <div className="mt-4">
              <div className="bar-glow">
                <span style={{ width: dayPct === 0 ? "0%" : `${Math.max(dayPct, 3)}%` }} />
              </div>
              <p className="mt-2 font-mono text-[11px] font-medium g-mute">
                {userId ? `已完成 ${dayPct}%` : "登录后开始记录"}
              </p>
            </div>

            <ul className="mt-4 space-y-3">
              <CheckRow
                done={doneRound}
                title="打一关背单词"
                hint={userId ? `今日已复习 ${reviewedToday} 次` : "登录后统计"}
              />
              <CheckRow
                done={doneDue}
                title="清掉到期词"
                hint={userId ? (dueToday ? `还有 ${dueToday} 词到期` : "今天没有到期词") : "登录后统计"}
              />
            </ul>

            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <Link href="/arcade/reading" className="mini-tact">
                练一关阅读
              </Link>
              <Link href="/arcade/writing" className="mini-tact">
                写一段批改
              </Link>
            </div>

            <div className="mt-auto pt-4">
              <div className="nudge-glow px-4 py-3.5">
                <p className="text-[12.5px] font-semibold text-[#a4631e]">坚持，让热爱发光 ✦</p>
                <p className="mt-1 text-[11px] leading-[1.7] text-[#9c7a4e]">
                  {userId
                    ? streakDays > 0
                      ? `已连续 ${streakDays} 天，每一份努力都在靠近更大的世界。`
                      : "今天开个头，连续天数就从这里开始算。"
                    : "每一份努力都在靠近更大的世界。"}
                </p>
              </div>
            </div>
          </section>
        </div>

        {/* ---------- 三个分区：卡片各自成块 ---------- */}
        <GameSection
          index="01 / 词汇反应"
          title="同一批词，八种手感"
          intro="都是「词 ↔ 释义」，区别只在动作：认、消、打、吃、拼、翻、飞。想系统地背词不用来这儿——打开「生词本」，那里的「背单词」模式会盯着你的词表连对 3 次才算过。"
          games={VOCAB_GAMES}
          cols="lg:grid-cols-4"
        />

        <GameSection
          index="02 / 听"
          title="把声音变成答案"
          intro="三关共用同一个朗读引擎：听写练「听清 → 写对」，辨词练「听清 → 认义」，快问快答把两者混起来限时考。"
          games={LISTEN_GAMES}
          cols="lg:grid-cols-3"
        />

        <GameSection
          index="03 / 读与写"
          title="从读懂到写出"
          intro="阅读练定位、重组练语序、写作练成篇。三关都会把结果写回错题本与写作批改，不另起一套进度。"
          games={OUTPUT_GAMES}
          cols="lg:grid-cols-3"
        />

        <div className="mt-3.5 grid gap-3.5 lg:grid-cols-12">
          {/* ---------- 里程碑地图 ---------- */}
          <section className="card-game flex flex-col p-5 lg:col-span-7">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-[15px] font-semibold g-ink">掌握度里程碑</h2>
              <span className="font-mono text-[11.5px] g-mute">
                {userId ? `${pct}% · 第 ${Math.min(Math.floor(pct / 25) + 1, 5)} 段` : "登录后点亮"}
              </span>
            </div>
            <p className="mt-1 text-[11.5px] g-mute">每掌握四分之一的词，点亮一个里程碑。</p>

            <div className="mt-3 sm:hidden">
              <MilestoneRow pct={pct} />
            </div>
            <div className="mt-3 hidden h-[116px] sm:block">
              <MilestonePath pct={pct} />
            </div>

            <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
              <Link href="/arcade/vocab" className="btn-tact">
                继续闯关
              </Link>
              <div className="ml-auto flex flex-wrap items-center gap-2">
                <Badge href="/vocab" kind="book" label="生词本" extra={userId ? `${total}` : ""} />
                <Badge href="/leaderboard" kind="rank" label="排行榜" extra="" />
                <Badge href="/mistakes" kind="wrong" label="错题本" extra="" />
              </div>
            </div>
          </section>

          {/* ---------- 创作平台 ---------- */}
          <section className="flex flex-col gap-3.5 lg:col-span-5">
            <Link href="/create/novel" className="card-game tile-game flex min-w-0 items-center gap-3 p-3.5">
              <span className="art-game art-rose h-[64px] w-[64px] shrink-0">
                <svg viewBox="0 0 40 40" className="h-8 w-8" aria-hidden="true">
                  <path d="M8 9c0-1.1.9-2 2-2h9v26H10a2 2 0 0 1-2-2z" fill="#fff" stroke="#b3261e" strokeWidth="1.6" />
                  <path d="M32 9c0-1.1-.9-2-2-2h-9v26h9a2 2 0 0 0 2-2z" fill="#fff" stroke="#b3261e" strokeWidth="1.6" />
                  <path d="M12 14h4M12 19h4M24 14h4M24 19h4" stroke="#e3a9a2" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
              </span>
              <span className="min-w-0">
                <span className="block text-[13.5px] font-semibold g-ink">小说翻译创作</span>
                <span className="mt-0.5 block text-[11px] leading-[1.6] g-mute">
                  中文小说改成英文版，段级对照
                </span>
              </span>
              <span className="ml-auto shrink-0 text-[12px] font-medium text-[#b3261e]">开始 →</span>
            </Link>

            <Link href="/create/video" className="card-game tile-game flex min-w-0 items-center gap-3 p-3.5">
              <span className="art-game art-teal h-[64px] w-[64px] shrink-0">
                <svg viewBox="0 0 40 40" className="h-8 w-8" aria-hidden="true">
                  <rect x="6" y="11" width="24" height="18" rx="4" fill="#fff" stroke="#12805c" strokeWidth="1.6" />
                  <path d="M20 16l6 4-6 4z" fill="#12805c" />
                  <path d="M30 16l4-2v12l-4-2z" fill="#12805c" opacity="0.5" />
                </svg>
              </span>
              <span className="min-w-0">
                <span className="block text-[13.5px] font-semibold g-ink">短视频出海创作</span>
                <span className="mt-0.5 block text-[11px] leading-[1.6] g-mute">
                  口播稿改成 YouTube / TikTok 格式
                </span>
              </span>
              <span className="ml-auto shrink-0 text-[12px] font-medium text-[#12805c]">开始 →</span>
            </Link>

            <Link
              href="/create"
              className="flex flex-wrap items-center gap-2 rounded-[18px] border border-dashed g-line px-4 py-3 text-[12px] g-mute transition-colors hover:border-[#ddd2c4] hover:g-ink"
            >
              作品库：看已经生成的改编稿与发布包
              <span className="ml-auto">→</span>
            </Link>
          </section>
        </div>

        <p className="mx-auto mt-5 max-w-[76ch] text-[11px] leading-[1.8] g-mute">
          数据口径：掌握度、待复习量取自生词本当前快照；连续天数与近 14 天复习量取自复习流水，
          流水自 v2.4 起记录，因此更早的复习不会出现在趋势里。
        </p>
      </main>
    </div>
  );
}

function CheckRow({ done, title, hint }: { done: boolean; title: string; hint: string }) {
  return (
    <li className="flex items-start gap-2.5">
      <span className={`check-glow mt-[1px] shrink-0 ${done ? "is-done" : ""}`}>
        {done && (
          <svg viewBox="0 0 14 14" className="h-[10px] w-[10px]" aria-hidden="true">
            <path
              d="M2.5 7.4l3 3 6-6.4"
              fill="none"
              stroke="#fff"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </span>
      <span className="min-w-0">
        <span className={`block text-[12.5px] ${done ? "g-mute line-through" : "g-ink"}`}>{title}</span>
        <span className="mt-0.5 block text-[10.5px] g-mute">{hint}</span>
      </span>
      <span
        className={`ml-auto shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-medium ${
          done ? "arc-pill-jade arc-pill" : "arc-pill"
        }`}
      >
        {done ? "完成" : "进行中"}
      </span>
    </li>
  );
}

function Badge({
  href,
  kind,
  label,
  extra,
}: {
  href: string;
  kind: "book" | "rank" | "wrong";
  label: string;
  extra: string;
}) {
  return (
    <Link
      href={href}
      className="arc-pill inline-flex items-center gap-1.5 transition-transform hover:-translate-y-[1px]"
    >
      <BadgeIcon kind={kind} />
      <span>{label}</span>
      {extra && <span className="font-mono text-[10.5px]">{extra}</span>}
    </Link>
  );
}
