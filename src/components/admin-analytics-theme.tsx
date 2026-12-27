/**
 * 管理后台 HUD 主题（暗 / 明 双背景可切换，默认暗色）。
 *
 * 结构：
 *   - 暗色（深空蓝大屏，原版调色板）为默认底，直接挂在 .analytics-root / .hud-root 上；
 *   - 浅色（暖纸白天版）整套规则以 [data-an-theme="light"] 前缀覆盖，含 5 条
 *     暗色专属类名改写（.bg-ink / .text-paper …）的回置；
 *   - 切换：document.documentElement.dataset.anTheme="light" 开启浅色，
 *     去掉属性即回暗色；偏好存 localStorage["an-theme"]（默认 dark）。
 *   - THEME_BOOT 必须在页面 <style> 之前内联执行，避免浅色偏好者闪暗一帧。
 *   - 数字/正文字体走全局 tokens.css 的 --font-num / --font-sans（fonts.css 供 @font-face）。
 *
 * 纯 CSS + 一个切换按钮的小段客户端脚本；样式按 an- / analytics- 前缀加作用域。
 */

export const ANALYTICS_FONTS = "";

export const THEME_BOOT = "try{var t=localStorage.getItem('an-theme');if(t==='light')document.documentElement.setAttribute('data-an-theme','light');else document.documentElement.removeAttribute('data-an-theme')}catch(e){}";

