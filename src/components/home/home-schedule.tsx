"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { HomeLang } from "./home-copy";

/**
 * 首页 Hero 右栏：可编辑的今日学习日程。
 *
 * 设计参考学习手账：Day 标签 + 日期 + 连续天数、进度条、按「早上 / 下午 / 晚上」
 * 分段的勾选任务；每个时段和任务都能改颜色，编辑模式可改标题、时长、备注、
 * 增删任务与时段。改动实时写入 localStorage，下次打开还在。
 *
 * 数据只在客户端持久化：SSR 首屏渲染当前语言的默认日程，挂载后若有本地记录
 * 再替换，不会出现服务端 / 客户端 HTML 不一致。
 */

type Hue = "rose" | "amber" | "jade" | "sky" | "indigo" | "plum";
type Part = "morning" | "afternoon" | "evening";
type CSSVars = CSSProperties & Record<`--${string}`, string | number>;

const HUE_ORDER: Hue[] = ["rose", "amber", "jade", "sky", "indigo", "plum"];

const HUES: Record<Hue, { solid: string; tint: string; ink: string }> = {
  rose: { solid: "#d9687e", tint: "#fce8ed", ink: "#a33d57" },
  amber: { solid: "#c49332", tint: "#fbf0d4", ink: "#835d1a" },
  jade: { solid: "#3f8f6b", tint: "#e3f3ea", ink: "#2b6649" },
  sky: { solid: "#4f8bb0", tint: "#e4f1f8", ink: "#2f5d7a" },
  indigo: { solid: "#6f74c9", tint: "#eceffb", ink: "#444a94" },
  plum: { solid: "#9b63b5", tint: "#f3e9f9", ink: "#684078" },
};

const HUE_NAMES: Record<HomeLang, Record<Hue, string>> = {
  zh: { rose: "玫红", amber: "暖黄", jade: "青绿", sky: "湖蓝", indigo: "靛紫", plum: "丁香" },
  en: { rose: "Rose", amber: "Amber", jade: "Jade", sky: "Sky", indigo: "Indigo", plum: "Plum" },
};

const STORE_KEY = "cet.home.schedule.v1";

type ScheduleItem = {
  id: string;
  title: string;
  minutes: string;
  note: string;
  done: boolean;
  color: Hue;
};

type ScheduleGroup = {
  id: string;
  part: Part;
  label: string;
  color: Hue;
  items: ScheduleItem[];
};

type ScheduleData = {
  badge: string;
  streak: number;
  title: string;
  subtitle: string;
  groups: ScheduleGroup[];
};

