"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSiteLang } from "./site-lang";
import { HOME_COPY } from "./home/home-copy";

/**
 * 每日签到：导航里的入口 + 签到后的庆祝彩蛋。
 *
 * 三个刻意的决定：
 * 1. 弹窗挂到 document.body（portal）。header 上有 backdrop-blur，
 *    它会成为 fixed 后代的包含块，弹窗会被锁在导航条里。
 * 2. **不自动弹窗**（2026-12 改）。原来进站 900ms 后自动弹出，
 *    每次登录都糊脸一次 —— 用户的原话是「不需要每次登录账号就弹出来」。
 *    现在改成入口上的一个红点：没签就亮，签了自动灭。红点不打断任何操作，
 *    但一直在视野里，比弹窗更不容易被错过。
 * 3. 失败一律静默：签到是锦上添花，不能因为它挂掉把整站交互拖住。
 */

type Week = { day: string; label: string; signed: boolean; isToday: boolean };
type Egg = { index: number; title: string; en: string; zh: string };
type State = {
  signedToday: boolean;
  streak: number;
  totalDays: number;
  day: string;
  week: Week[];
  egg: Egg;
};

type ApiBody<T> = { code: number; message: string; data: T | null };

/** 纸屑：位置/延迟/颜色全部写死，避免每次渲染跳动 */
const CONFETTI = [
  { left: 6, delay: 0, color: "#e7b6b0", w: 6, h: 9 },
  { left: 14, delay: 120, color: "#b9c9e2", w: 7, h: 7 },
  { left: 22, delay: 60, color: "#cdbfe3", w: 5, h: 10 },
  { left: 30, delay: 200, color: "#f0d3ae", w: 7, h: 8 },
  { left: 38, delay: 30, color: "#bfd6c8", w: 6, h: 6 },
  { left: 46, delay: 160, color: "#e7b6b0", w: 8, h: 7 },
  { left: 54, delay: 90, color: "#b9c9e2", w: 5, h: 9 },
  { left: 62, delay: 240, color: "#cdbfe3", w: 7, h: 8 },
  { left: 70, delay: 20, color: "#f0d3ae", w: 6, h: 6 },
  { left: 78, delay: 180, color: "#bfd6c8", w: 7, h: 9 },
  { left: 86, delay: 70, color: "#e7b6b0", w: 5, h: 8 },
  { left: 94, delay: 150, color: "#b9c9e2", w: 6, h: 7 },
];

/** "YYYY-MM-DD" → 星期几（0=周日），解析失败返回 null */
function weekdayOf(day: string): number | null {
  const [y, m, d] = day.split("-").map((n) => Number(n));
  if (!y || !m || !d) return null;
  const wd = new Date(y, m - 1, d).getDay();
  return Number.isFinite(wd) ? wd : null;
}

function dateLabel(day: string, lang: "zh" | "en") {
  const [y, m, d] = day.split("-").map((n) => Number(n));
  if (!y || !m || !d) return day;
  const wd = weekdayOf(day);
  if (wd === null) return day;
  return HOME_COPY[lang].signin.date(m, d, wd);
}