export const ANALYTICS_CSS_DARK = `.analytics-root, .hud-root{--an-bg0:#03080f; --an-bg1:#061220; --an-bg2:#0a1b2c;
  --an-panel:rgba(9,25,41,.78); --an-panel2:rgba(12,31,49,.66);
  --an-line:rgba(78,140,190,.22); --an-line2:rgba(78,140,190,.38);
  --an-cyan:#3fe0d0; --an-cyan-soft:#9af2e8; --an-blue:#4ea8ff;
  --an-amber:#ffa24b; --an-red:#ff5d6c; --an-green:#3de3a1;
  --an-ink:#e6f1ff; --an-soft:#a9c0d8; --an-mute:#6e88a3; --an-dim:#4a6076;
  --an-num:var(--font-num);
  --an-zh:var(--font-sans);
  --an-r:10px;
  --an-glow-a:rgba(255,93,108,.18); --an-glow-b:rgba(255,93,108,.3);
  background:var(--an-bg0); color:var(--an-ink); font-family:var(--an-zh);
  min-height:100vh; position:relative; overflow-x:hidden;
  -webkit-font-smoothing:antialiased; text-rendering:optimizeLegibility;
  background-image:
    radial-gradient(1100px 620px at 12% -8%, rgba(63,224,208,.10), transparent 62%),
    radial-gradient(900px 560px at 92% 4%, rgba(78,168,255,.12), transparent 60%),
    radial-gradient(760px 520px at 50% 108%, rgba(78,168,255,.06), transparent 64%);
  background-attachment:fixed;}
.analytics-root::before, .hud-root::before{content:""; position:fixed; inset:0; pointer-events:none; z-index:0;
  background-image:
    linear-gradient(rgba(120,170,220,.045) 1px, transparent 1px),
    linear-gradient(90deg, rgba(120,170,220,.045) 1px, transparent 1px);
  background-size:44px 44px;
  mask-image:radial-gradient(1200px 800px at 50% 10%, #000 30%, transparent 92%);
  -webkit-mask-image:radial-gradient(1200px 800px at 50% 10%, #000 30%, transparent 92%);}
.analytics-root a, .hud-root a{color:inherit;text-decoration:none}
.an-shell{position:relative; z-index:1; max-width:1520px; margin:0 auto; padding:0 28px 56px}
.hud-root{--color-paper:#061220; --color-paper-deep:#0a1b2c; --color-surface:#0c2135;
  --color-ink:#e6f1ff; --color-ink-soft:#b6cade; --color-ink-mute:#8ea7c0;
  --color-line:rgba(78,140,190,.30); --color-line-soft:rgba(78,140,190,.16);
  --color-accent:var(--an-cyan); --color-accent-soft:rgba(63,224,208,.12);
  --color-correct:var(--an-green); --color-correct-soft:rgba(61,227,161,.14);
  --color-wrong:var(--an-red); --color-wrong-soft:rgba(255,93,108,.14);
  --color-mark:rgba(255,162,75,.28); --color-mark-hover:rgba(255,162,75,.4);
  --color-highlight:rgba(255,162,75,.22);
  
  --color-tint-jade:rgba(61,227,161,.14); --color-jade-ink:#5ce8b4;
  --color-tint-amber:rgba(255,162,75,.14); --color-amber-ink:#ffb066;
  --color-tint-indigo:rgba(124,150,255,.14); --color-indigo-ink:#9db1ff;
  --color-tint-rose:rgba(255,93,108,.14); --color-rose-ink:#ff8a94;
  --color-tint-sky:rgba(78,168,255,.14); --color-sky-ink:#7cc4ff;
  
  --background:#061220; --foreground:#e6f1ff; --card:#0c2135; --card-foreground:#e6f1ff;
  --popover:#0c2135; --popover-foreground:#e6f1ff;
  --primary:var(--an-cyan); --primary-foreground:#04151c;
  --secondary:#0a1b2c; --secondary-foreground:#e6f1ff;
  --muted:#0a1b2c; --muted-foreground:#8ea7c0;
  --destructive:var(--an-red); --border:rgba(78,140,190,.30);
  --input:rgba(78,140,190,.38); --ring:var(--an-cyan);}
.hud-root .bg-ink{background:var(--an-cyan); color:#04151c}
.hud-root .border-ink{border-color:var(--an-cyan)}
.hud-root .bg-accent{background:var(--an-cyan); color:#04151c}
.hud-root .bg-wrong{background:var(--an-red); color:#1a0508}
.hud-root .text-paper{color:#04151c}
.hud-root tr:hover.bg-black, .hud-root .hover-bg-black:hover{background:rgba(120,170,220,.06)}
.hud-num{font-family:var(--an-num); font-weight:600; letter-spacing:.01em; font-variant-numeric:tabular-nums}
.hud-row:hover{background:rgba(120,170,220,.05)}
.hud-root input::placeholder, .hud-root textarea::placeholder{color:var(--an-mute)}
.hud-root .signin-chip{border:1px solid var(--an-line); background:rgba(10,26,42,.6); color:var(--an-soft);
  height:30px; padding:0 12px; font-size:12px;}
.hud-root .signin-chip:hover{border-color:var(--an-line2); color:var(--an-ink); background:rgba(18,42,64,.75)}
.hud-root .signin-chip.is-remind{border-color:rgba(255,93,108,.45); color:var(--an-red); background:rgba(255,93,108,.08)}
.hud-root .signin-chip .signin-dot{background:var(--an-mute); box-shadow:none}
.hud-root .signin-chip .signin-dot.is-done{background:var(--an-green); box-shadow:0 0 8px var(--an-green)}
.hud-root .signin-chip.is-remind .signin-dot{background:var(--an-red); box-shadow:0 0 0 3px rgba(255,93,108,.18);
  animation:hud-signin-remind 2.4s ease-in-out infinite;}
@keyframes hud-signin-remind{0%,100%{box-shadow:0 0 0 3px var(--an-glow-a)}
  50%{box-shadow:0 0 0 5px var(--an-glow-b)}}
.hud-root .glass-card, .hud-root .card-soft{border:1px solid var(--an-line); border-radius:var(--an-r);
  background:linear-gradient(155deg, rgba(14,36,58,.86), rgba(6,18,32,.9));
  box-shadow:0 18px 44px -26px rgba(0,0,0,.9), inset 0 1px 0 rgba(140,200,255,.07);
  -webkit-backdrop-filter:none; backdrop-filter:none;}
.hud-root .glass-card:hover, .hud-root .card-soft:hover{border-color:var(--an-line2)}
.hud-root .hero-paper{background-image:none}
.hud-root .glass-card{position:relative}
.hud-root .glass-card::before{content:""; position:absolute; inset:-1px; border-radius:var(--an-r); pointer-events:none;
  background:
    linear-gradient(var(--an-cyan),var(--an-cyan)) top left/14px 1.5px no-repeat,
    linear-gradient(var(--an-cyan),var(--an-cyan)) top left/1.5px 14px no-repeat,
    linear-gradient(var(--an-cyan),var(--an-cyan)) top right/14px 1.5px no-repeat,
    linear-gradient(var(--an-cyan),var(--an-cyan)) top right/1.5px 14px no-repeat,
    linear-gradient(var(--an-cyan),var(--an-cyan)) bottom left/14px 1.5px no-repeat,
    linear-gradient(var(--an-cyan),var(--an-cyan)) bottom left/1.5px 14px no-repeat,
    linear-gradient(var(--an-cyan),var(--an-cyan)) bottom right/14px 1.5px no-repeat,
    linear-gradient(var(--an-cyan),var(--an-cyan)) bottom right/1.5px 14px no-repeat;
  opacity:.62;}
.an-top{display:flex; align-items:center; gap:16px; padding:18px 0 16px; flex-wrap:wrap}
.an-brand{display:flex; align-items:center; gap:11px; min-width:0}
.an-mark{width:30px; height:30px; flex:none; color:var(--an-cyan)}
.an-brand b{font-size:17px; font-weight:700; letter-spacing:.01em; white-space:nowrap}
.an-brand i{font-style:normal; font-size:10.5px; letter-spacing:.22em; color:var(--an-mute); text-transform:uppercase; margin-left:2px}
.an-sp{flex:1}
.an-chip{display:inline-flex; align-items:center; gap:6px; height:30px; padding:0 12px; white-space:nowrap;
  border:1px solid var(--an-line); border-radius:999px; background:rgba(10,26,42,.6);
  font-size:12px; color:var(--an-soft); text-decoration:none;
  transition:border-color .18s, color .18s, background .18s;}
.an-chip:hover{border-color:var(--an-line2); color:var(--an-ink); background:rgba(18,42,64,.75)}
.an-chip b{font-family:var(--an-num); font-weight:600; font-size:13px; color:var(--an-cyan-soft); letter-spacing:.02em}
.an-chip.on{border-color:rgba(63,224,208,.55); color:var(--an-cyan); background:rgba(63,224,208,.10)}
.an-chip.on:hover{background:rgba(63,224,208,.16)}
.an-chip svg{flex:none}
.an-nav{display:flex; align-items:center; gap:8px; flex-wrap:wrap}
.an-navic{opacity:.72; transition:opacity .18s}
.an-chip:hover .an-navic, .an-chip.on .an-navic{opacity:1}
.an-chip .dot{width:6px; height:6px; border-radius:50%; background:var(--an-green); box-shadow:0 0 8px var(--an-green)}
.an-chip.asbtn{cursor:pointer; font-family:var(--an-zh); background:rgba(10,26,42,.6)}
.an-chip.asbtn:hover{border-color:var(--an-red); color:var(--an-red); background:rgba(255,93,108,.10)}
.an-chip.asbtn:focus-visible{outline:2px solid var(--an-cyan); outline-offset:2px}
.an-chip:focus-visible{outline:2px solid var(--an-cyan); outline-offset:2px}
.an-linkbtn:focus-visible, .an-seg a:focus-visible, .an-run:focus-visible, .an-fold:focus-visible, .an-chip.asbtn:focus-visible{outline:2px solid var(--an-cyan); outline-offset:2px}
.an-head{display:flex; align-items:flex-end; gap:20px; padding:8px 0 2px; flex-wrap:wrap}
.an-eyebrow{font-size:10.5px; letter-spacing:.24em; color:var(--an-cyan); text-transform:uppercase; font-family:var(--an-num); font-weight:600}
.an-head h1{font-size:34px; font-weight:700; letter-spacing:.01em; line-height:1.12; margin-top:6px}
.an-head p{font-size:13.5px; color:var(--an-soft); line-height:1.7; text-wrap:pretty; margin-top:4px}
.an-head .left{min-width:300px; flex:1}
.an-head .right{display:flex; align-items:center; gap:8px; flex-wrap:wrap}
.an-seg{display:flex; border:1px solid var(--an-line); border-radius:999px; padding:3px; background:rgba(8,22,36,.7)}
.an-seg a{display:inline-flex; align-items:center; padding:5px 13px; border-radius:999px; font-size:12px; color:var(--an-soft);
  font-family:var(--an-num); font-weight:600; letter-spacing:.03em; transition:background .18s, color .18s;}
.an-seg a:hover{color:var(--an-ink)}
.an-seg a.on{background:var(--an-cyan); color:#04151c; box-shadow:0 0 18px rgba(63,224,208,.35)}
.an-linkbtn{display:inline-flex; align-items:center; gap:7px; height:32px; padding:0 13px; cursor:pointer;
  border:1px solid var(--an-line); border-radius:999px; font-size:12px; color:var(--an-soft); background:none;
  font-family:var(--an-zh); transition:border-color .18s, color .18s, background .18s;}
.an-linkbtn:hover{border-color:var(--an-line2); color:var(--an-ink); background:rgba(20,48,74,.5)}
.an-linkbtn .ar{font-family:var(--an-num); font-weight:600; color:var(--an-cyan)}
.an-panel{position:relative; border-radius:var(--an-r);
  background:linear-gradient(155deg, rgba(14,36,58,.86), rgba(6,18,32,.9));
  border:1px solid var(--an-line);
  box-shadow:0 18px 44px -26px rgba(0,0,0,.9), inset 0 1px 0 rgba(140,200,255,.07);
  padding:16px 16px 14px;
  transition:border-color .25s, box-shadow .25s, transform .25s;}
.an-panel:not(.no-corner):not(.an-kpi-card):hover{border-color:var(--an-line2);
  box-shadow:0 22px 50px -28px rgba(0,0,0,.95), 0 0 0 1px rgba(63,224,208,.10), inset 0 1px 0 rgba(140,200,255,.10);}
.an-hic{flex:none; color:var(--an-cyan); opacity:.92; margin-right:6px; vertical-align:-2px}
.an-ptitle h3{display:inline-flex; align-items:center; gap:0}
.an-inline-link{color:var(--an-cyan); border-bottom:1px dashed rgba(63,224,208,.45); padding-bottom:1px; transition:color .18s, border-color .18s}
.an-inline-link:hover{color:var(--an-cyan-soft); border-bottom-color:var(--an-cyan-soft)}
.an-panel::before{content:""; position:absolute; inset:-1px; border-radius:var(--an-r); pointer-events:none;
  background:
    linear-gradient(var(--an-cyan),var(--an-cyan)) top left/14px 1.5px no-repeat,
    linear-gradient(var(--an-cyan),var(--an-cyan)) top left/1.5px 14px no-repeat,
    linear-gradient(var(--an-cyan),var(--an-cyan)) top right/14px 1.5px no-repeat,
    linear-gradient(var(--an-cyan),var(--an-cyan)) top right/1.5px 14px no-repeat,
    linear-gradient(var(--an-cyan),var(--an-cyan)) bottom left/14px 1.5px no-repeat,
    linear-gradient(var(--an-cyan),var(--an-cyan)) bottom left/1.5px 14px no-repeat,
    linear-gradient(var(--an-cyan),var(--an-cyan)) bottom right/14px 1.5px no-repeat,
    linear-gradient(var(--an-cyan),var(--an-cyan)) bottom right/1.5px 14px no-repeat;
  opacity:.62;}
.an-panel.no-corner::before{display:none}
.an-ptitle{display:flex; align-items:baseline; gap:10px; margin-bottom:12px; flex-wrap:wrap}
.an-ptitle h3{font-size:14.5px; font-weight:600; letter-spacing:.01em}
.an-ptitle .sub{font-size:11px; color:var(--an-mute); line-height:1.5}
.an-ptitle .tail{margin-left:auto; font-family:var(--an-num); font-size:11px; color:var(--an-mute); letter-spacing:.06em; white-space:nowrap}
.an-ptitle .tail b{color:var(--an-cyan-soft); font-weight:600; font-size:12.5px}
.an-row0{display:grid; grid-template-columns:repeat(6,minmax(0,1fr)); gap:12px; margin-top:16px}
.an-row1{display:grid; grid-template-columns:minmax(0,1.05fr) minmax(0,1.55fr) minmax(0,1fr); gap:12px; margin-top:12px}
.an-row2{display:grid; grid-template-columns:minmax(0,1.9fr) minmax(0,1.05fr); gap:12px; margin-top:12px}
.an-row3{display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,1fr); gap:12px; margin-top:12px}
.an-row4{margin-top:12px}
.an-core-row{display:grid; grid-template-columns:minmax(0,1.9fr) minmax(0,1fr); gap:12px; margin-top:12px}
.an-kpi-grid{display:grid; grid-template-columns:1fr 1fr; gap:1px; background:var(--an-line); border-radius:8px; overflow:hidden}
.an-kpi{background:rgba(7,21,36,.92); padding:11px 12px 10px}
.an-kpi .lb{font-size:10.5px; color:var(--an-mute); letter-spacing:.05em; display:flex; align-items:center; gap:6px}
.an-kpi .v{font-family:var(--an-num); font-weight:700; font-size:34px; line-height:1.02; letter-spacing:.01em; margin-top:4px; display:flex; align-items:baseline; gap:4px}
.an-kpi .v small{font-family:var(--an-zh); font-size:11px; font-weight:400; color:var(--an-mute); letter-spacing:0}
.an-kpi .hint{font-size:10px; color:var(--an-dim); margin-top:2px; line-height:1.4}
.an-kpi.c-cyan .v{color:var(--an-cyan)}
.an-kpi.c-amber .v{color:var(--an-amber)}
.an-kpi.c-red .v{color:var(--an-red)}
.an-kpi.c-blue .v{color:var(--an-blue)}
.an-kpi.c-green .v{color:var(--an-green)}
.an-kpi-card{position:relative; overflow:hidden}
.an-kpi-card::after{content:""; position:absolute; left:0; right:0; top:0; height:2px; opacity:.55;
  background:linear-gradient(90deg, transparent, var(--an-k,var(--an-cyan)), transparent);
  transform:scaleX(.72); transform-origin:center; transition:transform .35s ease, opacity .25s;}
.an-kpi-card:hover{transform:translateY(-2px); border-color:var(--an-line2)}
.an-kpi-card:hover::after{transform:scaleX(1); opacity:1}
.an-kic{width:22px; height:22px; flex:none; border-radius:6px; display:inline-flex; align-items:center; justify-content:center;
  color:var(--an-k,var(--an-cyan)); background:color-mix(in srgb, var(--an-k,var(--an-cyan)) 12%, transparent);
  border:1px solid color-mix(in srgb, var(--an-k,var(--an-cyan)) 28%, transparent);
  transition:transform .25s, box-shadow .25s;}
.an-kpi-card:hover .an-kic{transform:scale(1.08); box-shadow:0 0 12px color-mix(in srgb, var(--an-k,var(--an-cyan)) 45%, transparent)}
.an-kpi-card .v{transition:color .25s, text-shadow .25s}
.an-kpi-card:hover .v{text-shadow:0 0 18px color-mix(in srgb, var(--an-k,var(--an-cyan)) 55%, transparent)}
.an-core{display:flex; flex-direction:column; align-items:center; justify-content:center; padding:6px 6px 4px; position:relative}
.an-core .ringwrap{position:relative; width:196px; height:196px}
.an-core svg{width:196px; height:196px; display:block}
.an-core .center{position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center}
.an-core .center .lv{font-size:9.5px; letter-spacing:.22em; color:var(--an-mute); font-family:var(--an-num); text-transform:uppercase}
.an-core .center .n{font-family:var(--an-num); font-weight:700; font-size:44px; line-height:1; color:var(--an-ink); margin-top:2px}
.an-core .center .n em{font-style:normal; font-size:19px; color:var(--an-cyan)}
.an-core .center .t{font-size:11px; color:var(--an-soft); margin-top:3px}
.an-core .legend{display:flex; gap:14px; margin-top:12px; font-size:10.5px; color:var(--an-mute); flex-wrap:wrap; justify-content:center}
.an-core .legend i{display:inline-block; width:7px; height:7px; border-radius:2px; margin-right:5px; vertical-align:1px}
.an-core .legend b{font-family:var(--an-num); font-weight:600; color:var(--an-soft); margin-left:3px}
.an-sparse{display:flex; gap:8px; align-items:flex-start; padding:9px 11px; border-radius:8px;
  border:1px dashed rgba(255,162,75,.4); background:rgba(255,162,75,.07);
  font-size:11px; color:#ffc78e; line-height:1.6;}
.an-sparse b{font-family:var(--an-num); font-weight:700; color:var(--an-amber)}
.an-sparse.blue{border-color:rgba(78,168,255,.35); background:rgba(78,168,255,.07); color:#a9c9e8}
.an-sparse.blue b{color:var(--an-blue)}
.an-dual{display:flex; flex-direction:column; gap:10px}
.an-dual .row{display:flex; align-items:center; gap:10px}
.an-dual .k{font-size:11px; color:var(--an-soft); width:74px; flex:none}
.an-dual .bar{flex:1; height:9px; border-radius:99px; background:rgba(120,170,220,.12); overflow:hidden}
.an-dual .bar i{display:block; height:100%; border-radius:99px}
.an-dual .bar i.c4{background:linear-gradient(90deg,#3fe0d0,#57e8d8)}
.an-dual .bar i.c6{background:linear-gradient(90deg,#4ea8ff,#7cc4ff)}
.an-dual .row:hover .n{color:var(--an-cyan-soft)}
.an-dual .n{font-family:var(--an-num); font-weight:700; font-size:15px; color:var(--an-ink); width:44px; text-align:right; flex:none; transition:color .2s}
.an-dual .n small{font-size:10px; color:var(--an-mute); font-weight:500; margin-left:2px}
@keyframes an-grow{from{transform:scaleX(0)} to{transform:scaleX(1)}}
.an-bar-grow{transform-origin:left center; animation:an-grow .75s cubic-bezier(.16,1,.3,1) both}
.an-minis{display:grid; grid-template-columns:repeat(4,1fr); gap:6px}
.an-mini{display:flex; flex-direction:column; align-items:center; padding:8px 2px; border-radius:8px; transition:background .22s}
.an-mini:hover{background:rgba(20,48,74,.4)}
.an-mini-ring{position:relative; width:74px; height:74px}
.an-mini svg{width:74px; height:74px; display:block}
.an-mini-ic{position:absolute; left:50%; top:50%; display:inline-flex; align-items:center; justify-content:center; transform:translate(-50%,-50%); opacity:.9}
.an-mini:hover .an-mini-ic{opacity:1}
.an-mini .n{font-family:var(--an-num); font-weight:700; font-size:19px; color:var(--an-ink); margin-top:4px; line-height:1}
.an-mini .t{font-size:10.5px; color:var(--an-soft); margin-top:3px}
.an-mini .per{font-size:9.5px; color:var(--an-dim); margin-top:2px}
.an-tlist{display:flex; flex-direction:column; gap:7px}
.an-trow{display:flex; align-items:center; gap:8px; font-size:11.5px; padding:2px 4px; margin:0 -4px; border-radius:6px; transition:background .18s}
.an-trow:hover{background:rgba(20,48,74,.45)}
.an-trow .t{width:82px; flex:none; color:var(--an-soft); transition:color .18s}
.an-trow:hover .t{color:var(--an-ink)}
.an-trow .bar{flex:1; height:7px; border-radius:99px; background:rgba(120,170,220,.12); overflow:hidden}
.an-trow:hover .n{color:var(--an-cyan-soft)}
.an-trow .bar i{display:block; height:100%; border-radius:99px; background:linear-gradient(90deg,var(--an-blue),var(--an-cyan))}
.an-trow .n{font-family:var(--an-num); font-weight:600; font-size:12px; color:var(--an-ink); width:42px; text-align:right}
.an-trow .p{font-family:var(--an-num); font-size:11px; color:var(--an-mute); width:38px; text-align:right}
.an-empty{padding:14px 10px; text-align:center; color:var(--an-mute); font-size:11.5px; line-height:1.8}
.an-empty b{display:block; font-size:13px; color:var(--an-soft); margin-bottom:4px}
.an-insights{display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:10px; padding:12px 14px}
.an-insight{display:flex; gap:9px; align-items:flex-start; font-size:11.5px; line-height:1.65; color:var(--an-soft)}
.an-insight .tag{flex:none; margin-top:2px; height:18px; padding:0 7px; border-radius:4px; display:inline-flex; align-items:center; gap:4px;
  font-size:10px; font-family:var(--an-num); font-weight:700; letter-spacing:.04em;}
.an-insight .tag svg{flex:none}
.an-insight .tag.ok{background:rgba(61,227,161,.14); color:var(--an-green); border:1px solid rgba(61,227,161,.3)}
.an-insight .tag.warn{background:rgba(255,162,75,.14); color:var(--an-amber); border:1px solid rgba(255,162,75,.32)}
.an-insight .tag.info{background:rgba(78,168,255,.14); color:var(--an-blue); border:1px solid rgba(78,168,255,.32)}
.an-insight b{color:var(--an-ink); font-family:var(--an-num); font-weight:700}
.an-ai-head{display:flex; align-items:center; gap:12px; flex-wrap:wrap; margin-bottom:12px}
.an-ai-head h3{font-size:16px; font-weight:600}
.an-ai-title{display:inline-flex; align-items:center; gap:0}
.an-ai-head .an-ai-title .an-hic{color:var(--an-cyan); margin-right:7px}
.an-badge{display:inline-flex; align-items:center; gap:6px; height:24px; padding:0 10px; border-radius:999px;
  font-size:11px; font-family:var(--an-num); font-weight:700; letter-spacing:.05em;}
.an-badge.agent{background:rgba(61,227,161,.12); color:var(--an-green); border:1px solid rgba(61,227,161,.35)}
.an-badge.local{background:rgba(110,136,163,.14); color:var(--an-soft); border:1px solid rgba(110,136,163,.35)}
.an-badge .pulse{width:6px; height:6px; border-radius:50%; background:currentColor; box-shadow:0 0 8px currentColor; animation:an-pulse 1.8s ease-in-out infinite}
@keyframes an-pulse{0%,100%{opacity:1; transform:scale(1)} 50%{opacity:.45; transform:scale(.72)}}
.an-ai-meta{display:inline-flex; align-items:center; gap:5px; font-size:11px; color:var(--an-mute); font-family:var(--an-num); letter-spacing:.04em}
.an-ai-meta b{color:var(--an-cyan-soft); font-weight:600}
.an-ai-banner{display:flex; align-items:flex-start; gap:12px; padding:14px 16px; border-radius:10px;
  border:1px solid rgba(63,224,208,.28); background:linear-gradient(120deg, rgba(63,224,208,.10), rgba(78,168,255,.06));}
.an-ai-banner .k{display:inline-flex; align-items:center; gap:5px; white-space:nowrap; font-family:var(--an-num); font-size:10px; font-weight:700; letter-spacing:.2em; color:var(--an-cyan); text-transform:uppercase; flex:none; padding-top:2px}
.an-ai-banner .h{font-size:17px; font-weight:700; line-height:1.5; color:var(--an-ink)}
.an-ai-banner .h em{font-style:normal; color:var(--an-cyan)}
.an-ai-banner .s{font-size:12.5px; color:var(--an-soft); line-height:1.8; margin-top:4px; white-space:pre-line}
.an-ai-grid{display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1.15fr); gap:12px; margin-top:12px}
.an-decision{display:flex; gap:10px; padding:11px 12px; border-radius:0 8px 8px 0; border-left:2px solid var(--an-cyan); background:rgba(63,224,208,.05); margin-bottom:8px; transition:background .2s, transform .2s, box-shadow .2s}
.an-decision:hover{background:rgba(63,224,208,.10); transform:translateX(2px); box-shadow:0 0 0 1px rgba(63,224,208,.16)}
.an-decision:last-child{margin-bottom:0}
.an-decision .idx{font-family:var(--an-num); font-weight:700; font-size:22px; color:var(--an-cyan); line-height:1; flex:none; width:22px}
.an-decision .body{min-width:0}
.an-decision .t{font-size:13px; font-weight:600; color:var(--an-ink); display:flex; align-items:center; gap:8px; flex-wrap:wrap}
.an-decision .type{font-size:9.5px; font-family:var(--an-num); font-weight:700; letter-spacing:.08em; color:var(--an-cyan-soft); border:1px solid rgba(63,224,208,.35); border-radius:4px; padding:1px 5px}
.an-decision .r{font-size:11.5px; color:var(--an-soft); line-height:1.7; margin-top:3px}
.an-decision .i{font-size:11px; color:var(--an-green); margin-top:5px; line-height:1.6}
.an-decision .i::before{content:"▸ 预期 "; color:var(--an-mute); font-family:var(--an-num); font-size:10px}
.an-act{width:100%; border-collapse:collapse; font-size:11.5px}
.an-act th{text-align:left; font-weight:600; color:var(--an-mute); font-size:10.5px; letter-spacing:.06em; padding:0 8px 7px 0; white-space:nowrap}
.an-act td{padding:8px 8px 8px 0; border-top:1px solid rgba(78,140,190,.14); vertical-align:top; line-height:1.6; color:var(--an-soft); transition:background .18s}
.an-act tbody tr:hover td{background:rgba(63,224,208,.05)}
.an-act td.t{color:var(--an-ink); font-weight:600; min-width:96px}
.an-act .own{font-size:10px; color:var(--an-soft); background:rgba(120,170,220,.10); border:1px solid rgba(78,140,190,.3); border-radius:4px; padding:1px 6px; white-space:nowrap}
.an-act .pri{font-family:var(--an-num); font-weight:700; font-size:10px; letter-spacing:.06em}
.an-act .pri.high{color:var(--an-amber)}
.an-act .pri.norm{color:var(--an-mute)}
.an-act td.m{color:var(--an-cyan-soft); font-size:10.5px; line-height:1.6}
.an-follow{margin-top:10px; padding:10px 12px; border-radius:8px; border:1px dashed rgba(78,168,255,.35); background:rgba(78,168,255,.06); font-size:11.5px; color:#a9c9e8; line-height:1.7}
.an-follow b{display:inline-flex; align-items:center; gap:4px; color:var(--an-blue); font-family:var(--an-num); font-size:10px; letter-spacing:.14em; margin-right:6px}
.an-follow b svg{flex:none}
.an-trace{display:flex; flex-direction:column; gap:0; margin-top:4px}
.an-step{display:flex; gap:10px; align-items:flex-start; padding:7px 0; position:relative}
.an-step:not(:last-child)::before{content:""; position:absolute; left:9px; top:22px; bottom:-2px; width:1px; background:rgba(78,140,190,.3)}
.an-step .dot{width:19px; height:19px; flex:none; border-radius:50%; display:flex; align-items:center; justify-content:center; font-family:var(--an-num); font-size:9px; font-weight:700; z-index:1}
.an-step .dot.done{background:rgba(61,227,161,.15); color:var(--an-green); border:1px solid rgba(61,227,161,.5)}
.an-step .dot.fallback{background:rgba(255,162,75,.15); color:var(--an-amber); border:1px solid rgba(255,162,75,.5)}
.an-step .dot.warn{background:rgba(78,168,255,.15); color:var(--an-blue); border:1px solid rgba(78,168,255,.5)}
.an-step .dot.idle{background:rgba(10,26,42,.6); color:var(--an-dim); border:1px solid rgba(78,140,190,.25)}
.an-step .dot.run{background:rgba(63,224,208,.16); color:var(--an-cyan); border:1px solid rgba(63,224,208,.6); animation:an-pulse 1.4s ease-in-out infinite}
.an-step.is-active .t{color:var(--an-cyan)}
.an-step.is-done .dot{animation:an-pop .32s cubic-bezier(.16,1,.3,1) both}
@keyframes an-pop{from{transform:scale(.6); opacity:.4} to{transform:scale(1); opacity:1}}
.an-step .body{min-width:0; flex:1}
.an-trace-live .an-step{animation:an-in .35s cubic-bezier(.16,1,.3,1) both}
.an-trace-head{flex-wrap:wrap; row-gap:4px}
.an-trace-sub{display:inline-flex; align-items:center; gap:4px; color:var(--an-green)}
.an-fold{margin-left:auto; display:inline-flex; align-items:center; gap:3px; height:24px; padding:0 9px; cursor:pointer;
  border:1px solid var(--an-line); border-radius:999px; background:rgba(10,26,42,.6); color:var(--an-soft);
  font-family:var(--an-zh); font-size:11px; transition:border-color .18s, color .18s, background .18s;}
.an-fold:hover{border-color:var(--an-line2); color:var(--an-ink); background:rgba(18,42,64,.75)}
.an-fold svg{transition:transform .22s}
.an-fold svg.rot{transform:rotate(180deg)}
.an-step .t .st{display:inline-flex; align-items:center; gap:3px; font-family:var(--an-num); font-size:9.5px; letter-spacing:.06em}
.an-step .t .st.done{color:var(--an-green)}
.an-step .t .st.fallback{color:var(--an-amber)}
.an-step .t .st.warn{color:var(--an-blue)}
.an-step .t .st svg{flex:none}
.an-prog{height:3px; border-radius:99px; background:rgba(120,170,220,.12); overflow:hidden; margin:2px 0 10px}
.an-prog i{display:block; height:100%; border-radius:99px; background:linear-gradient(90deg,var(--an-blue),var(--an-cyan)); transition:width .45s cubic-bezier(.16,1,.3,1); box-shadow:0 0 10px rgba(63,224,208,.5)}
.an-live-ms{color:var(--an-cyan) !important}
.an-spin-ic{animation:an-spin .85s linear infinite}
.an-step .t{font-size:12px; color:var(--an-ink); font-weight:600; display:flex; align-items:baseline; gap:8px; flex-wrap:wrap}
.an-step .t .ms{font-family:var(--an-num); font-weight:500; font-size:10px; color:var(--an-mute)}
.an-step .t .tool{font-family:var(--an-num); font-size:9.5px; letter-spacing:.06em; color:var(--an-dim)}
.an-step .s{font-size:11px; color:var(--an-soft); line-height:1.6; margin-top:2px}
.an-run{display:inline-flex; align-items:center; gap:8px; height:36px; padding:0 18px; cursor:pointer;
  border-radius:999px; border:1px solid rgba(63,224,208,.6); background:rgba(63,224,208,.12);
  color:var(--an-cyan); font-family:var(--an-zh); font-size:12.5px; font-weight:600;
  transition:background .18s, box-shadow .18s, color .18s;}
.an-run:hover{background:rgba(63,224,208,.22); box-shadow:0 0 22px rgba(63,224,208,.3); transform:translateY(-1px)}
.an-run:active{transform:translateY(0)}
.an-run{transition:background .18s, box-shadow .18s, color .18s, transform .12s}
.an-run svg{flex:none}
.an-run:disabled{opacity:.55; cursor:default; box-shadow:none; transform:none}
@keyframes an-spin{to{transform:rotate(360deg)}}
.an-msg{display:flex; align-items:flex-start; gap:7px; font-size:11.5px; line-height:1.7; margin-top:8px}
.an-msg svg{flex:none; margin-top:2px}
.an-msg.err{color:var(--an-red)}
.an-msg.ok{color:var(--an-green)}
.an-msg .an-retry{display:inline-flex; align-items:center; gap:4px; height:22px; padding:0 8px; margin-left:4px; cursor:pointer;
  border:1px solid rgba(255,93,108,.5); border-radius:999px; background:rgba(255,93,108,.1); color:var(--an-red);
  font-family:var(--an-zh); font-size:10.5px; transition:background .18s, border-color .18s;}
.an-msg .an-retry:hover{background:rgba(255,93,108,.2); border-color:var(--an-red)}
@keyframes an-in{from{opacity:0; transform:translateY(6px)} to{opacity:1; transform:translateY(0)}}
.an-in{animation:an-in .5s cubic-bezier(.16,1,.3,1) both}
.an-panel{animation:an-in .45s cubic-bezier(.16,1,.3,1) both}
@keyframes an-fade{from{opacity:0} to{opacity:1}}
.an-kpi-card{animation:an-fade .45s cubic-bezier(.16,1,.3,1) both}
.an-row1 .an-panel:nth-child(2){animation-delay:.06s}
.an-row1 .an-panel:nth-child(3){animation-delay:.12s}
.an-row2 .an-panel:nth-child(2){animation-delay:.08s}
.an-row3 .an-panel:nth-child(2){animation-delay:.06s}
.an-row3 .an-panel:nth-child(3){animation-delay:.12s}
@keyframes an-dash{from{stroke-dashoffset:var(--an-c,490)} to{stroke-dashoffset:var(--an-o,490)}}
.an-ring-anim{animation:an-dash 900ms cubic-bezier(.16,1,.3,1) both}
.an-ring-tip{filter:drop-shadow(0 0 6px var(--an-cyan)); animation:an-tip 2.6s ease-in-out infinite}
@keyframes an-tip{0%,100%{opacity:.95} 50%{opacity:.45}}
.an-ring-glow{animation:an-dash 900ms cubic-bezier(.16,1,.3,1) both, an-breathe 4.5s ease-in-out 1s infinite}
@keyframes an-breathe{0%,100%{opacity:1} 50%{opacity:.86}}
.an-foot{margin-top:14px; padding:12px 2px 0; border-top:1px solid rgba(78,140,190,.14); font-size:10.5px; color:var(--an-dim); line-height:1.9}
.an-foot b{color:var(--an-mute); font-weight:600}
@keyframes an-tv-bar{from{transform:scaleY(0); opacity:.2} to{transform:scaleY(1); opacity:1}}
@keyframes an-tv-act{from{opacity:0} to{opacity:1}}
.an-tv-bar{transform-origin:center bottom; transform-box:fill-box; animation:an-tv-bar .6s cubic-bezier(.16,1,.3,1) both}
.an-tv-act{animation:an-tv-act .5s ease both}
.an-tv-halo{animation:an-tv-halo 2.8s ease-in-out infinite}
@keyframes an-tv-halo{0%,100%{opacity:.9} 50%{opacity:.25}}
@media (max-width:1100px){
.an-row0{grid-template-columns:repeat(3,minmax(0,1fr))}
.an-row1, .an-row2, .an-row3, .an-ai-grid, .an-core-row{grid-template-columns:1fr}
.an-insights{grid-template-columns:1fr}
.an-shell{padding:0 16px 40px}
}
@media (max-width:820px){
.an-top{gap:8px; row-gap:10px}
.an-brand i{display:none}
.an-sp{display:none}
.an-head h1{font-size:26px}
}
.an-row5{grid-template-columns:repeat(5,minmax(0,1fr))}
@media (max-width:1100px){
.an-row5{grid-template-columns:repeat(3,minmax(0,1fr))}
}
@media (max-width:820px){
.an-row5{grid-template-columns:repeat(2,minmax(0,1fr))}
}
.an-row4c{grid-template-columns:repeat(4,minmax(0,1fr))}
@media (max-width:1100px){
.an-row4c{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@media (max-width:560px){
.an-row4c{grid-template-columns:1fr}
}
@media (prefers-reduced-motion:reduce){
.an-in, .an-panel, .an-kpi-card, .an-ring-anim, .an-ring-glow, .an-ring-tip, .an-bar-grow, .an-tv, .an-tv-bar, .an-tv-act, .an-tv-halo, .an-badge .pulse, .an-step .dot.run, .an-step.is-done .dot, .an-trace-live .an-step, .an-chip, .an-panel, .an-kpi-card, .an-decision, .an-mini, .an-trow, .an-dual .n, .an-run, .an-fold, .an-spin-ic{animation:none !important; transition:none !important;}
.an-run .spin{animation:none !important}
.hud-root .signin-chip.is-remind .signin-dot{animation:none !important}
.an-kpi-card:hover{transform:none}
}`;

