/**
 * 首页 Hero 的自绘图示：双栏对照（阅栈 AI 的核心交互形态）。
 *
 * 为什么手绘 SVG 而不是图片：
 *   - 零请求、零字节解码，首屏不多等一次网络（本项目的加载时间敏感，见 server.cjs）；
 *   - 颜色全部走 currentColor 与 CSS 变量，深浅底都能自适应，不用备两套图；
 *   - 不存在任何生成式素材的署名/水印问题。
 *
 * 画的是产品本身的结构：左边一段原文、其中一个词被朱砂标出；
 * 右边四个选项、第一个已选。不做抽象装饰，避免"放一张好看的图"这种空话。
 *
 * 老内核兼容：只用 path/rect/circle/line 与 stroke-*，无 mask、无 CSS 变量，
 * Chrome 60 起即可正确渲染。
 */
export function HeroArt({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 260 150"
      className={className}
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="heroArtFade" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.9" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0.45" />
        </linearGradient>
      </defs>

      {/* 外框：一张摊开的卷面 */}
      <rect
        x="6"
        y="10"
        width="248"
        height="130"
        rx="10"
        stroke="url(#heroArtFade)"
        strokeWidth="1.1"
      />
      {/* 中缝：左文 / 右题 的分界 */}
      <path d="M148 18v114" stroke="currentColor" strokeOpacity="0.28" strokeWidth="1" strokeDasharray="2 4" />

      {/* 左：原文。六行，长度递变，像真的段落 */}
      <g stroke="currentColor" strokeOpacity="0.42" strokeWidth="1.6" strokeLinecap="round">
        <path d="M20 30h96" />
        <path d="M20 42h112" />
        <path d="M20 54h74" />
        <path d="M20 66h104" />
        <path d="M20 78h58" />
        <path d="M20 90h96" />
      </g>
      {/* 被点中的词：朱砂底 + 更实的一道 */}
      <rect x="86" y="49" width="34" height="10" rx="3" fill="#a6392b" fillOpacity="0.14" />
      <path
        d="M90 54h26"
        stroke="#a6392b"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeOpacity="0.85"
      />
      {/* 左侧段末的小句点，收住节奏 */}
      <circle cx="20" cy="102" r="1.6" fill="currentColor" fillOpacity="0.3" />

      {/* 右：四道选项。第一项已选（实心朱砂 + 勾），其余三项目前空心 */}
      <g>
        <circle cx="166" cy="34" r="6" fill="#a6392b" fillOpacity="0.9" />
        <path
          d="m163.4 34.2 1.9 1.9 3.4-3.6"
          stroke="#faf8f3"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M180 34h48" stroke="currentColor" strokeOpacity="0.4" strokeWidth="1.6" strokeLinecap="round" />
      </g>
      <g stroke="currentColor" strokeOpacity="0.4" strokeWidth="1.6" strokeLinecap="round">
        <circle cx="166" cy="58" r="6" strokeOpacity="0.3" />
        <path d="M180 58h38" />
        <circle cx="166" cy="82" r="6" strokeOpacity="0.3" />
        <path d="M180 82h52" />
        <circle cx="166" cy="106" r="6" strokeOpacity="0.3" />
        <path d="M180 106h30" />
      </g>

      {/* 右下的进度刻线：三道，第三道灌到一半，示意"正在做" */}
      <g strokeLinecap="round" strokeWidth="2.4">
        <path d="M166 124h56" stroke="currentColor" strokeOpacity="0.14" />
        <path d="M166 124h34" stroke="#a6392b" strokeOpacity="0.55" />
      </g>
    </svg>
  );
}