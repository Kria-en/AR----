// 品牌图形标：罗盘印（单色跟随 currentColor，可任意缩放）
export default function BrandMark({ size = 24, className = '' }) {
  return (
    <svg
      viewBox="0 0 512 512"
      width={size}
      height={size}
      className={className}
      role="img"
      aria-label="校园AR寻宝"
    >
      {/* 印章外圈：四向表圈缺口 */}
      <circle
        cx="256"
        cy="256"
        r="187"
        fill="none"
        stroke="currentColor"
        strokeWidth="27"
        strokeLinecap="round"
        pathLength="360"
        strokeDasharray="77.13 12.87"
        strokeDashoffset="83.57"
      />
      {/* 内细圈 */}
      <circle cx="256" cy="256" r="150" fill="none" stroke="currentColor" strokeWidth="5" opacity="0.5" />
      {/* 指针：实心菱形，中心挖出轴心孔 */}
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="M256 130 296 256 256 382 216 256Z M284 256a28 28 0 1 0-56 0 28 28 0 1 0 56 0Z"
      />
    </svg>
  )
}