export const ANALYTICS_CSS_LIGHT = `[data-an-theme="light"] .analytics-root, [data-an-theme="light"] .hud-root{--an-bg0:#faf8f3; --an-bg1:#f5f1e6; --an-bg2:#ece5d4;
  --an-panel:rgba(255,253,249,.92); --an-panel2:rgba(255,252,246,.8);
  --an-line:rgba(23,24,26,.12); --an-line2:rgba(14,138,128,.42);
  --an-track:rgba(23,24,26,.08);
  --an-cyan:#0e8a80; --an-cyan-soft:#0b726a; --an-blue:#2563eb;
  --an-amber:#b86a0b; --an-red:#c2402f; --an-green:#0f8f63;
  --an-ink:#17181a; --an-soft:#4a4d53; --an-mute:#767a82; --an-dim:#a9adb4;
  --an-num:"Rajdhani","Bahnschrift","DIN Alternate","Segoe UI",sans-serif;
  --an-zh:"HarmonyOS Sans SC","Noto Sans SC","Microsoft YaHei","PingFang SC","Source Han Sans SC","Segoe UI",sans-serif;
  --an-r:10px; --an-glow-a:rgba(194,64,47,.16); --an-glow-b:rgba(194,64,47,.26);
  background:var(--an-bg0); color:var(--an-ink); font-family:var(--an-zh);
  min-height:100vh; position:relative; overflow-x:hidden;
  -webkit-font-smoothing:antialiased; text-rendering:optimizeLegibility;
  background-image:
    radial-gradient(1100px 620px at 10% -10%, rgba(255,196,102,.20), transparent 62%),
    radial-gradient(980px 600px at 94% -6%, rgba(120,180,250,.22), transparent 62%),
    radial-gradient(820px 560px at 50% 112%, rgba(88,200,186,.10), transparent 66%);
  background-attachment:fixed;}
[data-an-theme="light"] .analytics-root::before, [data-an-theme="light"] .hud-root::before{content:""; position:fixed; inset:0; pointer-events:none; z-index:0;
  background-image:
    linear-gradient(rgba(23,24,26,.028) 1px, transparent 1px),
    linear-gradient(90deg, rgba(23,24,26,.028) 1px, transparent 1px);
  background-size:44px 44px;
  mask-image:radial-gradient(1200px 800px at 50% 10%, #000 30%, transparent 92%);
  -webkit-mask-image:radial-gradient(1200px 800px at 50% 10%, #000 30%, transparent 92%);}
[data-an-theme="light"] .analytics-root a, [data-an-theme="light"] .hud-root a{color:inherit;text-decoration:none}
[data-an-theme="light"] .an-shell{position:relative; z-index:1; max-width:1520px; margin:0 auto; padding:0 28px 56px}
[data-an-theme="light"] .hud-root{--color-paper:#faf8f3; --color-paper-deep:#f3eee2; --color-surface:#fffdf9;
  --color-ink:#17181a; --color-ink-soft:#4a4d53; --color-ink-mute:#767a82;
  --color-line:rgba(23,24,26,.12); --color-line-soft:rgba(23,24,26,.07);
  --color-accent:var(--an-cyan); --color-accent-soft:rgba(14,138,128,.10);
  --color-correct:var(--an-green); --color-correct-soft:rgba(15,143,99,.10);
  --color-wrong:var(--an-red); --color-wrong-soft:rgba(194,64,47,.10);
  --color-mark:rgba(245,158,11,.26); --color-mark-hover:rgba(245,158,11,.40);
  --color-highlight:rgba(245,158,11,.20);
  
  --color-tint-jade:rgba(15,143,99,.10); --color-jade-ink:#0b6e4c;
  --color-tint-amber:rgba(184,106,11,.10); --color-amber-ink:#8a5208;
  --color-tint-indigo:rgba(109,94,242,.10); --color-indigo-ink:#4f43c4;
  --color-tint-rose:rgba(194,64,47,.10); --color-rose-ink:#a8382a;
  --color-tint-sky:rgba(37,99,235,.09); --color-sky-ink:#1d4fb8;
  
  --background:#faf8f3; --foreground:#17181a; --card:#fffdf9; --card-foreground:#17181a;
  --popover:#fffdf9; --popover-foreground:#17181a;
  --primary:var(--an-cyan); --primary-foreground:#f4fffd;
  --secondary:#f3eee2; --secondary-foreground:#17181a;
  --muted:#f3eee2; --muted-foreground:#767a82;
  --destructive:var(--an-red); --border:rgba(23,24,26,.12);
  --input:rgba(23,24,26,.16); --ring:var(--an-cyan);}
[data-an-theme="light"] .hud-root tr:hover.bg-black, [data-an-theme="light"] .hud-root .hover-bg-black:hover{background:rgba(14,138,128,.05)}
[data-an-theme="light"] .hud-num{font-family:var(--an-num); font-weight:600; letter-spacing:.01em; font-variant-numeric:tabular-nums}
[data-an-theme="light"] .hud-row:hover{background:rgba(14,138,128,.05)}
[data-an-theme="light"] .hud-root input::placeholder, [data-an-theme="light"] .hud-root textarea::placeholder{color:var(--an-mute)}
[data-an-theme="light"] .hud-root .signin-chip{border:1px solid var(--an-line); background:rgba(255,255,255,.72); color:var(--an-soft);
  height:30px; padding:0 12px; font-size:12px;}
[data-an-theme="light"] .hud-root .signin-chip:hover{border-color:var(--an-line2); color:var(--an-ink); background:#fff}
[data-an-theme="light"] .hud-root .signin-chip.is-remind{border-color:rgba(194,64,47,.45); color:var(--an-red); background:rgba(194,64,47,.06)}
[data-an-theme="light"] .hud-root .signin-chip .signin-dot{background:var(--an-mute); box-shadow:none}
[data-an-theme="light"] .hud-root .signin-chip .signin-dot.is-done{background:var(--an-green); box-shadow:none}
[data-an-theme="light"] .hud-root .signin-chip.is-remind .signin-dot{background:var(--an-red); box-shadow:0 0 0 3px rgba(194,64,47,.16);
  animation:hud-signin-remind 2.4s ease-in-out infinite;}
[data-an-theme="light"] .hud-root .glass-card, [data-an-theme="light"] .hud-root .card-soft{border:1px solid var(--an-line); border-radius:var(--an-r);
  background:linear-gradient(155deg, rgba(255,254,250,.95), rgba(253,249,242,.92));
  box-shadow:0 16px 36px -28px rgba(70,52,20,.38), inset 0 1px 0 #fff;
  -webkit-backdrop-filter:none; backdrop-filter:none;}
[data-an-theme="light"] .hud-root .glass-card:hover, [data-an-theme="light"] .hud-root .card-soft:hover{border-color:var(--an-line2)}
[data-an-theme="light"] .hud-root .hero-paper{background-image:none}
[data-an-theme="light"] .hud-root .glass-card{position:relative}
[data-an-theme="light"] .hud-root .glass-card::before{content:""; position:absolute; inset:-1px; border-radius:var(--an-r); pointer-events:none;
  background:
    linear-gradient(var(--an-cyan),var(--an-cyan)) top left/14px 1.5px no-repeat,
    linear-gradient(var(--an-cyan),var(--an-cyan)) top left/1.5px 14px no-repeat,
    linear-gradient(var(--an-cyan),var(--an-cyan)) top right/14px 1.5px no-repeat,
    linear-gradient(var(--an-cyan),var(--an-cyan)) top right/1.5px 14px no-repeat,
    linear-gradient(var(--an-cyan),var(--an-cyan)) bottom left/14px 1.5px no-repeat,
    linear-gradient(var(--an-cyan),var(--an-cyan)) bottom left/1.5px 14px no-repeat,
    linear-gradient(var(--an-cyan),var(--an-cyan)) bottom right/14px 1.5px no-repeat,
    linear-gradient(var(--an-cyan),var(--an-cyan)) bottom right/1.5px 14px no-repeat;
  opacity:.55;}
[data-an-theme="light"] .an-top{display:flex; align-items:center; gap:16px; padding:18px 0 16px; flex-wrap:wrap}
[data-an-theme="light"] .an-brand{display:flex; align-items:center; gap:11px; min-width:0}
[data-an-theme="light"] .an-mark{width:30px; height:30px; flex:none; color:var(--an-cyan)}
[data-an-theme="light"] .an-brand b{font-size:17px; font-weight:700; letter-spacing:.01em; white-space:nowrap; color:var(--an-ink)}
[data-an-theme="light"] .an-brand i{font-style:normal; font-size:10.5px; letter-spacing:.22em; color:var(--an-mute); text-transform:uppercase; margin-left:2px}
[data-an-theme="light"] .an-sp{flex:1}
[data-an-theme="light"] .an-chip{display:inline-flex; align-items:center; gap:6px; height:30px; padding:0 12px; white-space:nowrap;
  border:1px solid var(--an-line); border-radius:999px; background:rgba(255,255,255,.72);
  font-size:12px; color:var(--an-soft); text-decoration:none;
  transition:border-color .18s, color .18s, background .18s;}
[data-an-theme="light"] .an-chip:hover{border-color:var(--an-line2); color:var(--an-ink); background:#fff}
[data-an-theme="light"] .an-chip b{font-family:var(--an-num); font-weight:600; font-size:13px; color:var(--an-cyan-soft); letter-spacing:.02em}
[data-an-theme="light"] .an-chip.on{border-color:rgba(14,138,128,.50); color:var(--an-cyan); background:rgba(14,138,128,.10)}
[data-an-theme="light"] .an-chip.on:hover{background:rgba(14,138,128,.15)}
[data-an-theme="light"] .an-chip svg{flex:none}
[data-an-theme="light"] .an-nav{display:flex; align-items:center; gap:8px; flex-wrap:wrap}
[data-an-theme="light"] .an-navic{opacity:.72; transition:opacity .18s}
[data-an-theme="light"] .an-chip:hover .an-navic, [data-an-theme="light"] .an-chip.on .an-navic{opacity:1}
[data-an-theme="light"] .an-chip .dot{width:6px; height:6px; border-radius:50%; background:var(--an-green); box-shadow:none}
[data-an-theme="light"] .an-chip.asbtn{cursor:pointer; font-family:var(--an-zh); background:rgba(255,255,255,.72)}
[data-an-theme="light"] .an-chip.asbtn:hover{border-color:rgba(194,64,47,.5); color:var(--an-red); background:rgba(194,64,47,.07)}
[data-an-theme="light"] .an-chip.asbtn:focus-visible{outline:2px solid var(--an-cyan); outline-offset:2px}
[data-an-theme="light"] .an-chip:focus-visible{outline:2px solid var(--an-cyan); outline-offset:2px}
[data-an-theme="light"] .an-linkbtn:focus-visible, [data-an-theme="light"] .an-seg a:focus-visible, [data-an-theme="light"] .an-run:focus-visible, [data-an-theme="light"] .an-fold:focus-visible, [data-an-theme="light"] .an-chip.asbtn:focus-visible{outline:2px solid var(--an-cyan); outline-offset:2px}
[data-an-theme="light"] .an-head{display:flex; align-items:flex-end; gap:20px; padding:8px 0 2px; flex-wrap:wrap}
[data-an-theme="light"] .an-eyebrow{font-size:10.5px; letter-spacing:.24em; color:var(--an-cyan); text-transform:uppercase; font-family:var(--an-num); font-weight:600}
[data-an-theme="light"] .an-head h1{font-size:34px; font-weight:700; letter-spacing:.01em; line-height:1.12; margin-top:6px; color:var(--an-ink)}
[data-an-theme="light"] .an-head p{font-size:13.5px; color:var(--an-soft); line-height:1.7; text-wrap:pretty; margin-top:4px}
[data-an-theme="light"] .an-head .left{min-width:300px; flex:1}
[data-an-theme="light"] .an-head .right{display:flex; align-items:center; gap:8px; flex-wrap:wrap}
[data-an-theme="light"] .an-seg{display:flex; border:1px solid var(--an-line); border-radius:999px; padding:3px; background:rgba(255,255,255,.72)}
[data-an-theme="light"] .an-seg a{display:inline-flex; align-items:center; padding:5px 13px; border-radius:999px; font-size:12px; color:var(--an-soft);
  font-family:var(--an-num); font-weight:600; letter-spacing:.03em; transition:background .18s, color .18s;}
[data-an-theme="light"] .an-seg a:hover{color:var(--an-ink); background:rgba(23,24,26,.05)}
[data-an-theme="light"] .an-seg a.on{background:var(--an-cyan); color:#f6fffd; box-shadow:0 6px 14px -8px rgba(14,138,128,.65)}
[data-an-theme="light"] .an-linkbtn{display:inline-flex; align-items:center; gap:7px; height:32px; padding:0 13px; cursor:pointer;
  border:1px solid var(--an-line); border-radius:999px; font-size:12px; color:var(--an-soft); background:rgba(255,255,255,.65);
  font-family:var(--an-zh); transition:border-color .18s, color .18s, background .18s;}
[data-an-theme="light"] .an-linkbtn:hover{border-color:var(--an-line2); color:var(--an-ink); background:#fff}
[data-an-theme="light"] .an-linkbtn .ar{font-family:var(--an-num); font-weight:600; color:var(--an-cyan)}
[data-an-theme="light"] .an-panel{position:relative; border-radius:var(--an-r);
  background:linear-gradient(155deg, rgba(255,254,250,.95), rgba(253,249,242,.92));
  border:1px solid var(--an-line);
  box-shadow:0 16px 36px -28px rgba(70,52,20,.38), inset 0 1px 0 #fff;
  padding:16px 16px 14px;
  transition:border-color .25s, box-shadow .25s, transform .25s;}
[data-an-theme="light"] .an-panel:not(.no-corner):not(.an-kpi-card):hover{border-color:var(--an-line2);
  box-shadow:0 20px 42px -28px rgba(70,52,20,.45), inset 0 1px 0 #fff;}
[data-an-theme="light"] .an-hic{flex:none; color:var(--an-cyan); opacity:.92; margin-right:6px; vertical-align:-2px}
[data-an-theme="light"] .an-ptitle h3{display:inline-flex; align-items:center; gap:0; color:var(--an-ink)}
[data-an-theme="light"] .an-inline-link{color:var(--an-cyan); border-bottom:1px dashed rgba(14,138,128,.45); padding-bottom:1px; transition:color .18s, border-color .18s}
[data-an-theme="light"] .an-inline-link:hover{color:var(--an-cyan-soft); border-bottom-color:var(--an-cyan-soft)}
[data-an-theme="light"] .an-panel::before{content:""; position:absolute; inset:-1px; border-radius:var(--an-r); pointer-events:none;
  background:
    linear-gradient(var(--an-cyan),var(--an-cyan)) top left/14px 1.5px no-repeat,
    linear-gradient(var(--an-cyan),var(--an-cyan)) top left/1.5px 14px no-repeat,
    linear-gradient(var(--an-cyan),var(--an-cyan)) top right/14px 1.5px no-repeat,
    linear-gradient(var(--an-cyan),var(--an-cyan)) top right/1.5px 14px no-repeat,
    linear-gradient(var(--an-cyan),var(--an-cyan)) bottom left/14px 1.5px no-repeat,
    linear-gradient(var(--an-cyan),var(--an-cyan)) bottom left/1.5px 14px no-repeat,
    linear-gradient(var(--an-cyan),var(--an-cyan)) bottom right/14px 1.5px no-repeat,
    linear-gradient(var(--an-cyan),var(--an-cyan)) bottom right/1.5px 14px no-repeat;
  opacity:.55;}
[data-an-theme="light"] .an-panel.no-corner::before{display:none}
[data-an-theme="light"] .an-ptitle{display:flex; align-items:baseline; gap:10px; margin-bottom:12px; flex-wrap:wrap}
[data-an-theme="light"] .an-ptitle h3{font-size:14.5px; font-weight:600; letter-spacing:.01em}
[data-an-theme="light"] .an-ptitle .sub{font-size:11px; color:var(--an-mute); line-height:1.5}
[data-an-theme="light"] .an-ptitle .tail{margin-left:auto; font-family:var(--an-num); font-size:11px; color:var(--an-mute); letter-spacing:.06em; white-space:nowrap}
[data-an-theme="light"] .an-ptitle .tail b{color:var(--an-cyan-soft); font-weight:600; font-size:12.5px}
[data-an-theme="light"] .an-row0{display:grid; grid-template-columns:repeat(6,minmax(0,1fr)); gap:12px; margin-top:16px}
[data-an-theme="light"] .an-row1{display:grid; grid-template-columns:minmax(0,1.05fr) minmax(0,1.55fr) minmax(0,1fr); gap:12px; margin-top:12px}
[data-an-theme="light"] .an-row2{display:grid; grid-template-columns:minmax(0,1.9fr) minmax(0,1.05fr); gap:12px; margin-top:12px}
[data-an-theme="light"] .an-row3{display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,1fr); gap:12px; margin-top:12px}
[data-an-theme="light"] .an-row4{margin-top:12px}
[data-an-theme="light"] .an-core-row{display:grid; grid-template-columns:minmax(0,1.9fr) minmax(0,1fr); gap:12px; margin-top:12px}
[data-an-theme="light"] .an-kpi-grid{display:grid; grid-template-columns:1fr 1fr; gap:1px; background:var(--an-line); border-radius:8px; overflow:hidden}
[data-an-theme="light"] .an-kpi{background:rgba(255,253,248,.95); padding:11px 12px 10px}
[data-an-theme="light"] .an-kpi .lb{font-size:10.5px; color:var(--an-mute); letter-spacing:.05em; display:flex; align-items:center; gap:6px}
[data-an-theme="light"] .an-kpi .v{font-family:var(--an-num); font-weight:700; font-size:34px; line-height:1.02; letter-spacing:.01em; margin-top:4px; display:flex; align-items:baseline; gap:4px; color:var(--an-ink)}
[data-an-theme="light"] .an-kpi .v small{font-family:var(--an-zh); font-size:11px; font-weight:400; color:var(--an-mute); letter-spacing:0}
[data-an-theme="light"] .an-kpi .hint{font-size:10px; color:var(--an-mute); margin-top:2px; line-height:1.4}
[data-an-theme="light"] .an-kpi.c-cyan .v{color:var(--an-cyan)}
[data-an-theme="light"] .an-kpi.c-amber .v{color:var(--an-amber)}
[data-an-theme="light"] .an-kpi.c-red .v{color:var(--an-red)}
[data-an-theme="light"] .an-kpi.c-blue .v{color:var(--an-blue)}
[data-an-theme="light"] .an-kpi.c-green .v{color:var(--an-green)}
[data-an-theme="light"] .an-kpi-card{position:relative; overflow:hidden}
[data-an-theme="light"] .an-kpi-card::after{content:""; position:absolute; left:0; right:0; top:0; height:2px; opacity:.62;
  background:linear-gradient(90deg, transparent, var(--an-k,var(--an-cyan)), transparent);
  transform:scaleX(.72); transform-origin:center; transition:transform .35s ease, opacity .25s;}
[data-an-theme="light"] .an-kpi-card:hover{transform:translateY(-2px); border-color:var(--an-line2)}
[data-an-theme="light"] .an-kpi-card:hover::after{transform:scaleX(1); opacity:1}
[data-an-theme="light"] .an-kic{width:22px; height:22px; flex:none; border-radius:6px; display:inline-flex; align-items:center; justify-content:center;
  color:var(--an-k,var(--an-cyan)); background:color-mix(in srgb, var(--an-k,var(--an-cyan)) 10%, transparent);
  border:1px solid color-mix(in srgb, var(--an-k,var(--an-cyan)) 26%, transparent);
  transition:transform .25s, box-shadow .25s;}
[data-an-theme="light"] .an-kpi-card:hover .an-kic{transform:scale(1.08); box-shadow:0 4px 10px -4px color-mix(in srgb, var(--an-k,var(--an-cyan)) 45%, transparent)}
[data-an-theme="light"] .an-kpi-card .v{transition:color .25s, text-shadow .25s}
[data-an-theme="light"] .an-kpi-card:hover .v{text-shadow:0 0 14px color-mix(in srgb, var(--an-k,var(--an-cyan)) 35%, transparent)}
[data-an-theme="light"] .an-core{display:flex; flex-direction:column; align-items:center; justify-content:center; padding:6px 6px 4px; position:relative}
[data-an-theme="light"] .an-core .ringwrap{position:relative; width:196px; height:196px}
[data-an-theme="light"] .an-core svg{width:196px; height:196px; display:block}
[data-an-theme="light"] .an-core .center{position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center}
[data-an-theme="light"] .an-core .center .lv{font-size:9.5px; letter-spacing:.22em; color:var(--an-mute); font-family:var(--an-num); text-transform:uppercase}
[data-an-theme="light"] .an-core .center .n{font-family:var(--an-num); font-weight:700; font-size:44px; line-height:1; color:var(--an-ink); margin-top:2px}
[data-an-theme="light"] .an-core .center .n em{font-style:normal; font-size:19px; color:var(--an-cyan)}
[data-an-theme="light"] .an-core .center .t{font-size:11px; color:var(--an-soft); margin-top:3px}
[data-an-theme="light"] .an-core .legend{display:flex; gap:14px; margin-top:12px; font-size:10.5px; color:var(--an-mute); flex-wrap:wrap; justify-content:center}
[data-an-theme="light"] .an-core .legend i{display:inline-block; width:7px; height:7px; border-radius:2px; margin-right:5px; vertical-align:1px}
[data-an-theme="light"] .an-core .legend b{font-family:var(--an-num); font-weight:600; color:var(--an-soft); margin-left:3px}
[data-an-theme="light"] .an-sparse{display:flex; gap:8px; align-items:flex-start; padding:9px 11px; border-radius:8px;
  border:1px dashed rgba(184,106,11,.42); background:rgba(255,196,102,.18);
  font-size:11px; color:#7a4a08; line-height:1.6;}
[data-an-theme="light"] .an-sparse b{font-family:var(--an-num); font-weight:700; color:var(--an-amber)}
[data-an-theme="light"] .an-sparse.blue{border-color:rgba(37,99,235,.30); background:rgba(37,99,235,.07); color:#2b4f95}
[data-an-theme="light"] .an-sparse.blue b{color:var(--an-blue)}
[data-an-theme="light"] .an-dual{display:flex; flex-direction:column; gap:10px}
[data-an-theme="light"] .an-dual .row{display:flex; align-items:center; gap:10px}
[data-an-theme="light"] .an-dual .k{font-size:11px; color:var(--an-soft); width:74px; flex:none}
[data-an-theme="light"] .an-dual .bar{flex:1; height:9px; border-radius:99px; background:var(--an-track); overflow:hidden}
[data-an-theme="light"] .an-dual .bar i{display:block; height:100%; border-radius:99px}
[data-an-theme="light"] .an-dual .bar i.c4{background:linear-gradient(90deg,#3fc9bd,#0e8a80)}
[data-an-theme="light"] .an-dual .bar i.c6{background:linear-gradient(90deg,#7fb0f5,#2563eb)}
[data-an-theme="light"] .an-dual .row:hover .n{color:var(--an-cyan-soft)}
[data-an-theme="light"] .an-dual .n{font-family:var(--an-num); font-weight:700; font-size:15px; color:var(--an-ink); width:44px; text-align:right; flex:none; transition:color .2s}
[data-an-theme="light"] .an-dual .n small{font-size:10px; color:var(--an-mute); font-weight:500; margin-left:2px}
@keyframes an-grow{from{transform:scaleX(0)} to{transform:scaleX(1)}}
[data-an-theme="light"] .an-bar-grow{transform-origin:left center; animation:an-grow .75s cubic-bezier(.16,1,.3,1) both}
[data-an-theme="light"] .an-minis{display:grid; grid-template-columns:repeat(4,1fr); gap:6px}
[data-an-theme="light"] .an-mini{display:flex; flex-direction:column; align-items:center; padding:8px 2px; border-radius:8px; transition:background .22s}
[data-an-theme="light"] .an-mini:hover{background:rgba(14,138,128,.06)}
[data-an-theme="light"] .an-mini-ring{position:relative; width:74px; height:74px}
[data-an-theme="light"] .an-mini svg{width:74px; height:74px; display:block}
[data-an-theme="light"] .an-mini-ic{position:absolute; left:50%; top:50%; display:inline-flex; align-items:center; justify-content:center; transform:translate(-50%,-50%); opacity:.9}
[data-an-theme="light"] .an-mini:hover .an-mini-ic{opacity:1}
[data-an-theme="light"] .an-mini .n{font-family:var(--an-num); font-weight:700; font-size:19px; color:var(--an-ink); margin-top:4px; line-height:1}
[data-an-theme="light"] .an-mini .t{font-size:10.5px; color:var(--an-soft); margin-top:3px}
[data-an-theme="light"] .an-mini .per{font-size:9.5px; color:var(--an-mute); margin-top:2px}
[data-an-theme="light"] .an-tlist{display:flex; flex-direction:column; gap:7px}
[data-an-theme="light"] .an-trow{display:flex; align-items:center; gap:8px; font-size:11.5px; padding:2px 4px; margin:0 -4px; border-radius:6px; transition:background .18s}
[data-an-theme="light"] .an-trow:hover{background:rgba(14,138,128,.06)}
[data-an-theme="light"] .an-trow .t{width:82px; flex:none; color:var(--an-soft); transition:color .18s}
[data-an-theme="light"] .an-trow:hover .t{color:var(--an-ink)}
[data-an-theme="light"] .an-trow .bar{flex:1; height:7px; border-radius:99px; background:var(--an-track); overflow:hidden}
[data-an-theme="light"] .an-trow:hover .n{color:var(--an-cyan-soft)}
[data-an-theme="light"] .an-trow .bar i{display:block; height:100%; border-radius:99px; background:linear-gradient(90deg,var(--an-blue),var(--an-cyan))}
[data-an-theme="light"] .an-trow .n{font-family:var(--an-num); font-weight:600; font-size:12px; color:var(--an-ink); width:42px; text-align:right}
[data-an-theme="light"] .an-trow .p{font-family:var(--an-num); font-size:11px; color:var(--an-mute); width:38px; text-align:right}
[data-an-theme="light"] .an-empty{padding:14px 10px; text-align:center; color:var(--an-mute); font-size:11.5px; line-height:1.8}
[data-an-theme="light"] .an-empty b{display:block; font-size:13px; color:var(--an-soft); margin-bottom:4px}
[data-an-theme="light"] .an-insights{display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:10px; padding:12px 14px}
[data-an-theme="light"] .an-insight{display:flex; gap:9px; align-items:flex-start; font-size:11.5px; line-height:1.65; color:var(--an-soft)}
[data-an-theme="light"] .an-insight .tag{flex:none; margin-top:2px; height:18px; padding:0 7px; border-radius:4px; display:inline-flex; align-items:center; gap:4px;
  font-size:10px; font-family:var(--an-num); font-weight:700; letter-spacing:.04em;}
[data-an-theme="light"] .an-insight .tag svg{flex:none}
[data-an-theme="light"] .an-insight .tag.ok{background:rgba(15,143,99,.12); color:var(--an-green); border:1px solid rgba(15,143,99,.28)}
[data-an-theme="light"] .an-insight .tag.warn{background:rgba(184,106,11,.10); color:var(--an-amber); border:1px solid rgba(184,106,11,.30)}
[data-an-theme="light"] .an-insight .tag.info{background:rgba(37,99,235,.08); color:var(--an-blue); border:1px solid rgba(37,99,235,.25)}
[data-an-theme="light"] .an-insight b{color:var(--an-ink); font-family:var(--an-num); font-weight:700}
[data-an-theme="light"] .an-ai-head{display:flex; align-items:center; gap:12px; flex-wrap:wrap; margin-bottom:12px}
[data-an-theme="light"] .an-ai-head h3{font-size:16px; font-weight:600; color:var(--an-ink)}
[data-an-theme="light"] .an-ai-title{display:inline-flex; align-items:center; gap:0}
[data-an-theme="light"] .an-ai-head .an-ai-title .an-hic{color:var(--an-cyan); margin-right:7px}
[data-an-theme="light"] .an-badge{display:inline-flex; align-items:center; gap:6px; height:24px; padding:0 10px; border-radius:999px;
  font-size:11px; font-family:var(--an-num); font-weight:700; letter-spacing:.05em;}
[data-an-theme="light"] .an-badge.agent{background:rgba(15,143,99,.10); color:var(--an-green); border:1px solid rgba(15,143,99,.30)}
[data-an-theme="light"] .an-badge.local{background:rgba(23,24,26,.05); color:var(--an-soft); border:1px solid rgba(23,24,26,.14)}
[data-an-theme="light"] .an-badge .pulse{width:6px; height:6px; border-radius:50%; background:currentColor; animation:an-pulse 1.8s ease-in-out infinite}
@keyframes an-pulse{0%,100%{opacity:1; transform:scale(1)} 50%{opacity:.45; transform:scale(.72)}}
[data-an-theme="light"] .an-ai-meta{display:inline-flex; align-items:center; gap:5px; font-size:11px; color:var(--an-mute); font-family:var(--an-num); letter-spacing:.04em}
[data-an-theme="light"] .an-ai-meta b{color:var(--an-cyan-soft); font-weight:600}
[data-an-theme="light"] .an-ai-banner{display:flex; align-items:flex-start; gap:12px; padding:14px 16px; border-radius:10px;
  border:1px solid rgba(14,138,128,.25); background:linear-gradient(120deg, rgba(14,138,128,.08), rgba(37,99,235,.05));}
[data-an-theme="light"] .an-ai-banner .k{display:inline-flex; align-items:center; gap:5px; white-space:nowrap; font-family:var(--an-num); font-size:10px; font-weight:700; letter-spacing:.2em; color:var(--an-cyan); text-transform:uppercase; flex:none; padding-top:2px}
[data-an-theme="light"] .an-ai-banner .h{font-size:17px; font-weight:700; line-height:1.5; color:var(--an-ink)}
[data-an-theme="light"] .an-ai-banner .h em{font-style:normal; color:var(--an-cyan)}
[data-an-theme="light"] .an-ai-banner .s{font-size:12.5px; color:var(--an-soft); line-height:1.8; margin-top:4px; white-space:pre-line}
[data-an-theme="light"] .an-ai-grid{display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1.15fr); gap:12px; margin-top:12px}
[data-an-theme="light"] .an-decision{display:flex; gap:10px; padding:11px 12px; border-radius:0 8px 8px 0; border-left:2px solid var(--an-cyan); background:rgba(14,138,128,.05); margin-bottom:8px; transition:background .2s, transform .2s, box-shadow .2s}
[data-an-theme="light"] .an-decision:hover{background:rgba(14,138,128,.09); transform:translateX(2px); box-shadow:0 0 0 1px rgba(14,138,128,.14)}
[data-an-theme="light"] .an-decision:last-child{margin-bottom:0}
[data-an-theme="light"] .an-decision .idx{font-family:var(--an-num); font-weight:700; font-size:22px; color:var(--an-cyan); line-height:1; flex:none; width:22px}
[data-an-theme="light"] .an-decision .body{min-width:0}
[data-an-theme="light"] .an-decision .t{font-size:13px; font-weight:600; color:var(--an-ink); display:flex; align-items:center; gap:8px; flex-wrap:wrap}
[data-an-theme="light"] .an-decision .type{font-size:9.5px; font-family:var(--an-num); font-weight:700; letter-spacing:.08em; color:var(--an-cyan-soft); border:1px solid rgba(14,138,128,.32); border-radius:4px; padding:1px 5px}
[data-an-theme="light"] .an-decision .r{font-size:11.5px; color:var(--an-soft); line-height:1.7; margin-top:3px}
[data-an-theme="light"] .an-decision .i{font-size:11px; color:var(--an-green); margin-top:5px; line-height:1.6}
[data-an-theme="light"] .an-decision .i::before{content:"▸ 预期 "; color:var(--an-mute); font-family:var(--an-num); font-size:10px}
[data-an-theme="light"] .an-act{width:100%; border-collapse:collapse; font-size:11.5px}
[data-an-theme="light"] .an-act th{text-align:left; font-weight:600; color:var(--an-mute); font-size:10.5px; letter-spacing:.06em; padding:0 8px 7px 0; white-space:nowrap}
[data-an-theme="light"] .an-act td{padding:8px 8px 8px 0; border-top:1px solid rgba(23,24,26,.08); vertical-align:top; line-height:1.6; color:var(--an-soft); transition:background .18s}
[data-an-theme="light"] .an-act tbody tr:hover td{background:rgba(14,138,128,.05)}
[data-an-theme="light"] .an-act td.t{color:var(--an-ink); font-weight:600; min-width:96px}
[data-an-theme="light"] .an-act .own{font-size:10px; color:var(--an-soft); background:rgba(23,24,26,.05); border:1px solid rgba(23,24,26,.12); border-radius:4px; padding:1px 6px; white-space:nowrap}
[data-an-theme="light"] .an-act .pri{font-family:var(--an-num); font-weight:700; font-size:10px; letter-spacing:.06em}
[data-an-theme="light"] .an-act .pri.high{color:var(--an-amber)}
[data-an-theme="light"] .an-act .pri.norm{color:var(--an-mute)}
[data-an-theme="light"] .an-act td.m{color:var(--an-cyan-soft); font-size:10.5px; line-height:1.6}
[data-an-theme="light"] .an-follow{margin-top:10px; padding:10px 12px; border-radius:8px; border:1px dashed rgba(37,99,235,.30); background:rgba(37,99,235,.05); font-size:11.5px; color:#35548f; line-height:1.7}
[data-an-theme="light"] .an-follow b{display:inline-flex; align-items:center; gap:4px; color:var(--an-blue); font-family:var(--an-num); font-size:10px; letter-spacing:.14em; margin-right:6px}
[data-an-theme="light"] .an-follow b svg{flex:none}
[data-an-theme="light"] .an-trace{display:flex; flex-direction:column; gap:0; margin-top:4px}
[data-an-theme="light"] .an-step{display:flex; gap:10px; align-items:flex-start; padding:7px 0; position:relative}
[data-an-theme="light"] .an-step:not(:last-child)::before{content:""; position:absolute; left:9px; top:22px; bottom:-2px; width:1px; background:rgba(23,24,26,.12)}
[data-an-theme="light"] .an-step .dot{width:19px; height:19px; flex:none; border-radius:50%; display:flex; align-items:center; justify-content:center; font-family:var(--an-num); font-size:9px; font-weight:700; z-index:1}
[data-an-theme="light"] .an-step .dot.done{background:rgba(15,143,99,.12); color:var(--an-green); border:1px solid rgba(15,143,99,.45)}
[data-an-theme="light"] .an-step .dot.fallback{background:rgba(184,106,11,.10); color:var(--an-amber); border:1px solid rgba(184,106,11,.45)}
[data-an-theme="light"] .an-step .dot.warn{background:rgba(37,99,235,.08); color:var(--an-blue); border:1px solid rgba(37,99,235,.40)}
[data-an-theme="light"] .an-step .dot.idle{background:rgba(23,24,26,.04); color:var(--an-dim); border:1px solid rgba(23,24,26,.12)}
[data-an-theme="light"] .an-step .dot.run{background:rgba(14,138,128,.10); color:var(--an-cyan); border:1px solid rgba(14,138,128,.50); animation:an-pulse 1.4s ease-in-out infinite}
[data-an-theme="light"] .an-step.is-active .t{color:var(--an-cyan)}
[data-an-theme="light"] .an-step.is-done .dot{animation:an-pop .32s cubic-bezier(.16,1,.3,1) both}
@keyframes an-pop{from{transform:scale(.6); opacity:.4} to{transform:scale(1); opacity:1}}
[data-an-theme="light"] .an-step .body{min-width:0; flex:1}
[data-an-theme="light"] .an-trace-live .an-step{animation:an-in .35s cubic-bezier(.16,1,.3,1) both}
[data-an-theme="light"] .an-trace-head{flex-wrap:wrap; row-gap:4px}
[data-an-theme="light"] .an-trace-sub{display:inline-flex; align-items:center; gap:4px; color:var(--an-green)}
[data-an-theme="light"] .an-fold{margin-left:auto; display:inline-flex; align-items:center; gap:3px; height:24px; padding:0 9px; cursor:pointer;
  border:1px solid var(--an-line); border-radius:999px; background:rgba(255,255,255,.65); color:var(--an-soft);
  font-family:var(--an-zh); font-size:11px; transition:border-color .18s, color .18s, background .18s;}
[data-an-theme="light"] .an-fold:hover{border-color:var(--an-line2); color:var(--an-ink); background:#fff}
[data-an-theme="light"] .an-fold svg{transition:transform .22s}
[data-an-theme="light"] .an-fold svg.rot{transform:rotate(180deg)}
[data-an-theme="light"] .an-step .t .st{display:inline-flex; align-items:center; gap:3px; font-family:var(--an-num); font-size:9.5px; letter-spacing:.06em}
[data-an-theme="light"] .an-step .t .st.done{color:var(--an-green)}
[data-an-theme="light"] .an-step .t .st.fallback{color:var(--an-amber)}
[data-an-theme="light"] .an-step .t .st.warn{color:var(--an-blue)}
[data-an-theme="light"] .an-step .t .st svg{flex:none}
[data-an-theme="light"] .an-prog{height:3px; border-radius:99px; background:var(--an-track); overflow:hidden; margin:2px 0 10px}
[data-an-theme="light"] .an-prog i{display:block; height:100%; border-radius:99px; background:linear-gradient(90deg,var(--an-blue),var(--an-cyan)); transition:width .45s cubic-bezier(.16,1,.3,1)}
[data-an-theme="light"] .an-live-ms{color:var(--an-cyan) !important}
[data-an-theme="light"] .an-spin-ic{animation:an-spin .85s linear infinite}
[data-an-theme="light"] .an-step .t{font-size:12px; color:var(--an-ink); font-weight:600; display:flex; align-items:baseline; gap:8px; flex-wrap:wrap}
[data-an-theme="light"] .an-step .t .ms{font-family:var(--an-num); font-weight:500; font-size:10px; color:var(--an-mute)}
[data-an-theme="light"] .an-step .t .tool{font-family:var(--an-num); font-size:9.5px; letter-spacing:.06em; color:var(--an-mute)}
[data-an-theme="light"] .an-step .s{font-size:11px; color:var(--an-soft); line-height:1.6; margin-top:2px}
[data-an-theme="light"] .an-run{display:inline-flex; align-items:center; gap:8px; height:36px; padding:0 18px; cursor:pointer;
  border-radius:999px; border:1px solid rgba(14,138,128,.45); background:rgba(14,138,128,.08);
  color:var(--an-cyan-soft); font-family:var(--an-zh); font-size:12.5px; font-weight:600;
  transition:background .18s, box-shadow .18s, color .18s, transform .12s;}
[data-an-theme="light"] .an-run:hover{background:rgba(14,138,128,.15); box-shadow:0 8px 20px -12px rgba(14,138,128,.55); transform:translateY(-1px)}
[data-an-theme="light"] .an-run:active{transform:translateY(0)}
[data-an-theme="light"] .an-run svg{flex:none}
[data-an-theme="light"] .an-run:disabled{opacity:.55; cursor:default; box-shadow:none; transform:none}
@keyframes an-spin{to{transform:rotate(360deg)}}
[data-an-theme="light"] .an-msg{display:flex; align-items:flex-start; gap:7px; font-size:11.5px; line-height:1.7; margin-top:8px}
[data-an-theme="light"] .an-msg svg{flex:none; margin-top:2px}
[data-an-theme="light"] .an-msg.err{color:var(--an-red)}
[data-an-theme="light"] .an-msg.ok{color:var(--an-green)}
[data-an-theme="light"] .an-msg .an-retry{display:inline-flex; align-items:center; gap:4px; height:22px; padding:0 8px; margin-left:4px; cursor:pointer;
  border:1px solid rgba(194,64,47,.40); border-radius:999px; background:rgba(194,64,47,.07); color:var(--an-red);
  font-family:var(--an-zh); font-size:10.5px; transition:background .18s, border-color .18s;}
[data-an-theme="light"] .an-msg .an-retry:hover{background:rgba(194,64,47,.13); border-color:var(--an-red)}
@keyframes an-in{from{opacity:0; transform:translateY(6px)} to{opacity:1; transform:translateY(0)}}
[data-an-theme="light"] .an-in{animation:an-in .5s cubic-bezier(.16,1,.3,1) both}
[data-an-theme="light"] .an-panel{animation:an-in .45s cubic-bezier(.16,1,.3,1) both}
@keyframes an-fade{from{opacity:0} to{opacity:1}}
[data-an-theme="light"] .an-kpi-card{animation:an-fade .45s cubic-bezier(.16,1,.3,1) both}
[data-an-theme="light"] .an-row1 .an-panel:nth-child(2){animation-delay:.06s}
[data-an-theme="light"] .an-row1 .an-panel:nth-child(3){animation-delay:.12s}
[data-an-theme="light"] .an-row2 .an-panel:nth-child(2){animation-delay:.08s}
[data-an-theme="light"] .an-row3 .an-panel:nth-child(2){animation-delay:.06s}
[data-an-theme="light"] .an-row3 .an-panel:nth-child(3){animation-delay:.12s}
@keyframes an-dash{from{stroke-dashoffset:var(--an-c,490)} to{stroke-dashoffset:var(--an-o,490)}}
[data-an-theme="light"] .an-ring-anim{animation:an-dash 900ms cubic-bezier(.16,1,.3,1) both}
[data-an-theme="light"] .an-ring-tip{animation:an-tip 2.6s ease-in-out infinite}
@keyframes an-tip{0%,100%{opacity:.95} 50%{opacity:.45}}
[data-an-theme="light"] .an-ring-glow{animation:an-dash 900ms cubic-bezier(.16,1,.3,1) both, an-breathe 4.5s ease-in-out 1s infinite}
@keyframes an-breathe{0%,100%{opacity:1} 50%{opacity:.86}}
[data-an-theme="light"] .an-foot{margin-top:14px; padding:12px 2px 0; border-top:1px solid rgba(23,24,26,.08); font-size:10.5px; color:var(--an-mute); line-height:1.9}
[data-an-theme="light"] .an-foot b{color:var(--an-soft); font-weight:600}
@keyframes an-tv-bar{from{transform:scaleY(0); opacity:.2} to{transform:scaleY(1); opacity:1}}
@keyframes an-tv-act{from{opacity:0} to{opacity:1}}
[data-an-theme="light"] .an-tv-bar{transform-origin:center bottom; transform-box:fill-box; animation:an-tv-bar .6s cubic-bezier(.16,1,.3,1) both}
[data-an-theme="light"] .an-tv-act{animation:an-tv-act .5s ease both}
[data-an-theme="light"] .an-tv-halo{animation:an-tv-halo 2.8s ease-in-out infinite}
@keyframes an-tv-halo{0%,100%{opacity:.9} 50%{opacity:.25}}
@media (max-width:1100px){
[data-an-theme="light"] .an-row0{grid-template-columns:repeat(3,minmax(0,1fr))}
[data-an-theme="light"] .an-row1, [data-an-theme="light"] .an-row2, [data-an-theme="light"] .an-row3, [data-an-theme="light"] .an-ai-grid, [data-an-theme="light"] .an-core-row{grid-template-columns:1fr}
[data-an-theme="light"] .an-insights{grid-template-columns:1fr}
[data-an-theme="light"] .an-shell{padding:0 16px 40px}
}
@media (max-width:820px){
[data-an-theme="light"] .an-top{gap:8px; row-gap:10px}
[data-an-theme="light"] .an-brand i{display:none}
[data-an-theme="light"] .an-sp{display:none}
[data-an-theme="light"] .an-head h1{font-size:26px}
}
[data-an-theme="light"] .an-row5{grid-template-columns:repeat(5,minmax(0,1fr))}
@media (max-width:1100px){
[data-an-theme="light"] .an-row5{grid-template-columns:repeat(3,minmax(0,1fr))}
}
@media (max-width:820px){
[data-an-theme="light"] .an-row5{grid-template-columns:repeat(2,minmax(0,1fr))}
}
[data-an-theme="light"] .an-row4c{grid-template-columns:repeat(4,minmax(0,1fr))}
@media (max-width:1100px){
[data-an-theme="light"] .an-row4c{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@media (max-width:560px){
[data-an-theme="light"] .an-row4c{grid-template-columns:1fr}
}
@media (prefers-reduced-motion:reduce){
[data-an-theme="light"] .an-in, [data-an-theme="light"] .an-panel, [data-an-theme="light"] .an-kpi-card, [data-an-theme="light"] .an-ring-anim, [data-an-theme="light"] .an-ring-glow, [data-an-theme="light"] .an-ring-tip, [data-an-theme="light"] .an-bar-grow, [data-an-theme="light"] .an-tv, [data-an-theme="light"] .an-tv-bar, [data-an-theme="light"] .an-tv-act, [data-an-theme="light"] .an-tv-halo, [data-an-theme="light"] .an-badge .pulse, [data-an-theme="light"] .an-step .dot.run, [data-an-theme="light"] .an-step.is-done .dot, [data-an-theme="light"] .an-trace-live .an-step, [data-an-theme="light"] .an-chip, [data-an-theme="light"] .an-panel, [data-an-theme="light"] .an-kpi-card, [data-an-theme="light"] .an-decision, [data-an-theme="light"] .an-mini, [data-an-theme="light"] .an-trow, [data-an-theme="light"] .an-dual .n, [data-an-theme="light"] .an-run, [data-an-theme="light"] .an-fold, [data-an-theme="light"] .an-spin-ic{animation:none !important; transition:none !important;}
[data-an-theme="light"] .an-run .spin{animation:none !important}
[data-an-theme="light"] .hud-root .signin-chip.is-remind .signin-dot{animation:none !important}
[data-an-theme="light"] .an-kpi-card:hover{transform:none}
}
/* 暗色专属的 .bg-ink/.text-paper 等改写，在浅色下回到 Tailwind 原义 */
[data-an-theme="light"] .hud-root .bg-ink{background:var(--color-ink); color:inherit}
[data-an-theme="light"] .hud-root .border-ink{border-color:var(--color-ink)}
[data-an-theme="light"] .hud-root .bg-accent{background:var(--color-accent); color:inherit}
[data-an-theme="light"] .hud-root .bg-wrong{background:var(--color-wrong); color:inherit}
[data-an-theme="light"] .hud-root .text-paper{color:var(--color-paper)}`;

export const ANALYTICS_CSS = ANALYTICS_CSS_DARK + "\n" + ANALYTICS_CSS_LIGHT;

/** 主题层：启动脚本 + 双主题样式。放在页面根节点内首位即可。 */
export function AnalyticsThemeLayer() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      <style dangerouslySetInnerHTML={{ __html: ANALYTICS_FONTS + ANALYTICS_CSS }} />
    </>
  );
}
