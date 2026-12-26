/**
 * 登录页左侧插画：把「阅栈 AI」的双栏对照交互直接画出来。
 *
 * 为什么值得单独画一张：
 *   这个站的核心交互就是「左边文章、右边题目，各滚各的」。
 *   原来那半屏是一段说明文字加四个标签，读者得先读完才能想象出它长什么样；
 *   而这张图不用一个字，一眼就是那个画面 —— 左边一段英文被划线解析，
 *   右边四道选择题，其中一道被选中。
 *
 * 视觉沿用站点既有的纸感语汇：米黄纸底、朱砂笔迹、墨绿批注。
 * 不引入任何新色相，避免登录页看起来像另一个产品。
 *
 * 三条硬约束：
 *   1. 纯内联 SVG，无位图、无外部字体，断网也出得来；
 *   2. 所有动画各自独立、可整体关闭（prefers-reduced-motion），
 *      且都是装饰 —— 停下动画不丢任何信息；
 *   3. 文字用 <text> 而非常规排版元素：这张图缩放时不重排，
 *      不会出现「字被挤到下一行」的版式问题。
 */

/** 右侧题目里被选中的那一项（0 基） */
const PICK = 1;

const OPTIONS = [
  { key: "A", w: 132 },
  { key: "B", w: 148 },
  { key: "C", w: 121 },
  { key: "D", w: 139 },
];

/** 左栏文章的「行」，宽度参差才像真实文本 */
const ARTICLE_LINES = [
  { y: 96, w: 186, hit: false },
  { y: 116, w: 202, hit: false },
  { y: 136, w: 168, hit: false },
  // 这两行是「被查的那句」，画朱砂下划线
  { y: 156, w: 196, hit: true },
  { y: 176, w: 142, hit: true },
  { y: 196, w: 190, hit: false },
  { y: 216, w: 116, hit: false },
];