export function SignInCenter() {
  const { lang } = useSiteLang();
  const t = HOME_COPY[lang].signin;
  const [mounted, setMounted] = useState(false);
  const [state, setState] = useState<State | null>(null);
  const [open, setOpen] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const closeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => setMounted(true), []);

  // 拉一次今日状态；未登录（401）就安静退出。这个请求只为两件事：
  // 决定红点亮不亮、以及打开弹窗时能立刻显示周视图（不用等第二次请求）。
  useEffect(() => {
    let alive = true;
    fetch("/api/signin", { headers: { accept: "application/json" }, cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as ApiBody<State>;
      })
      .then((body) => {
        if (!alive || !body?.data) return;
        setState(body.data);
        // 这里刻意什么都不做 —— 不再 setTimeout 弹窗。
        // 红点由渲染时读 state.signedToday 决定，是纯派生值，
        // 不需要额外的「有没有提示过」记账（sessionStorage 那套已删掉）。
      })
      .catch(() => {
        /* 签到状态拿不到不影响页面其它功能，红点也就不会亮 */
      });
    return () => {
      alive = false;
    };
  }, []);

  // 打开时锁滚动 + ESC 关闭
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    closeRef.current?.focus();
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const openDialog = useCallback(() => {
    setMessage("");
    setOpen(true);
  }, []);

  const submit = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch("/api/signin", { method: "POST", headers: { accept: "application/json" } });
      const body = (await res.json()) as ApiBody<State & { isNew?: boolean }>;
      if (!res.ok || !body.data) {
        setMessage(lang === "en" ? t.fail : body.message || t.fail);
        return;
      }
      setState(body.data);
      setCelebrate(true);
    } catch {
      setMessage(t.netFail);
    } finally {
      setBusy(false);
    }
  }, [busy, lang, t]);

  const alreadySigned = state?.signedToday ?? false;
  /**
   * 未签到的提醒态。
   *
   * 必须等 state 真的拿到才判定：初始 state 是 null，alreadySigned 会是 false，
   * 如果直接按 !alreadySigned 上提醒样式，**已经签过的用户每次进站都会先闪一下红点**，
   * 然后等接口回来才灭 —— 那一下反而比不提示更像 bug。
   * 所以要求 state !== null，宁可晚 100ms 亮，也不要先亮错再灭。
   */
  const remind = state !== null && !alreadySigned;
  const dayLabel = useMemo(() => (state ? dateLabel(state.day, lang) : ""), [state, lang]);

  return (
    <>
      <button
        type="button"
        onClick={openDialog}
        className={remind ? "signin-chip is-remind" : "signin-chip"}
        aria-haspopup="dialog"
        title={alreadySigned ? t.statusDone : t.statusTodo}
        aria-label={alreadySigned ? t.openDone : t.openTodo}
      >
        <span className={alreadySigned ? "signin-dot is-done" : "signin-dot"} aria-hidden="true" />
        {t.chip}
      </button>

      {mounted &&
        open &&
        createPortal(
          <div
            className="signin-mask"
            role="dialog"
            aria-modal="true"
            aria-labelledby="signin-title"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setOpen(false);
            }}
          >
            <div className="signin-panel">
              <button
                type="button"
                ref={closeRef}
                onClick={() => setOpen(false)}
                className="signin-close"
                aria-label={t.close}
              >
                ×
              </button>

              {celebrate ? (
                <div className="signin-celebrate">
                  <div className="signin-confetti-field" aria-hidden="true">
                    {CONFETTI.map((c, i) => (
                      <span
                        key={i}
                        className="signin-confetti"
                        style={{
                          left: `${c.left}%`,
                          width: c.w,
                          height: c.h,
                          background: c.color,
                          animationDelay: `${c.delay}ms`,
                        }}
                      />
                    ))}
                  </div>

                  <p className="signin-kicker">CHECKED IN</p>
                  <h2 id="signin-title" className="signin-title">
                    {t.celebrateTitle}
                  </h2>
                  <p className="signin-sub">{t.celebrateSub(state?.streak ?? 1)}</p>

                  <div className="signin-egg">
                    <p className="signin-egg-title">{state?.egg.title ?? t.eggFallback}</p>
                    <p className="signin-egg-en">{state?.egg.en ?? ""}</p>
                    <p className="signin-egg-zh">{state?.egg.zh ?? ""}</p>
                  </div>

                  <button type="button" className="signin-primary" onClick={() => setOpen(false)}>
                    {t.celebrateBtn}
                  </button>
                </div>
              ) : (
                <div className="signin-body">
                  <p className="signin-kicker">DAILY CHECK-IN</p>
                  <h2 id="signin-title" className="signin-title">
                    {alreadySigned ? t.titleDone : t.titleTodo}
                  </h2>
                  <p className="signin-sub">{dayLabel}</p>

                  <div className="signin-week">
                    {(state?.week ?? []).map((d) => (
                      <div key={d.day} className="signin-week-item">
                        <span className="signin-week-label">
                          {lang === "en"
                            ? t.weekNames[weekdayOf(d.day) ?? 0]
                            : d.label}
                        </span>
                        <span
                          className={`signin-week-dot${d.signed ? " is-signed" : ""}${
                            d.isToday ? " is-today" : ""
                          }`}
                        >
                          {d.signed ? "✓" : d.day.slice(-2)}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="signin-stats">
                    <div>
                      <p className="signin-stat-value">{state?.streak ?? 0}</p>
                      <p className="signin-stat-label">{t.streak}</p>
                    </div>
                    <span className="signin-stat-line" aria-hidden="true" />
                    <div>
                      <p className="signin-stat-value">{state?.totalDays ?? 0}</p>
                      <p className="signin-stat-label">{t.total}</p>
                    </div>
                  </div>

                  {alreadySigned ? (
                    <>
                      <p className="signin-note">{t.noteDone}</p>
                      <button type="button" className="signin-ghost" onClick={() => setOpen(false)}>
                        {t.gotIt}
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="signin-primary"
                        onClick={submit}
                        disabled={busy}
                      >
                        {busy ? t.busy : t.checkIn}
                      </button>
                      <p className="signin-note">{t.note}</p>
                    </>
                  )}

                  {message && <p className="signin-error">{message}</p>}
                </div>
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
