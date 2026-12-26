/**
 * 像素夜读书桌场景（内联 SVG）。
 *
 * BootSplash（进场动画）、WakeCover（冷启动唤醒遮罩）与 server.cjs 的引导页
 * 共用同一幕画面。SVG 里几十处配色字面量只在这里保留一份 —— 不重复抄会导致
 * 前端守护的十六进制字面量预算（<=1000）被两份副本撑爆。
 *
 * 动效类名由调用方的 CSS Module 传入（两边各有 .steam/.star/.tail/.pencil/.glow
 * 关键帧，动画时长一致），外层尺寸由 svgClassName 控制。
 */
/** CSS Module 的类名表（Next 注入为 readonly 索引签名）；用到的键见下方 cls.* */
export type PixelDeskClasses = Readonly<Record<string, string>>;

export function PixelDesk({
  cls,
  svgClassName,
}: {
  cls: PixelDeskClasses;
  svgClassName?: string;
}) {
  return (
    <svg
      viewBox="0 0 640 260"
      shapeRendering="crispEdges"
      preserveAspectRatio="xMidYMid slice"
      className={svgClassName}
      role="presentation"
      aria-hidden="true"
    >
        {/* 墙面 */}
        <rect width="640" height="260" fill="#f4eee1" />
        <rect width="640" height="160" fill="#f7f2e7" />

        {/* 背景书架：低饱和，退到后面去 */}
        <rect x="0" y="32" width="640" height="6" fill="#ddcfb6" />
        <rect x="0" y="88" width="640" height="6" fill="#ddcfb6" />
        <rect x="0" y="154" width="640" height="6" fill="#d3c4a9" />
        <rect x="20" y="44" width="12" height="44" fill="#d8b9a8" />
        <rect x="36" y="52" width="10" height="36" fill="#bcc9d4" />
        <rect x="50" y="44" width="12" height="44" fill="#c4cdb8" />
        <rect x="66" y="56" width="10" height="32" fill="#d8c39a" />
        <rect x="330" y="48" width="12" height="40" fill="#c7b8cd" />
        <rect x="346" y="44" width="10" height="44" fill="#d8b9a8" />
        <rect x="360" y="56" width="12" height="32" fill="#bcc9d4" />
        <rect x="20" y="100" width="12" height="54" fill="#bcc9d4" />
        <rect x="36" y="108" width="10" height="46" fill="#c4cdb8" />
        <rect x="50" y="100" width="12" height="54" fill="#d8b9a8" />
        <rect x="330" y="104" width="12" height="50" fill="#c4cdb8" />
        <rect x="346" y="112" width="10" height="42" fill="#d8c39a" />
        <rect x="600" y="100" width="12" height="54" fill="#d8b9a8" />
        <rect x="616" y="108" width="10" height="46" fill="#bcc9d4" />

        {/* 窗：夜与月，几点星在闪 */}
        <rect x="516" y="24" width="104" height="120" fill="#2b3a55" />
        <rect x="540" y="40" width="16" height="16" fill="#f2e6b8" />
        <rect x="548" y="36" width="8" height="8" fill="#f2e6b8" />
        <rect className={cls.star} x="568" y="56" width="6" height="6" fill="#f2e6b8" />
        <rect
          className={`${cls.star} ${cls.t2}`}
          x="592"
          y="40"
          width="6"
          height="6"
          fill="#f2e6b8"
        />
        <rect
          className={`${cls.star} ${cls.t3}`}
          x="524"
          y="104"
          width="6"
          height="6"
          fill="#f2e6b8"
        />
        <rect
          className={`${cls.star} ${cls.t2}`}
          x="584"
          y="96"
          width="6"
          height="6"
          fill="#f2e6b8"
        />
        <rect x="516" y="24" width="104" height="6" fill="#c9b48f" />
        <rect x="516" y="138" width="104" height="6" fill="#c9b48f" />
        <rect x="516" y="24" width="6" height="120" fill="#c9b48f" />
        <rect x="614" y="24" width="6" height="120" fill="#c9b48f" />
        <rect x="564" y="24" width="6" height="120" fill="#c9b48f" />
        <rect x="516" y="80" width="104" height="6" fill="#c9b48f" />

        {/* 桌面 */}
        <rect x="0" y="160" width="640" height="30" fill="#dfcead" />
        <rect x="0" y="160" width="640" height="6" fill="#efe2c8" />
        <rect x="0" y="190" width="640" height="52" fill="#cbb794" />
        <rect x="0" y="242" width="640" height="18" fill="#f4eee1" />

        {/* 书堆 */}
        <rect x="32" y="144" width="88" height="16" fill="#a6392b" />
        <rect x="32" y="144" width="8" height="16" fill="#8e3025" />
        <rect x="40" y="128" width="80" height="16" fill="#4a6fa5" />
        <rect x="40" y="128" width="8" height="16" fill="#3d5c8a" />
        <rect x="36" y="112" width="72" height="16" fill="#2f6b51" />
        <rect x="36" y="112" width="8" height="16" fill="#275a44" />

        {/* 猫：趴在书堆边打盹，尾巴一晃一晃 */}
        <rect x="124" y="144" width="48" height="16" fill="#c98a4b" />
        <rect x="124" y="144" width="48" height="6" fill="#d99a5b" />
        <rect x="168" y="132" width="20" height="20" fill="#c98a4b" />
        <rect x="168" y="124" width="8" height="8" fill="#c98a4b" />
        <rect x="180" y="124" width="8" height="8" fill="#c98a4b" />
        <rect x="184" y="138" width="4" height="4" fill="#4a4640" />
        <rect x="170" y="150" width="8" height="4" fill="#e8b179" />
        <rect className={cls.tail} x="110" y="148" width="14" height="6" fill="#c98a4b" />

        {/* 咖啡杯：热气一格一格往上飘 */}
        <rect x="200" y="136" width="24" height="24" fill="#fffdf8" />
        <rect x="200" y="136" width="24" height="6" fill="#efe7d6" />
        <rect x="224" y="144" width="6" height="10" fill="#fffdf8" />
        <rect className={cls.steam} x="204" y="124" width="6" height="6" fill="#cfc6b4" />
        <rect
          className={`${cls.steam} ${cls.s2}`}
          x="214"
          y="118"
          width="6"
          height="6"
          fill="#cfc6b4"
        />
        <rect
          className={`${cls.steam} ${cls.s3}`}
          x="208"
          y="110"
          width="6"
          height="6"
          fill="#cfc6b4"
        />

        {/* 摊开的试卷：朱砂划过一道 */}
        <rect x="232" y="128" width="184" height="32" fill="#fffdf8" />
        <rect x="240" y="136" width="136" height="4" fill="#e6dfd0" />
        <rect x="240" y="148" width="168" height="4" fill="#e6dfd0" />
        <rect x="240" y="148" width="104" height="4" fill="#a6392b" />

        {/* 铅笔：微微起伏，像正被人握着写 */}
        <g className={cls.pencil}>
          <rect x="424" y="144" width="40" height="8" fill="#e0b34a" />
          <rect x="424" y="144" width="40" height="4" fill="#efc766" />
          <rect x="464" y="144" width="8" height="8" fill="#8a7c66" />
          <rect x="416" y="144" width="8" height="8" fill="#a6392b" />
        </g>

        {/* 台灯：光在桌面上一呼一吸 */}
        <g className={cls.glow}>
          <rect x="462" y="112" width="40" height="8" fill="#e6c98b" opacity="0.5" />
          <rect x="454" y="120" width="56" height="8" fill="#e6c98b" opacity="0.34" />
          <rect x="446" y="128" width="72" height="8" fill="#e6c98b" opacity="0.18" />
        </g>
        <rect x="474" y="96" width="48" height="16" fill="#c0503f" />
        <rect x="474" y="96" width="48" height="4" fill="#d96a56" />
        <rect x="496" y="112" width="4" height="48" fill="#8a7c66" />
        <rect x="482" y="160" width="32" height="8" fill="#8a7c66" />
</svg>
  );
}
