/**
 * 学生端数据页（/insights、/vocab/stats）的「纸上仪器」皮肤。
 *
 * 2026-12 第二次重塑（用户反馈：图表要有科技感、交互强、要动态；且数据页与
 * 其他学生页的底色差太大）：
 *   - 底色回到与学生端其余页面完全相同的暖纸底（--color-paper #faf8f3）+
 *     原站点栏（SiteHeader）+ 1080 宽主容器，跨页不再出现「从纸页跳进黑洞」；
 *   - 「科技感」改由图形承载：信号青 / 靛蓝 / 琥珀三色 + Rajdhani 数字 +
 *     等宽标注 + 刻度网格 + 角标，面板像一份会动的仪表读数单；
 *   - 「动态」：面积与弧线入场绘制、雷达描边成形 + 扫描线、柱体生长、进度条
 *     展开、节点脉冲、面板顶边扫光；全部尊重 prefers-reduced-motion。
 *
 * 不再覆盖 --color-* 语义令牌 —— 让 Tailwind 的 text-ink / bg-paper-deep /
 * border-line 等工具类保持全站浅色语义，与别的学生页共用同一套色板。
 */
export const STUDENT_DATA_CSS = `
/* ================= 画布：暖纸底 + 极淡仪表网格 + 三处信号光晕 ================= */
.sd-root{
  /* 纸/墨/字体对齐全站 token（styles/tokens.css）；信号色保留仪表专用，不硬并进朱砂纸感色板 */
  --sd-bg:var(--color-paper);
  --sd-ink:var(--color-ink); --sd-soft:#4a4d53; --sd-mute:#7b7f86; --sd-dim:#a7abb2;
  --sd-teal:#0e8a80; --sd-teal-b:#14b8a6; --sd-blue:#2563eb; --sd-blue-b:#60a5fa;
  --sd-amber:#c2740c; --sd-amber-b:#f59e0b; --sd-orange:#dc5a2a; --sd-green:#0f8f63; --sd-green-b:#10b981;
  --sd-red:#c2402f; --sd-violet:#6d5ef2;
  --sd-line:rgba(23,24,26,.12); --sd-line2:rgba(14,138,128,.45);
  --sd-track:rgba(23,24,26,.08);
  --sd-num:var(--font-num);
  --sd-zh:var(--font-sans);
  --sd-mono:var(--font-mono);
  --sd-serif:var(--font-serif);
  /* 图形信号色（共享图表组件按 var(--ch-*, 深色兜底) 取色；
     .hud-root 里没有这些变量，自动落回管理端暗色版原色） */
  --ch-1:#0e8a80; --ch-2:#2563eb; --ch-3:#6d5ef2;
  --ch-teal-b:#14b8a6; --ch-amber:#c2740c; --ch-amber-b:#f59e0b; --ch-orange:#dc5a2a;
  --ch-green:#0f8f63; --ch-green-b:#10b981; --ch-red:#c2402f;

  position:relative; min-height:100vh; overflow-x:hidden;
  color:var(--sd-ink); font-family:var(--sd-zh);
  background-color:var(--sd-bg);
  background-image:
    radial-gradient(880px 520px at 6% -8%, rgba(14,138,128,.10), transparent 62%),
    radial-gradient(820px 520px at 96% -4%, rgba(37,99,235,.075), transparent 60%),
    radial-gradient(720px 480px at 52% 112%, rgba(194,116,12,.055), transparent 66%);
  -webkit-font-smoothing:antialiased; text-rendering:optimizeLegibility;
}
.sd-root::before{
  content:""; position:absolute; inset:0; z-index:0; pointer-events:none;
  background-image:
    linear-gradient(rgba(23,24,26,.04) 1px, transparent 1px),
    linear-gradient(90deg, rgba(23,24,26,.04) 1px, transparent 1px);
  background-size:34px 34px;
  -webkit-mask-image:radial-gradient(1080px 760px at 50% 0%, #000 24%, transparent 90%);
  mask-image:radial-gradient(1080px 760px at 50% 0%, #000 24%, transparent 90%);
}
/* 嵌入其它学生页（如 /mistakes 的错题诊断 Agent）：只借令牌与组件样式，
   不铺整页画布 —— 页面仍是宿主自己的暖纸底，避免叠出一块独立背景 */
.sd-root.sd-embed{min-height:0; overflow:visible; background:none}
.sd-root.sd-embed::before{display:none}
.sd-root a{color:inherit;text-decoration:none}
.sd-root button{font:inherit}
.sd-root ::selection{background:rgba(14,138,128,.2); color:#101418}
/* 图表交互区（role=group）已自带青色 focus-visible 环；压掉全站未分层的朱砂 outline，
   否则键盘聚焦时会出现「朱砂外框 + 青色内环」双重描边 */
.sd-root [role="group"]:focus-visible{outline:none}

/* ================= 动效关键帧 ================= */
@keyframes sd-rise{from{opacity:0; transform:translateY(9px)}to{opacity:1; transform:none}}
@keyframes sd-rot{to{transform:rotate(360deg)}}
@keyframes sd-pulse{0%,100%{opacity:.45}50%{opacity:1}}
@keyframes sd-caret{0%,49%{opacity:1}50%,100%{opacity:0}}
@keyframes sd-sweep{from{background-position:200% 0}to{background-position:-200% 0}}
@keyframes sd-arc{from{stroke-dashoffset:var(--sd-from, 0)}to{stroke-dashoffset:var(--sd-to, 0)}}
@keyframes sd-trace{from{stroke-dashoffset:var(--sd-len, 1)}to{stroke-dashoffset:0}}
@keyframes sd-fade{from{opacity:0}to{opacity:1}}
@keyframes sd-grow{from{transform:scaleY(.03); opacity:.15}to{transform:scaleY(1); opacity:1}}
@keyframes sd-fill{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@keyframes sd-pop{0%{transform:scale(.55); opacity:0}62%{transform:scale(1.07)}100%{transform:scale(1); opacity:1}}
@keyframes sd-beat{0%,100%{transform:scale(1); opacity:.95}50%{transform:scale(1.65); opacity:.5}}
@keyframes sd-ping{0%{transform:scale(.55); opacity:.5}100%{transform:scale(2.5); opacity:0}}
@keyframes sd-ring{0%{box-shadow:0 0 0 0 rgba(14,138,128,.35)}100%{box-shadow:0 0 0 9px rgba(14,138,128,0)}}
@keyframes sd-donut-in{from{opacity:0; transform:rotate(-34deg) scale(.9)}to{opacity:1; transform:none}}
@keyframes sd-bandpin{from{left:0}to{left:var(--sd-left, 0%)}}
@keyframes sd-shine{from{transform:translateX(-110%)}to{transform:translateX(260%)}}

.sd-rise{animation:sd-rise .46s cubic-bezier(.16,1,.3,1) both}
.sd-arc{animation:sd-arc 1.15s cubic-bezier(.16,1,.3,1) both; animation-delay:var(--d, 0ms)}
.sd-trace{
  stroke-dasharray:var(--sd-len, 1);
  stroke-dashoffset:var(--sd-len, 1);
  animation:sd-trace 1.15s cubic-bezier(.16,1,.3,1) .12s both;
}
.sd-fade{animation:sd-fade .9s ease-out .32s both}
.sd-grow{
  transform-origin:bottom center;
  animation:sd-grow .62s cubic-bezier(.16,1,.3,1) both;
  animation-delay:var(--d, 0ms);
}
.sd-fill{
  transform-origin:left center;
  animation:sd-fill .8s cubic-bezier(.16,1,.3,1) both;
  animation-delay:var(--d, 0ms);
}
.sd-pop{animation:sd-pop .5s cubic-bezier(.16,1,.3,1) both; transform-box:fill-box; transform-origin:center}
.sd-cell{animation:sd-pop .48s cubic-bezier(.16,1,.3,1) both; animation-delay:calc(var(--i, 0) * 16ms)}
.sd-ping{transform-box:fill-box; transform-origin:center; animation:sd-ping 2.4s ease-out infinite}
.sd-beat{transform-box:fill-box; transform-origin:center; animation:sd-beat 2.8s ease-in-out infinite; animation-delay:calc(var(--i, 0) * 320ms)}
.sd-donut-in{animation:sd-donut-in .95s cubic-bezier(.16,1,.3,1) both; transform-origin:72px 72px}
.sd-bandpin{animation:sd-bandpin .95s cubic-bezier(.16,1,.3,1) both}
.sd-radar-sweep{opacity:.75}

/* ================= 页面外壳与标题带 ================= */
.sd-shell{position:relative; z-index:1; max-width:1080px; margin:0 auto; padding:22px 20px 64px}
.sd-hero{display:flex; align-items:flex-end; justify-content:space-between; gap:18px; flex-wrap:wrap; padding:2px 2px 18px}
.sd-hgroup{min-width:0}
.sd-eyebrow{
  display:flex; align-items:center; gap:8px; font-family:var(--sd-mono);
  font-size:9.5px; letter-spacing:.22em; color:var(--sd-teal); text-transform:uppercase;
}
.sd-eyebrow::before{content:""; width:22px; height:1px; background:linear-gradient(90deg, var(--sd-teal), transparent); flex-shrink:0}
.sd-h1{
  margin-top:8px; font-family:var(--sd-serif); font-weight:700;
  font-size:clamp(28px, 3.4vw, 38px); line-height:1.15; letter-spacing:.01em; color:var(--sd-ink);
}
.sd-lede{margin-top:8px; max-width:66ch; font-size:12.5px; line-height:1.9; color:var(--sd-soft)}
.sd-actions{display:flex; align-items:center; gap:8px; flex-wrap:wrap}
.sd-seg{display:inline-flex; align-items:center; gap:2px; padding:3px; border-radius:10px; border:1px solid var(--sd-line); background:rgba(255,255,255,.7); box-shadow:inset 0 1px 0 rgba(255,255,255,.8)}
.sd-seg a,.sd-seg button{
  border:0; background:transparent; cursor:pointer; color:var(--sd-soft); font-size:11.5px;
  padding:5px 11px; border-radius:7px; transition:background .16s, color .16s, box-shadow .16s;
}
.sd-seg a:hover,.sd-seg button:hover{color:var(--sd-ink); background:rgba(23,24,26,.05)}
.sd-seg a.on,.sd-seg button[aria-selected="true"]{
  color:#f4fffd; font-weight:600;
  background:linear-gradient(135deg, var(--sd-teal), #0a6e67);
  box-shadow:0 6px 14px -8px rgba(14,138,128,.75);
}
.sd-link{
  display:inline-flex; align-items:center; gap:6px; font-size:11.5px; color:var(--sd-soft);
  border:1px solid var(--sd-line); background:rgba(255,255,255,.7); padding:7px 12px; border-radius:9px;
  transition:color .18s, border-color .18s, box-shadow .18s, transform .18s, background .18s;
}
.sd-link:hover{
  color:var(--sd-teal); border-color:var(--sd-line2); background:#fff;
  box-shadow:0 10px 20px -16px rgba(14,138,128,.6); transform:translateY(-1px);
}

/* ================= 面板：纸白卡片 + 信号顶线 + 四角标记 ================= */
.sd-panel{
  position:relative; border:1px solid var(--sd-line); border-radius:14px;
  background:linear-gradient(168deg, #fffefb 0%, #fcfaf4 100%);
  box-shadow:inset 0 1px 0 rgba(255,255,255,.85), 0 1px 2px rgba(23,24,26,.04), 0 18px 32px -30px rgba(23,24,26,.35);
  padding:16px 18px 18px;
  transition:border-color .2s, box-shadow .2s, transform .2s;
}
.sd-panel::before{
  content:""; position:absolute; left:16px; right:16px; top:-1px; height:1px;
  background:linear-gradient(90deg, transparent, rgba(14,138,128,.8) 24%, rgba(37,99,235,.5) 56%, transparent 86%);
  background-size:220% 100%;
  animation:sd-sweep 7.5s linear infinite;
  opacity:.85; pointer-events:none;
}
.sd-panel::after{
  content:""; position:absolute; right:9px; top:9px; width:9px; height:9px;
  border-top:1px solid rgba(14,138,128,.5); border-right:1px solid rgba(14,138,128,.5);
  border-radius:0 3px 0 0; opacity:.7; pointer-events:none;
}
.sd-panel:hover{
  border-color:rgba(14,138,128,.32);
  box-shadow:inset 0 1px 0 rgba(255,255,255,.85), 0 20px 36px -28px rgba(14,138,128,.4);
  transform:translateY(-1px);
}
.sd-panel--glow{
  background:
    radial-gradient(340px 200px at 88% -10%, rgba(14,138,128,.075), transparent 70%),
    linear-gradient(168deg, #fffefb 0%, #fbf8f1 100%);
  box-shadow:inset 0 1px 0 rgba(255,255,255,.85), 0 1px 2px rgba(23,24,26,.04), 0 22px 40px -30px rgba(14,138,128,.42);
}
.sd-flex{display:flex; flex-direction:column}

.sd-phead{display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap}
.sd-ph-l{display:flex; align-items:center; gap:8px; min-width:0}
.sd-code{
  font-family:var(--sd-mono); font-size:9px; letter-spacing:.12em; line-height:1.5;
  color:#0b6f67; border:1px solid rgba(14,138,128,.32); border-radius:4px;
  background:rgba(14,138,128,.06); padding:1px 5px; flex-shrink:0;
}
.sd-ic{
  display:inline-flex; align-items:center; justify-content:center; width:24px; height:24px;
  border-radius:7px; flex-shrink:0; color:var(--tone, var(--sd-teal));
  background:var(--tone-soft, rgba(14,138,128,.09));
  border:1px solid var(--tone-line, rgba(14,138,128,.3));
}
.sd-htitle{
  font-family:var(--sd-serif); font-weight:700; font-size:16px; letter-spacing:.01em;
  color:var(--sd-ink); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;
}
.sd-tail{font-family:var(--sd-mono); font-size:10px; color:var(--sd-mute); white-space:nowrap}
.sd-sub{margin-top:6px; font-size:10.5px; line-height:1.7; color:var(--sd-mute)}

/* 色调变量：信号青 / 靛蓝 / 琥珀 / 绿 / 红 / 紫 */
.sd-tone-cyan{--tone:var(--sd-teal); --tone-2:var(--sd-teal-b); --tone-soft:rgba(14,138,128,.08); --tone-line:rgba(14,138,128,.3)}
.sd-tone-blue{--tone:var(--sd-blue); --tone-2:var(--sd-blue-b); --tone-soft:rgba(37,99,235,.08); --tone-line:rgba(37,99,235,.3)}
.sd-tone-amber{--tone:var(--sd-amber); --tone-2:var(--sd-amber-b); --tone-soft:rgba(194,116,12,.09); --tone-line:rgba(194,116,12,.32)}
.sd-tone-green{--tone:var(--sd-green); --tone-2:var(--sd-green-b); --tone-soft:rgba(15,143,99,.09); --tone-line:rgba(15,143,99,.3)}
.sd-tone-red{--tone:var(--sd-red); --tone-2:#e8674f; --tone-soft:rgba(194,64,47,.08); --tone-line:rgba(194,64,47,.3)}
.sd-tone-violet{--tone:var(--sd-violet); --tone-2:#9b8cff; --tone-soft:rgba(109,94,242,.08); --tone-line:rgba(109,94,242,.3)}

/* ================= 指标卡（带图标、数字与刻度条） ================= */
.sd-stats{display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px}
.sd-stats--4{grid-template-columns:repeat(4,minmax(0,1fr))}
@media (max-width:900px){ .sd-stats--4{grid-template-columns:repeat(2,minmax(0,1fr))} }
.sd-stat{
  position:relative; border:1px solid var(--sd-line); border-radius:12px; overflow:hidden;
  background:linear-gradient(160deg, #fffefb, #fbf8f1);
  box-shadow:inset 0 1px 0 rgba(255,255,255,.8), 0 1px 2px rgba(23,24,26,.03);
  padding:12px 13px 11px;
  transition:transform .18s, border-color .18s, box-shadow .18s;
}
.sd-stat::before{
  content:""; position:absolute; left:0; top:11px; bottom:11px; width:2px; border-radius:2px;
  background:linear-gradient(180deg, var(--tone), transparent); opacity:.85;
}
.sd-stat:hover{
  transform:translateY(-1px); border-color:var(--tone-line);
  box-shadow:0 14px 24px -20px var(--tone);
}
.sd-stat-top{display:flex; align-items:center; gap:8px; min-width:0}
.sd-stat-label{font-size:10.5px; letter-spacing:.06em; color:var(--sd-mute); white-space:nowrap; overflow:hidden; text-overflow:ellipsis}
.sd-stat-val{
  margin-top:8px; display:flex; align-items:baseline; gap:4px;
  font-family:var(--sd-num); font-weight:700; font-size:33px; line-height:.95; letter-spacing:.01em;
  color:var(--sd-ink); font-variant-numeric:tabular-nums;
}
.sd-stat-val small{font-family:var(--sd-zh); font-size:10.5px; font-weight:400; color:var(--sd-mute); margin-left:1px}
.sd-stat-hint{margin-top:6px; font-size:10px; color:var(--sd-mute); white-space:nowrap; overflow:hidden; text-overflow:ellipsis}
.sd-stat-bar{display:block; margin-top:8px; height:3px; border-radius:999px; background:var(--sd-track); overflow:hidden}
.sd-stat-bar i{
  display:block; height:100%; border-radius:999px;
  background:linear-gradient(90deg, var(--tone), var(--tone-2));
}

/* ================= 布局栅格 ================= */
.sd-cmd{display:grid; gap:14px; margin-top:0; grid-template-columns:minmax(0,1.12fr) minmax(0,.92fr) minmax(0,.86fr); align-items:stretch}
.sd-cmd--rev{grid-template-columns:minmax(0,1.02fr) minmax(0,1.1fr) minmax(0,.84fr)}
.sd-row{display:grid; gap:14px; margin-top:14px; align-items:stretch}
.sd-row--radar{grid-template-columns:minmax(0,400px) minmax(0,1fr)}
.sd-row--plan{grid-template-columns:minmax(0,1fr) minmax(0,400px)}
.sd-row--wide{grid-template-columns:minmax(0,1.22fr) minmax(0,1fr)}
.sd-row--half{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}
.sd-mt{margin-top:14px}

/* 学习状态小面板（键值行） */
.sd-brief-rows{margin-top:10px; display:flex; flex-direction:column; gap:0}
.sd-kv{display:flex; align-items:baseline; justify-content:space-between; gap:10px; padding:7px 0; border-bottom:1px dashed var(--sd-line)}
.sd-kv:last-child{border-bottom:0}
.sd-kv span{font-size:11px; color:var(--sd-mute)}
.sd-kv b{font-family:var(--sd-num); font-weight:600; font-size:17px; letter-spacing:.02em; color:var(--sd-ink)}
.sd-kv b small{font-family:var(--sd-zh); font-weight:400; font-size:10px; color:var(--sd-mute); margin-left:2px}

/* ================= 脚注 · 内联链接 ================= */
.sd-foot{margin-top:18px; font-size:10.5px; line-height:1.85; color:var(--sd-mute)}
.sd-note{margin-top:10px; font-size:10.5px; line-height:1.8; color:var(--sd-mute)}
.sd-inline-link{color:var(--sd-teal)}

/* 空态 */
.sd-empty{display:flex; flex-direction:column; align-items:center; text-align:center; padding:34px 18px 28px}
.sd-empty-ic{
  width:52px; height:52px; border-radius:14px; display:flex; align-items:center; justify-content:center;
  color:var(--sd-teal); background:rgba(14,138,128,.07); border:1px solid rgba(14,138,128,.3);
  box-shadow:0 12px 22px -16px rgba(14,138,128,.6);
}
.sd-empty h2{margin-top:12px; font-family:var(--sd-serif); font-size:19px; font-weight:700; color:var(--sd-ink)}
.sd-empty p{margin-top:8px; max-width:46ch; font-size:12px; line-height:1.9; color:var(--sd-soft)}
.sd-empty-actions{margin-top:18px; display:flex; flex-wrap:wrap; justify-content:center; gap:10px}
.sd-btn{
  display:inline-flex; align-items:center; gap:6px; border-radius:9px; padding:9px 16px;
  font-size:12px; font-weight:600; color:#f4fffd; border:1px solid transparent;
  background:linear-gradient(135deg, var(--sd-teal), #0a6e67);
  box-shadow:0 10px 20px -14px rgba(14,138,128,.75); transition:transform .18s, box-shadow .18s;
}
.sd-btn:hover{transform:translateY(-1px); box-shadow:0 14px 24px -14px rgba(14,138,128,.85)}
.sd-btn--ghost{
  color:var(--sd-soft); font-weight:500;
  background:rgba(255,255,255,.75); border:1px solid var(--sd-line); box-shadow:none;
}
.sd-btn--ghost:hover{border-color:var(--sd-line2); color:var(--sd-ink); box-shadow:none}

/* ================= 环形主仪表 ================= */
.sd-core{display:flex; flex-direction:column; align-items:center; justify-content:center; height:100%; padding-top:2px}
.sd-core-ring{position:relative; width:min(226px, 100%); aspect-ratio:1 / 1; margin:2px auto 0}
.sd-core-svg{display:block; width:100%; height:auto; overflow:visible}
.sd-core-rot{transform-origin:120px 120px; animation:sd-rot 38s linear infinite}
.sd-core-center{position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; pointer-events:none}
.sd-core-kicker{font-family:var(--sd-mono); font-size:9px; letter-spacing:.2em; color:var(--sd-mute)}
.sd-core-num{
  margin-top:3px; font-family:var(--sd-num); font-weight:700; font-size:48px; line-height:.95; letter-spacing:.01em;
  color:var(--sd-ink); font-variant-numeric:tabular-nums;
}
.sd-core-num small{font-size:20px; font-weight:600; margin-left:1px; color:var(--sd-teal)}
.sd-core-cap{margin-top:6px; font-size:10.5px; color:var(--sd-soft)}
.sd-core-sub{margin-top:2px; font-family:var(--sd-mono); font-size:9.5px; color:var(--sd-mute)}
.sd-core-legend{margin-top:10px; display:flex; flex-wrap:wrap; align-items:center; justify-content:center; gap:6px 14px; font-size:10.5px; color:var(--sd-soft)}
.sd-core-legend span{display:inline-flex; align-items:center; gap:5px}
.sd-core-legend i{width:7px; height:7px; border-radius:2px; display:inline-block}

/* ================= Agent 控制台：纸上工作流 + 深墨终端 ================= */
.sd-agent-bar{display:flex; align-items:flex-start; justify-content:space-between; gap:12px; flex-wrap:wrap}
.sd-badge{
  display:inline-flex; align-items:center; gap:6px; padding:3px 9px; border-radius:999px;
  font-family:var(--sd-mono); font-size:9px; letter-spacing:.1em; border:1px solid var(--sd-line);
  color:var(--sd-mute); background:rgba(23,24,26,.03); white-space:nowrap;
}
.sd-badge i{width:6px; height:6px; border-radius:50%; background:var(--sd-mute); display:inline-block}
.sd-badge--run{color:#0b6f67; border-color:rgba(14,138,128,.42); background:rgba(14,138,128,.07)}
.sd-badge--run i{background:var(--sd-teal); box-shadow:0 0 0 3px rgba(14,138,128,.16); animation:sd-pulse 1.2s ease-in-out infinite}
.sd-badge--done{color:#0b6f5c; border-color:rgba(15,143,99,.4); background:rgba(15,143,99,.07)}
.sd-badge--done i{background:var(--sd-green)}
.sd-badge--warn{color:#8f5606; border-color:rgba(194,116,12,.4); background:rgba(194,116,12,.08)}
.sd-badge--warn i{background:var(--sd-amber)}
.sd-run{
  display:inline-flex; align-items:center; gap:7px; flex-shrink:0; cursor:pointer;
  border:1px solid rgba(14,138,128,.55); border-radius:10px; padding:9px 16px;
  font-size:12px; font-weight:600; color:#d9fbf5;
  background:linear-gradient(135deg, #0f2f2d, #0d3c3a);
  box-shadow:0 10px 22px -14px rgba(14,138,128,.8), inset 0 1px 0 rgba(190,255,240,.12);
  transition:transform .18s, box-shadow .18s, opacity .18s, border-color .18s;
}
.sd-run:hover:not(:disabled){transform:translateY(-1px); box-shadow:0 14px 26px -14px rgba(14,138,128,.9); border-color:rgba(14,138,128,.85)}
.sd-run:disabled{cursor:default; opacity:.72}
.sd-agent-msg{
  margin-top:12px; display:flex; flex-wrap:wrap; align-items:center; gap:8px;
  border:1px solid rgba(194,64,47,.35); border-radius:10px; background:rgba(194,64,47,.06);
  padding:8px 12px; font-size:11.5px; color:#a23325;
}
.sd-agent-msg button{
  margin-left:auto; cursor:pointer; border:1px solid rgba(194,64,47,.4); background:transparent;
  color:#a23325; border-radius:999px; padding:3px 10px; font-size:11px;
}
.sd-agent-grid{display:grid; gap:14px; margin-top:14px; grid-template-columns:minmax(0,420px) minmax(0,1fr); align-items:start}
.sd-flow{
  border:1px dashed var(--sd-line); border-radius:12px; padding:12px 14px 10px;
  background:rgba(255,255,255,.55);
}
.sd-flow-head{display:flex; align-items:center; justify-content:space-between; gap:8px}
.sd-flow-head .t{display:inline-flex; align-items:center; gap:6px; font-family:var(--sd-mono); font-size:9.5px; letter-spacing:.16em; color:var(--sd-mute)}
.sd-flow-head .m{font-family:var(--sd-mono); font-size:9.5px; color:var(--sd-mute)}
.sd-flow-bar{margin-top:8px; height:3px; border-radius:999px; background:var(--sd-track); overflow:hidden}
.sd-flow-bar i{
  position:relative; display:block; height:100%; border-radius:999px; overflow:hidden;
  background:linear-gradient(90deg, var(--sd-teal), var(--sd-blue));
  transition:width .35s cubic-bezier(.16,1,.3,1);
}
.sd-flow-bar i::after{
  content:""; position:absolute; inset:0; width:42%;
  background:linear-gradient(90deg, transparent, rgba(255,255,255,.75), transparent);
  animation:sd-shine 1.8s ease-in-out infinite;
}
.sd-steps{margin-top:12px}
.sd-step{position:relative; display:flex; gap:10px; padding-bottom:11px}
.sd-step:last-child{padding-bottom:0}
.sd-step-line{position:absolute; left:10px; top:22px; bottom:0; width:1px; background:var(--sd-line)}
.sd-step-line.on{background:linear-gradient(180deg, rgba(15,143,99,.55), rgba(14,138,128,.3))}
.sd-step-dot{
  position:relative; z-index:1; flex-shrink:0; width:21px; height:21px; border-radius:50%;
  display:inline-flex; align-items:center; justify-content:center; margin-top:1px;
  font-family:var(--sd-mono); font-size:9px; border:1px solid var(--sd-line);
  background:#fff; color:var(--sd-mute);
}
.sd-step-dot.done{border-color:rgba(15,143,99,.55); background:rgba(15,143,99,.1); color:#0b6f5c}
.sd-step-dot.run{border-color:var(--sd-teal); background:rgba(14,138,128,.1); color:#0b6f67; animation:sd-ring 1.8s ease-out infinite}
.sd-step-dot.warn{border-color:rgba(194,116,12,.5); background:rgba(194,116,12,.1); color:#8f5606}
.sd-step-body{min-width:0; flex:1}
.sd-step-top{display:flex; flex-wrap:wrap; align-items:baseline; gap:4px 8px}
.sd-step-title{font-size:12px; line-height:1.5; color:var(--sd-soft)}
.sd-step-title.on,.sd-step-title.done{color:var(--sd-ink)}
.sd-tool{font-family:var(--sd-mono); font-size:9px; color:var(--sd-mute); border:1px solid var(--sd-line); border-radius:4px; padding:0 4px; line-height:1.6; background:rgba(255,255,255,.6)}
.sd-ms{display:inline-flex; align-items:center; gap:3px; font-family:var(--sd-mono); font-size:9px; color:var(--sd-mute)}
.sd-ms.run{color:var(--sd-teal)}
.sd-step-sum{margin-top:2px; font-size:10.5px; line-height:1.65; color:var(--sd-mute)}

/* 深墨终端：整页唯一一块深色模块，像纸上的示波器窗；文字色独立声明，不依赖页面令牌 */
.sd-term{
  --t-ink:#e6f5f1; --t-soft:#b9cbd6; --t-mute:#7f96a6; --t-line:rgba(120,190,210,.2);
  border:1px solid rgba(16,44,52,.9); border-radius:12px; overflow:hidden;
  background:
    radial-gradient(420px 200px at 86% -10%, rgba(20,184,166,.22), transparent 70%),
    linear-gradient(160deg, #0e1a22, #091218);
  box-shadow:0 20px 38px -28px rgba(9,18,24,.7), inset 0 1px 0 rgba(190,255,240,.07);
  min-height:250px; display:flex; flex-direction:column;
}
.sd-term-head{
  display:flex; align-items:center; gap:8px; padding:8px 12px;
  border-bottom:1px solid var(--t-line); background:rgba(255,255,255,.03);
  font-family:var(--sd-mono); font-size:9.5px; letter-spacing:.1em; color:var(--t-mute);
}
.sd-term-dots{display:inline-flex; gap:4px; margin-right:2px}
.sd-term-dots i{width:6px; height:6px; border-radius:50%; display:inline-block; background:rgba(160,210,220,.28)}
.sd-term-dots i:nth-child(1){background:rgba(255,122,89,.8)}
.sd-term-dots i:nth-child(2){background:rgba(245,158,11,.8)}
.sd-term-dots i:nth-child(3){background:rgba(16,185,129,.8)}
.sd-term-meta{margin-left:auto; color:var(--t-mute); white-space:nowrap}
.sd-term-body{
  padding:13px 15px 15px; font-size:12.5px; line-height:2; color:var(--t-ink);
  white-space:pre-wrap; overflow-y:auto; max-height:300px; flex:1;
  scrollbar-width:thin; scrollbar-color:rgba(120,190,210,.35) transparent;
}
.sd-term-empty{padding:22px 16px; font-size:11.5px; line-height:1.9; color:var(--t-mute); flex:1; display:flex; align-items:center}
.sd-caret{
  display:inline-block; width:2px; height:13px; margin-left:2px; vertical-align:-2px;
  background:#5eead4; box-shadow:0 0 8px #5eead4; animation:sd-caret 1s steps(2) infinite;
}

/* ================= 工具调用助手（Function Calling + RAG） ================= */
.sd-tool-bar{display:flex; gap:8px; margin-top:14px; flex-wrap:wrap}
.sd-tool-input{
  flex:1; min-width:0; height:36px; border:1px solid var(--sd-line); border-radius:10px;
  padding:0 12px; font-size:12.5px; color:var(--sd-ink); background:rgba(255,255,255,.72);
  outline:none; transition:border-color .15s, box-shadow .15s;
}
.sd-tool-input::placeholder{color:var(--sd-mute)}
.sd-tool-input:focus{border-color:rgba(14,138,128,.65); box-shadow:0 0 0 3px rgba(14,138,128,.12)}
.sd-tool-input:disabled{opacity:.7}
.sd-tool-bar .sd-run{height:36px; padding:0 16px}
.sd-tool-presets{display:flex; flex-wrap:wrap; gap:6px; margin-top:8px}
.sd-tool-chip{
  cursor:pointer; border:1px solid var(--sd-line); border-radius:999px;
  background:rgba(255,255,255,.55); padding:4px 10px; font-size:10.5px; color:var(--sd-soft);
  transition:border-color .15s, color .15s, background .15s; text-align:left; max-width:100%;
}
.sd-tool-chip:hover:not(:disabled){border-color:rgba(14,138,128,.5); color:var(--sd-ink); background:rgba(14,138,128,.06)}
.sd-tool-chip:disabled{opacity:.55; cursor:default}
.sd-tool-grid{display:grid; gap:14px; margin-top:14px; grid-template-columns:minmax(0,380px) minmax(0,1fr); align-items:start}
.sd-tool-side{
  border:1px dashed var(--sd-line); border-radius:12px; padding:12px 14px;
  background:rgba(255,255,255,.55); min-width:0;
}
.sd-tool-hint{margin-top:8px; font-size:11px; line-height:1.8; color:var(--sd-mute)}
.sd-tool-list{margin-top:8px; display:flex; flex-direction:column; gap:8px}
.sd-tool-item{
  border:1px solid var(--sd-line); border-radius:9px; padding:7px 9px;
  background:rgba(255,255,255,.65); min-width:0;
}
.sd-tool-item.run{border-color:rgba(14,138,128,.45); background:rgba(14,138,128,.05)}
.sd-tool-item.fail{border-color:rgba(194,64,47,.4); background:rgba(194,64,47,.05)}
.sd-tool-item-top{display:flex; flex-wrap:wrap; align-items:center; gap:4px 6px}
.sd-tool-name{
  font-family:var(--sd-mono); font-size:10px; color:#0b6f67;
  border:1px solid rgba(14,138,128,.32); border-radius:4px; padding:0 4px; line-height:1.6;
  background:rgba(14,138,128,.06); white-space:nowrap;
}
.sd-tool-args{
  min-width:0; flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;
  font-family:var(--sd-mono); font-size:9.5px; color:var(--sd-mute);
}
.sd-tool-item-sum{margin-top:3px; font-size:10.5px; line-height:1.65; color:var(--sd-soft); word-break:break-word}
.sd-tool-refs{margin-top:12px; border-top:1px dashed var(--sd-line); padding-top:10px}
.sd-tool-refs ul{margin-top:6px; display:flex; flex-direction:column; gap:6px}
.sd-tool-refs li{font-size:10.5px; line-height:1.65; color:var(--sd-soft); min-width:0; word-break:break-word}
.sd-tool-refs .snip{display:block; margin-top:1px; color:var(--sd-mute); font-size:10px}
.sd-tool-link{
  color:var(--sd-ink); text-decoration:underline; text-underline-offset:2px;
  text-decoration-color:rgba(14,138,128,.45); text-decoration-thickness:1px;
  word-break:break-word;
}
.sd-tool-link:hover{color:var(--sd-teal); text-decoration-color:var(--sd-teal)}
.sd-ref-tag{
  display:inline-block; margin-right:5px; font-family:var(--sd-mono); font-size:9px; font-weight:600;
  color:#0b6f67; background:rgba(14,138,128,.1); border:1px solid rgba(14,138,128,.3);
  border-radius:4px; padding:0 4px; line-height:1.6; vertical-align:1px;
}
.sd-term-body .sd-ref-tag{margin:0 1px; color:#5eead4; background:rgba(20,184,166,.14); border-color:rgba(94,234,212,.35)}

/* ================= 响应式 ================= */
@media (max-width:1080px){
  .sd-cmd,.sd-cmd--rev,.sd-row--radar,.sd-row--plan,.sd-row--wide,.sd-row--half{grid-template-columns:1fr}
  .sd-agent-grid,.sd-tool-grid{grid-template-columns:1fr}
  .sd-cmd .sd-cmd-gauge{order:-1}
}
@media (max-width:640px){
  .sd-shell{padding:16px 14px 46px}
  .sd-panel{padding:14px 14px 15px; border-radius:12px}
  .sd-h1{font-size:26px}
  .sd-stat-val{font-size:28px}
  .sd-stats{gap:10px}
  .sd-core-num{font-size:40px}
  .sd-hero{gap:12px; padding-bottom:14px}
  .sd-hero .sd-actions{width:100%}
}

/* ================= 一键执行动作芯片（Agent 建议） ================= */
.sd-actions-label{font-family:var(--sd-zh); font-size:11px; letter-spacing:.08em; color:var(--sd-mute)}
.sd-action-chip{
  display:inline-flex; align-items:center; gap:4px;
  padding:5px 11px; border-radius:999px;
  border:1px solid var(--sd-line); background:#fff;
  font-family:var(--sd-zh); font-size:12px; color:var(--sd-ink);
  cursor:pointer; text-decoration:none;
  transition:transform .12s ease, border-color .12s ease, box-shadow .12s ease;
}
.sd-action-chip:hover{transform:translateY(-1px); border-color:var(--sd-teal); box-shadow:0 8px 18px -12px rgba(14,138,128,.55)}
.sd-action-chip--exec{border-style:dashed; color:var(--sd-soft)}
.sd-action-chip--exec:hover{border-style:solid; color:var(--sd-teal)}
.sd-actions-msg{font-family:var(--sd-zh); font-size:11px; color:var(--sd-green)}

/* ================= 降低动效偏好：全部定格在终态 ================= */
@media (prefers-reduced-motion: reduce){
  .sd-rise,.sd-arc,.sd-trace,.sd-fade,.sd-grow,.sd-fill,.sd-pop,.sd-cell,.sd-donut-in,
  .sd-bandpin,.sd-core-rot,.sd-beat,.sd-ping{animation:none !important}
  .sd-radar-sweep,.sd-ping{display:none}
  .sd-arc{stroke-dashoffset:0}
  .sd-trace{stroke-dashoffset:0}
  .sd-ping{opacity:0}
  .sd-sweep,.sd-panel::before,.sd-flow-bar i::after{animation:none !important}
  .sd-badge--run i,.sd-step-dot.run,.sd-caret,.sd-core-rot{animation:none !important}
  .sd-caret{opacity:.8}
  .sd-panel:hover,.sd-stat:hover,.sd-link:hover,.sd-btn:hover,.sd-run:hover:not(:disabled),
  .sd-tool-chip:hover:not(:disabled){transform:none}
  .sd-tool-chip,.sd-tool-input{transition:none}
}
`;