const UI = {
  zh: {
    aria: "今日学习日程",
    today: "今天",
    about: (m: number) => `约 ${m} 分钟`,
    mins: (m: number) => (m > 0 ? `${m} 分钟` : ""),
    streakPre: "连续 ",
    streakUnit: " 天",
    streak: (n: number) => `连续 ${n} 天`,
    doneOf: (d: number, t: number) => `已完成 ${d} / ${t} 项`,
    edit: "编辑日程",
    finish: "完成",
    addItem: "添加任务",
    addGroup: "添加时段",
    reset: "恢复默认",
    resetAsk: "恢复默认日程？当前编辑的内容会被清空。",
    delItem: "删除任务",
    delGroup: "删除这个时段",
    color: "修改颜色",
    cancel: "收起颜色",
    newItem: "新任务",
    newMinutes: "15 分钟",
    newGroupLabel: "晚上",
    itemTitle: "任务名称",
    itemMinutes: "时长",
    itemNote: "补充说明（可留空）",
    groupLabel: "时段名称",
    todo: "未完成",
    done: "已完成",
    badgeLabel: "Day 标签",
    streakLabel: "连续天数",
    titleLabel: "日程标题",
    subLabel: "日程说明",
    partNames: { morning: "早上", afternoon: "下午", evening: "晚上" } as Record<Part, string>,
  },
  en: {
    aria: "Today's study schedule",
    today: "Today",
    about: (m: number) => `about ${m} min`,
    mins: (m: number) => (m > 0 ? `${m} min` : ""),
    streakPre: "Streak ",
    streakUnit: " days",
    streak: (n: number) => `Streak ${n} day${n === 1 ? "" : "s"}`,
    doneOf: (d: number, t: number) => `${d} of ${t} done`,
    edit: "Edit plan",
    finish: "Done",
    addItem: "Add task",
    addGroup: "Add session",
    reset: "Reset to default",
    resetAsk: "Reset to the default plan? Your current edits will be cleared.",
    delItem: "Delete task",
    delGroup: "Delete this session",
    color: "Change colour",
    cancel: "Close colours",
    newItem: "New task",
    newMinutes: "15 min",
    newGroupLabel: "Evening",
    itemTitle: "Task name",
    itemMinutes: "Duration",
    itemNote: "Notes (optional)",
    groupLabel: "Session name",
    todo: "not done",
    done: "done",
    badgeLabel: "Day badge",
    streakLabel: "Streak days",
    titleLabel: "Plan title",
    subLabel: "Plan summary",
    partNames: { morning: "Morning", afternoon: "Afternoon", evening: "Evening" } as Record<Part, string>,
  },
} as const;

function makeDefault(lang: HomeLang): ScheduleData {
  if (lang === "en") {
    return {
      badge: "Day 107",
      streak: 1,
      title: "《The Dinosaurs Next Door》Day 1 of 3",
      subtitle: "Three days, one book (1/3 a day) · Grammar Unit 47: What / Which / How",
      groups: [
        {
          id: "g-morning",
          part: "morning",
          label: "Morning",
          color: "amber",
          items: [
            {
              id: "i-listen",
              title: "Little Fox listening warm-up",
              minutes: "10 min",
              note: "Listen once blind, then read along with subtitles once.",
              done: false,
              color: "amber",
            },
            {
              id: "i-words",
              title: "Copy & memorise new words",
              minutes: "10 min",
              note: "neighbor · dinosaur · mysterious / strange · peek · roar / stomp",
              done: false,
              color: "amber",
            },
          ],
        },
        {
          id: "g-afternoon",
          part: "afternoon",
          label: "Afternoon",
          color: "rose",
          items: [
            {
              id: "i-read",
              title: "Close read 1/3: The Neighbours Next Door",
              minutes: "15–20 min",
              note: "",
              done: false,
              color: "rose",
            },
            {
              id: "i-grammar",
              title: "Grammar Unit 47: What / Which / How questions",
              minutes: "about 15 min",
              note: "",
              done: false,
              color: "rose",
            },
            {
              id: "i-writing",
              title: "Writing: The Strange New Neighbors",
              minutes: "about 20 min",
              note: "",
              done: false,
              color: "rose",
            },
          ],
        },
      ],
    };
  }

  return {
    badge: "Day 107",
    streak: 1,
    title: "《The Dinosaurs Next Door》前 1/3 启航日",
    subtitle: "三天精读一本（每天 1/3）· 语法 Unit 47：What / Which / How",
    groups: [
      {
        id: "g-morning",
        part: "morning",
        label: "早上",
        color: "amber",
        items: [
          {
            id: "i-listen",
            title: "Little Fox 听力磨耳朵",
            minutes: "10 分钟",
            note: "盲听 1 遍，再开字幕朗读跟读 1 遍。",
            done: false,
            color: "amber",
          },
          {
            id: "i-words",
            title: "生词抄写与背诵",
            minutes: "10 分钟",
            note: "neighbor · dinosaur · mysterious / strange · peek · roar / stomp",
            done: false,
            color: "amber",
          },
        ],
      },
      {
        id: "g-afternoon",
        part: "afternoon",
        label: "下午",
        color: "rose",
        items: [
          {
            id: "i-read",
            title: "精读前 1/3：搬进隔壁的「怪邻居」",
            minutes: "15–20 分钟",
            note: "",
            done: false,
            color: "rose",
          },
          {
            id: "i-grammar",
            title: "语法 Unit 47：What / Which / How 提问",
            minutes: "约 15 分钟",
            note: "",
            done: false,
            color: "rose",
          },
          {
            id: "i-writing",
            title: "主题写作《The Strange New Neighbors》",
            minutes: "约 20 分钟",
            note: "",
            done: false,
            color: "rose",
          },
        ],
      },
    ],
  };
}