export function LoginArt({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 420 300"
      className={className}
      role="img"
      aria-label="左栏英文文章、右栏选择题，两栏各自滚动"
    >
      <defs>
        {/* 纸面微光：左上偏亮，模拟台灯照下来 */}
        <radialGradient id="login-art-paper" cx="26%" cy="14%" r="88%">
          <stop offset="0%" stopColor="#fffdf6" />
          <stop offset="62%" stopColor="#fbf6ea" />
          <stop offset="100%" stopColor="#f4edde" />
        </radialGradient>
        {/* 选中项的高亮底 */}
        <linearGradient id="login-art-pick" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#f6e7e3" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#f9eeea" stopOpacity="0.7" />
        </linearGradient>
      </defs>

      {/* 底板：两张错开的纸，暗示「两栏」而不是一张纸 */}
      <g className="login-art__plate">
        <rect x="18" y="20" width="384" height="262" rx="10" fill="#efe7d5" opacity="0.5" />
        <rect
          x="10"
          y="12"
          width="392"
          height="268"
          rx="10"
          fill="url(#login-art-paper)"
          stroke="#e3ddd0"
          strokeWidth="1"
        />
      </g>

      {/* 中缝：两栏的分界，也是「各滚各的」那条缝 */}
      <line
        x1="212"
        y1="34"
        x2="212"
        y2="262"
        stroke="#e3ddd0"
        strokeWidth="1"
        strokeDasharray="3 4"
      />

      {/* ---------------- 左栏：文章 ---------------- */}
      <g className="login-art__col">
        <text x="34" y="44" fontSize="9" letterSpacing="2.4" fill="#a6392b">
          PASSAGE
        </text>
        <text x="34" y="66" fontSize="11" fill="#43454a" letterSpacing="0.4">
          The quiet power of reading
        </text>

        {ARTICLE_LINES.map((line) => (
          <rect
            key={line.y}
            x="34"
            y={line.y}
            width={line.w}
            height="5"
            rx="2.5"
            fill={line.hit ? "#c9bda6" : "#ddd5c4"}
          />
        ))}

        {/* 朱砂下划线：标出正在被查的那一句 */}
        <path
          className="login-art__mark"
          d="M34 172 q 98 7 196 0"
          fill="none"
          stroke="#a6392b"
          strokeWidth="1.6"
          strokeLinecap="round"
          opacity="0.72"
        />

        {/* 查词气泡：从被划的句子引出来，接住「点词即查」 */}
        <g className="login-art__bubble">
          <path
            d="M150 176 q 6 10 0 16 l -10 0 q 6 -8 0 -16 z"
            fill="#ffffff"
            stroke="#e3ddd0"
            strokeWidth="1"
          />
          <rect
            x="96"
            y="192"
            width="126"
            height="40"
            rx="7"
            fill="#ffffff"
            stroke="#e3ddd0"
            strokeWidth="1"
          />
          <text x="108" y="208" fontSize="10" fill="#17181a" letterSpacing="0.2">
            deliberate
          </text>
          <text x="108" y="222" fontSize="7.5" fill="#6a6c71">
            深思熟虑的；故意的
          </text>
          <circle cx="212" cy="203" r="4" fill="#2f6b51" opacity="0.16" />
          <path
            d="M210 203 l1.6 1.6 l3 -3.2"
            fill="none"
            stroke="#2f6b51"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        </g>
      </g>

      {/* ---------------- 右栏：题目 ---------------- */}
      <g className="login-art__col">
        <text x="228" y="44" fontSize="9" letterSpacing="2.4" fill="#a6392b">
          QUESTIONS
        </text>

        {/* 题号 + 题干 */}
        <text x="228" y="66" fontSize="9" fill="#6a6c71">
          1 / 5
        </text>
        <rect x="228" y="74" width="158" height="4.5" rx="2.2" fill="#cfc6b3" />
        <rect x="228" y="84" width="104" height="4.5" rx="2.2" fill="#ddd5c4" />

        {/* 四个选项，B 被选中 */}
        {OPTIONS.map((opt, i) => {
          const y = 100 + i * 30;
          const on = i === PICK;
          return (
            <g key={opt.key} className={on ? "login-art__option" : undefined}>
              {on && (
                <rect
                  x="224"
                  y={y - 11}
                  width="176"
                  height="26"
                  rx="6"
                  fill="url(#login-art-pick)"
                  stroke="#a6392b"
                  strokeOpacity="0.3"
                  strokeWidth="1"
                />
              )}
              {/* 选项圆点：选中的那颗填朱砂并画勾 */}
              <circle
                cx="236"
                cy={y + 2}
                r="5.4"
                fill={on ? "#a6392b" : "none"}
                stroke={on ? "#a6392b" : "#c9bda6"}
                strokeWidth="1.2"
              />
              {on && (
                <path
                  d="M233.4 2 l1.8 1.9 l3.2 -3.4"
                  transform={`translate(0 ${y})`}
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="1.3"
                  strokeLinecap="round"
                />
              )}
              <text x="248" y={y + 5} fontSize="8.5" fill={on ? "#a6392b" : "#6a6c71"}>
                {opt.key}
              </text>
              <rect
                x="260"
                y={y - 1}
                width={opt.w - 40}
                height="4.5"
                rx="2.2"
                fill={on ? "#c3a49c" : "#ddd5c4"}
              />
            </g>
          );
        })}

        {/* 进度点：读到第几题 */}
        <g className="login-art__dots">
          {[0, 1, 2, 3, 4].map((i) => (
            <circle
              key={i}
              cx={232 + i * 12}
              cy="240"
              r={i === 1 ? 3 : 2}
              fill={i <= 1 ? "#a6392b" : "#d8cfbc"}
              opacity={i === 1 ? 0.9 : i === 0 ? 0.55 : 1}
            />
          ))}
        </g>
      </g>

      {/* 两栏各自的滚动条：这是「各滚各的」最直白的一笔 */}
      <g className="login-art__bars">
        <rect x="200" y="34" width="3" height="228" rx="1.5" fill="#eee7d7" />
        <rect className="login-art__thumb-l" x="200" y="70" width="3" height="72" rx="1.5" fill="#c9bda6" />
        <rect x="398" y="34" width="3" height="228" rx="1.5" fill="#eee7d7" />
        <rect className="login-art__thumb-r" x="398" y="150" width="3" height="48" rx="1.5" fill="#c9bda6" />
      </g>
    </svg>
  );
}