function parseMinutes(text: string): number {
  const nums = text.match(/\d+/g);
  if (!nums || !nums.length) return 0;
  return Math.max(...nums.map((n) => parseInt(n, 10) || 0));
}

function formatToday(lang: HomeLang): string {
  const d = new Date();
  if (lang === "en") {
    const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getDay()];
    const mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()];
    return `Today · ${d.getDate()} ${mon} · ${wd}`;
  }
  const wd = ["日", "一", "二", "三", "四", "五", "六"][d.getDay()];
  return `今天 · ${d.getMonth() + 1}月${d.getDate()}日 · 周${wd}`;
}

function isValidData(v: unknown): v is ScheduleData {
  if (!v || typeof v !== "object") return false;
  const d = v as Partial<ScheduleData>;
  return (
    typeof d.badge === "string" &&
    typeof d.title === "string" &&
    typeof d.subtitle === "string" &&
    typeof d.streak === "number" &&
    Array.isArray(d.groups)
  );
}

function sanitizeColor(v: unknown): Hue {
  return typeof v === "string" && HUE_ORDER.includes(v as Hue) ? (v as Hue) : "amber";
}

function sanitizePart(v: unknown): Part {
  return v === "morning" || v === "afternoon" || v === "evening" ? v : "afternoon";
}

/** 读取旧记录时逐字段兜底，避免手工改坏 localStorage 把整张卡打崩 */
function normalize(raw: ScheduleData): ScheduleData {
  return {
    badge: String(raw.badge ?? ""),
    streak: Number.isFinite(raw.streak) ? Math.max(0, Math.floor(raw.streak)) : 0,
    title: String(raw.title ?? ""),
    subtitle: String(raw.subtitle ?? ""),
    groups: raw.groups.map((g, gi) => ({
      id: String(g?.id ?? `g-${gi}`),
      part: sanitizePart(g?.part),
      label: String(g?.label ?? ""),
      color: sanitizeColor(g?.color),
      items: Array.isArray(g?.items)
        ? g.items.map((it, ii) => ({
            id: String(it?.id ?? `i-${gi}-${ii}`),
            title: String(it?.title ?? ""),
            minutes: String(it?.minutes ?? ""),
            note: String(it?.note ?? ""),
            done: Boolean(it?.done),
            color: sanitizeColor(it?.color),
          }))
        : [],
    })),
  };
}

function PartIcon({ part }: { part: Part }) {
  const common = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  if (part === "morning") {
    return (
      <svg {...common}>
        <path d="M4 18.5h16" />
        <path d="M7.5 18.5a4.5 4.5 0 0 1 9 0" />
        <path d="M12 6.5V4M5.6 9.6 4.2 8.2M18.4 9.6l1.4-1.4M2.8 14h1.6M19.6 14h1.6" />
      </svg>
    );
  }
  if (part === "afternoon") {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M19.5 14.6A8 8 0 0 1 9.4 4.5a8 8 0 1 0 10.1 10.1Z" />
    </svg>
  );
}

function FlameIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="sched-streak-ic">
      <path
        d="M8.3 1.6c.4 2-.4 3-1.3 4.2-.8 1-1.6 2-1.6 3.5a4.6 4.6 0 0 0 9.2 0c0-2-1.1-3.3-2-4.4-.5-.6-.7-1.2-.6-1.9-1.3.3-2 .9-2.5 1.7-.3-1.1-.6-2.1-1.2-3.1Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function HomeSchedule({ lang }: { lang: HomeLang }) {
  const ui = UI[lang];
  const [data, setData] = useState<ScheduleData>(() => makeDefault(lang));
  const [editing, setEditing] = useState(false);
  const [palette, setPalette] = useState<{ scope: "group" | "item"; id: string } | null>(null);
  const [todayText, setTodayText] = useState("");
  const touchedRef = useRef(false);

  // 首次挂载：恢复本地记录；同时把日期换成客户端真实「今天」避免 SSR/CSR 不一致
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (isValidData(parsed)) {
          touchedRef.current = true;
          setData(normalize(parsed));
        }
      }
    } catch {
      /* 读不了 localStorage 就用默认日程 */
    }
    setTodayText(formatToday(lang));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 语言切换：用户没改过日程时，默认日程跟着语言换一套
  useEffect(() => {
    setTodayText(formatToday(lang));
    if (touchedRef.current) return;
    setData(makeDefault(lang));
  }, [lang]);

  const commit = useCallback((next: ScheduleData) => {
    touchedRef.current = true;
    setData(next);
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify(next));
    } catch {
      /* 隐私模式下写不进去就只在本页生效 */
    }
  }, []);

  const patch = useCallback(
    (fn: (d: ScheduleData) => ScheduleData) => {
      commit(fn(data));
    },
    [commit, data],
  );

  const updateRoot = (fields: Partial<Pick<ScheduleData, "badge" | "streak" | "title" | "subtitle">>) =>
    patch((d) => ({ ...d, ...fields }));

  const toggleItem = (gid: string, iid: string) =>
    patch((d) => ({
      ...d,
      groups: d.groups.map((g) =>
        g.id === gid
          ? { ...g, items: g.items.map((it) => (it.id === iid ? { ...it, done: !it.done } : it)) }
          : g,
      ),
    }));

  const updateItem = (gid: string, iid: string, fields: Partial<ScheduleItem>) =>
    patch((d) => ({
      ...d,
      groups: d.groups.map((g) =>
        g.id === gid
          ? { ...g, items: g.items.map((it) => (it.id === iid ? { ...it, ...fields } : it)) }
          : g,
      ),
    }));

  const updateGroup = (gid: string, fields: Partial<ScheduleGroup>) =>
    patch((d) => ({
      ...d,
      groups: d.groups.map((g) => (g.id === gid ? { ...g, ...fields } : g)),
    }));

  const addItem = (gid: string) =>
    patch((d) => ({
      ...d,
      groups: d.groups.map((g) =>
        g.id === gid
          ? {
              ...g,
              items: [
                ...g.items,
                {
                  id: `i-${Date.now().toString(36)}`,
                  title: ui.newItem,
                  minutes: ui.newMinutes,
                  note: "",
                  done: false,
                  color: g.color,
                },
              ],
            }
          : g,
      ),
    }));

  const removeItem = (gid: string, iid: string) =>
    patch((d) => ({
      ...d,
      groups: d.groups.map((g) =>
        g.id === gid ? { ...g, items: g.items.filter((it) => it.id !== iid) } : g,
      ),
    }));

  const addGroup = () => {
    const used = data.groups.map((g) => g.part);
    const part: Part = used.includes("evening") ? "afternoon" : "evening";
    const color: Hue = used.includes("evening") ? "sky" : "indigo";
    patch((d) => ({
      ...d,
      groups: [
        ...d.groups,
        {
          id: `g-${Date.now().toString(36)}`,
          part,
          label: ui.partNames[part],
          color,
          items: [],
        },
      ],
    }));
  };

  const removeGroup = (gid: string) => {
    patch((d) => ({ ...d, groups: d.groups.filter((g) => g.id !== gid) }));
    setPalette(null);
  };

  const applyColor = (scope: "group" | "item", id: string, hue: Hue) => {
    if (scope === "group") {
      patch((d) => ({
        ...d,
        groups: d.groups.map((g) =>
          g.id === id ? { ...g, color: hue, items: g.items.map((it) => ({ ...it, color: hue })) } : g,
        ),
      }));
    } else {
      patch((d) => ({
        ...d,
        groups: d.groups.map((g) => ({
          ...g,
          items: g.items.map((it) => (it.id === id ? { ...it, color: hue } : it)),
        })),
      }));
    }
    setPalette(null);
  };

  const resetAll = () => {
    if (typeof window !== "undefined" && !window.confirm(ui.resetAsk)) return;
    try {
      window.localStorage.removeItem(STORE_KEY);
    } catch {
      /* ignore */
    }
    touchedRef.current = false;
    setData(makeDefault(lang));
    setEditing(false);
    setPalette(null);
  };

  const stats = useMemo(() => {
    const items = data.groups.flatMap((g) => g.items);
    const total = items.length;
    const done = items.filter((it) => it.done).length;
    const minutes = items.reduce((sum, it) => sum + parseMinutes(it.minutes), 0);
    return { total, done, pct: total ? Math.round((done / total) * 100) : 0, minutes };
  }, [data]);

  const hueNames = HUE_NAMES[lang];

  return (
    <aside className="sched-card" aria-label={ui.aria}>
      {/* 手账装饰：右上暖黄色块、星星、粉点与爱心，不抢内容 */}
      <span className="sched-deco sched-deco--wash" aria-hidden="true" />
      <span className="sched-deco sched-deco--dot" aria-hidden="true" />
      <span className="sched-deco sched-deco--heart" aria-hidden="true" />
      <svg className="sched-deco sched-deco--star" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M12 2.6l2.5 6.4 6.8.4-5.3 4.2 1.8 6.6L12 16.5 6.2 20.2l1.8-6.6L2.7 9.4l6.8-.4Z"
          fill="currentColor"
        />
      </svg>

      <div className="relative z-[1] flex h-full flex-col">
        {/* 顶行：Day 标签 / 日期 / 连续天数 / 编辑按钮 */}
        <div className="flex items-center justify-between gap-2">
          {editing ? (
            <input
              className="sched-input sched-badge-in"
              value={data.badge}
              onChange={(e) => updateRoot({ badge: e.target.value })}
              aria-label={ui.badgeLabel}
              placeholder="Day 1"
            />
          ) : (
            <span className="sched-badge">{data.badge || "Day 1"}</span>
          )}
          <button
            type="button"
            className={`sched-edit${editing ? " is-on" : ""}`}
            onClick={() => {
              setEditing((v) => !v);
              setPalette(null);
            }}
          >
            {editing ? ui.finish : ui.edit}
          </button>
        </div>
        <div className="sched-meta">
          <span className="sched-date">
            {(todayText || ui.today) + (stats.minutes > 0 ? ` · ${ui.about(stats.minutes)}` : "")}
          </span>
          <span className="sched-streak">
            <FlameIcon />
            {editing ? (
              <>
                {ui.streakPre}
                <input
                  className="sched-input sched-streak-in"
                  inputMode="numeric"
                  value={data.streak}
                  onChange={(e) =>
                    updateRoot({ streak: Math.max(0, parseInt(e.target.value.replace(/\D/g, ""), 10) || 0) })
                  }
                  aria-label={ui.streakLabel}
                />
                {ui.streakUnit}
              </>
            ) : (
              ui.streak(data.streak)
            )}
          </span>
        </div>

        {/* 标题与说明 */}
        {editing ? (
          <div className="mt-2.5 space-y-1.5">
            <input
              className="sched-input sched-title-in"
              value={data.title}
              onChange={(e) => updateRoot({ title: e.target.value })}
              aria-label={ui.titleLabel}
            />
            <input
              className="sched-input sched-sub-in"
              value={data.subtitle}
              onChange={(e) => updateRoot({ subtitle: e.target.value })}
              aria-label={ui.subLabel}
            />
          </div>
        ) : (
          <>
            <h3 className="sched-title">{data.title}</h3>
            {data.subtitle && <p className="sched-sub">{data.subtitle}</p>}
          </>
        )}

        {/* 总进度 */}
        <div className="sched-progress">
          <div className="flex items-baseline justify-between gap-2">
            <span className="sched-progress-tx">{ui.doneOf(stats.done, stats.total)}</span>
            <span className="sched-progress-pct">{stats.pct}%</span>
          </div>
          <div
            className="sched-bar"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={stats.pct}
          >
            <span style={{ width: `${stats.pct}%` }} />
          </div>
        </div>

        {/* 时段与任务 */}
        <div className="sched-groups">
          {data.groups.map((g) => {
            const h = HUES[g.color];
            const items = g.items;
            const gDone = items.filter((it) => it.done).length;
            const gMins = items.reduce((sum, it) => sum + parseMinutes(it.minutes), 0);
            return (
              <section
                key={g.id}
                className="sched-group"
                style={{ "--sc": h.solid, "--sc-tint": h.tint, "--sc-ink": h.ink } as CSSVars}
                aria-label={g.label}
              >
                <div className="sched-group-head">
                  <span className="sched-part-ic">
                    <PartIcon part={g.part} />
                  </span>
                  {editing ? (
                    <input
                      className="sched-input sched-group-in"
                      value={g.label}
                      onChange={(e) => updateGroup(g.id, { label: e.target.value })}
                      aria-label={ui.groupLabel}
                    />
                  ) : (
                    <span className="sched-group-tag">{g.label}</span>
                  )}
                  {gMins > 0 && <span className="sched-group-mins">{ui.mins(gMins)}</span>}
                  <span className="sched-group-count">
                    {gDone}/{items.length}
                  </span>
                  <button
                    type="button"
                    className="sched-dot-btn"
                    style={{ background: h.solid }}
                    aria-label={`${ui.color} · ${g.label}`}
                    aria-expanded={palette?.scope === "group" && palette.id === g.id}
                    onClick={() =>
                      setPalette((p) =>
                        p && p.scope === "group" && p.id === g.id ? null : { scope: "group", id: g.id },
                      )
                    }
                  />
                  {editing && (
                    <button
                      type="button"
                      className="sched-del"
                      title={ui.delGroup}
                      aria-label={ui.delGroup}
                      onClick={() => removeGroup(g.id)}
                    >
                      ×
                    </button>
                  )}
                </div>

                {palette && palette.scope === "group" && palette.id === g.id && (
                  <div className="sched-swatches" role="listbox" aria-label={ui.color}>
                    {HUE_ORDER.map((hue) => (
                      <button
                        key={hue}
                        type="button"
                        role="option"
                        aria-selected={hue === g.color}
                        className={`sched-swatch${hue === g.color ? " is-on" : ""}`}
                        style={{ background: HUES[hue].solid }}
                        title={hueNames[hue]}
                        aria-label={hueNames[hue]}
                        onClick={() => applyColor("group", g.id, hue)}
                      />
                    ))}
                    <button
                      type="button"
                      className="sched-swatch-close"
                      aria-label={ui.cancel}
                      onClick={() => setPalette(null)}
                    >
                      ×
                    </button>
                  </div>
                )}

                <ul className="sched-items">
                  {items.map((it) => {
                    const ih = HUES[it.color];
                    const open = palette?.scope === "item" && palette.id === it.id;
                    return (
                      <li
                        key={it.id}
                        className="sched-item"
                        style={{ "--sc": ih.solid, "--sc-tint": ih.tint, "--sc-ink": ih.ink } as CSSVars}
                      >
                        <div className="sched-item-row">
                          <button
                            type="button"
                            className={`sched-check${it.done ? " is-done" : ""}`}
                            aria-pressed={it.done}
                            aria-label={`${it.title}（${it.done ? ui.done : ui.todo}）`}
                            onClick={() => toggleItem(g.id, it.id)}
                          >
                            {it.done && (
                              <svg viewBox="0 0 16 16" aria-hidden="true">
                                <path
                                  d="m3.4 8.4 3 3 6.2-6.6"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                />
                              </svg>
                            )}
                          </button>

                          <div className="min-w-0 flex-1">
                            {editing ? (
                              <>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <input
                                    className="sched-input sched-item-title-in"
                                    value={it.title}
                                    onChange={(e) => updateItem(g.id, it.id, { title: e.target.value })}
                                    aria-label={ui.itemTitle}
                                  />
                                  <input
                                    className="sched-input sched-item-min-in"
                                    value={it.minutes}
                                    onChange={(e) => updateItem(g.id, it.id, { minutes: e.target.value })}
                                    aria-label={ui.itemMinutes}
                                  />
                                  <button
                                    type="button"
                                    className="sched-dot-btn sched-dot-btn--sm"
                                    style={{ background: ih.solid }}
                                    aria-label={ui.color}
                                    aria-expanded={open}
                                    onClick={() => setPalette(open ? null : { scope: "item", id: it.id })}
                                  />
                                </div>
                                <input
                                  className="sched-input sched-item-note-in"
                                  placeholder={ui.itemNote}
                                  value={it.note}
                                  onChange={(e) => updateItem(g.id, it.id, { note: e.target.value })}
                                  aria-label={ui.itemNote}
                                />
                              </>
                            ) : (
                              <>
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                  <span className={`sched-item-title${it.done ? " is-done" : ""}`}>
                                    {it.title}
                                  </span>
                                  {it.minutes && <span className="sched-pill">{it.minutes}</span>}
                                  <button
                                    type="button"
                                    className="sched-dot-btn sched-dot-btn--sm"
                                    style={{ background: ih.solid }}
                                    aria-label={`${ui.color} · ${it.title}`}
                                    aria-expanded={open}
                                    onClick={() => setPalette(open ? null : { scope: "item", id: it.id })}
                                  />
                                </div>
                                {it.note && <p className="sched-item-note">{it.note}</p>}
                              </>
                            )}
                          </div>

                          {editing && (
                            <button
                              type="button"
                              className="sched-del"
                              title={ui.delItem}
                              aria-label={ui.delItem}
                              onClick={() => removeItem(g.id, it.id)}
                            >
                              ×
                            </button>
                          )}
                        </div>

                        {open && (
                          <div className="sched-swatches sched-swatches--item" role="listbox" aria-label={ui.color}>
                            {HUE_ORDER.map((hue) => (
                              <button
                                key={hue}
                                type="button"
                                role="option"
                                aria-selected={hue === it.color}
                                className={`sched-swatch${hue === it.color ? " is-on" : ""}`}
                                style={{ background: HUES[hue].solid }}
                                title={hueNames[hue]}
                                aria-label={hueNames[hue]}
                                onClick={() => applyColor("item", it.id, hue)}
                              />
                            ))}
                            <button
                              type="button"
                              className="sched-swatch-close"
                              aria-label={ui.cancel}
                              onClick={() => setPalette(null)}
                            >
                              ×
                            </button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>

                {editing && (
                  <button type="button" className="sched-add" onClick={() => addItem(g.id)}>
                    + {ui.addItem}
                  </button>
                )}
              </section>
            );
          })}
        </div>

        {editing && (
          <div className="sched-foot">
            <button type="button" className="sched-add" onClick={addGroup}>
              + {ui.addGroup}
            </button>
            <button type="button" className="sched-reset" onClick={resetAll}>
              {ui.reset}
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
