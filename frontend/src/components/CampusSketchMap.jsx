import { useMemo } from 'react'

// 校区范围（江西农业大学东区），用于把经纬度投影到示意地图上
const BOUNDS = {
  minLat: 28.7519,
  maxLat: 28.7553,
  minLng: 115.8515,
  maxLng: 115.8546
}
const W = 320
const H = 380

function project(location) {
  if (!location) return null
  const { lat, lng } = location
  if (typeof lat !== 'number' || typeof lng !== 'number') return null
  const x = ((lng - BOUNDS.minLng) / (BOUNDS.maxLng - BOUNDS.minLng)) * W
  const y = ((BOUNDS.maxLat - lat) / (BOUNDS.maxLat - BOUNDS.minLat)) * H
  return {
    x: Math.min(W - 16, Math.max(16, x)),
    y: Math.min(H - 30, Math.max(26, y))
  }
}

/**
 * 无高德 Key 时的校园示意地图：手绘风格底图 + 宝藏点 + 当前位置。
 * 坐标为 GCJ-02，与宝藏点数据保持一致。
 */
function CampusSketchMap({
  treasures = [],
  unlockedIds = [],
  userCoords = null,
  userName = '',
  onSelectTreasure,
  height = 360
}) {
  const unlockedSet = useMemo(
    () => new Set((unlockedIds || []).map(String)),
    [unlockedIds]
  )
  const userPoint = project(userCoords)

  return (
    <div className="sketch-map" style={{ height }}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label="校园示意地图">
        <defs>
          <linearGradient id="sketch-bg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#16211a" />
            <stop offset="100%" stopColor="#0d1410" />
          </linearGradient>
          <linearGradient id="sketch-building" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2b3729" />
            <stop offset="100%" stopColor="#212b20" />
          </linearGradient>
        </defs>

        <rect width={W} height={H} fill="url(#sketch-bg)" />
        {/* 草坪与地块 */}
        <ellipse cx="86" cy="120" rx="78" ry="62" fill="#17251a" />
        <ellipse cx="238" cy="300" rx="92" ry="66" fill="#17251a" />
        <ellipse cx="188" cy="176" rx="120" ry="96" fill="#141f17" />

        {/* 主干道 */}
        <g stroke="#2a3528" strokeWidth="15" fill="none" strokeLinecap="round">
          <path d="M28 356 L74 306 L150 258 L206 196 L208 96 L200 40" />
          <path d="M18 150 L120 156 L188 186 L262 214 L306 254" />
          <path d="M74 306 L168 320 L262 300" />
        </g>
        <g stroke="#c9a86a" strokeOpacity="0.22" strokeWidth="1.4" fill="none" strokeDasharray="7 8">
          <path d="M28 356 L74 306 L150 258 L206 196 L208 96 L200 40" />
          <path d="M18 150 L120 156 L188 186 L262 214 L306 254" />
        </g>

        {/* 樱花大道 */}
        <path d="M30 150 C 66 132, 96 136, 126 122" stroke="#c58da0" strokeOpacity="0.5" strokeWidth="7" fill="none" strokeLinecap="round" />
        <g fill="#e8a9bb">
          {[36, 58, 80, 102, 122].map((cx, i) => (
            <circle key={cx} cx={cx} cy={140 - i * 4} r="2.6" opacity="0.85" />
          ))}
        </g>

        {/* 建筑 */}
        <g>
          <rect x="176" y="24" width="94" height="50" rx="9" fill="url(#sketch-building)" stroke="#3d4d3a" />

          <rect x="152" y="226" width="92" height="58" rx="9" fill="url(#sketch-building)" stroke="#3d4d3a" />

          <rect x="252" y="272" width="58" height="66" rx="9" fill="url(#sketch-building)" stroke="#3d4d3a" />

          <rect x="244" y="132" width="62" height="44" rx="8" fill="url(#sketch-building)" stroke="#3d4d3a" />
          <text x="275" y="158" className="sketch-label" textAnchor="middle">东区食堂</text>

          <rect x="44" y="212" width="64" height="42" rx="8" fill="url(#sketch-building)" stroke="#3d4d3a" />
          <text x="76" y="237" className="sketch-label" textAnchor="middle">学生宿舍</text>

          <rect x="92" y="60" width="56" height="38" rx="8" fill="url(#sketch-building)" stroke="#3d4d3a" />
          <text x="120" y="83" className="sketch-label" textAnchor="middle">教学楼</text>
        </g>

        {/* 先贤广场 */}
        <circle cx="62" cy="330" r="30" fill="#1b2a1d" stroke="#3d4d3a" strokeDasharray="4 5" />
        <circle cx="62" cy="330" r="13" fill="#26351f" stroke="#55684a" />

        {/* 树木点缀 */}
        <g fill="#2f4a31" opacity="0.85">
          {[
            [150, 104], [166, 96], [236, 92], [252, 100], [36, 256],
            [326 - 8, 330], [140, 344], [216, 344], [96, 292], [126, 176]
          ].map(([cx, cy]) => (
            <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="4.5" />
          ))}
        </g>

        {/* 宝藏点 */}
        {treasures.map((treasure) => {
          const point = project(treasure.location)
          if (!point) return null
          const unlocked = unlockedSet.has(String(treasure._id))
          return (
            <g
              key={treasure._id}
              className="sketch-marker"
              transform={`translate(${point.x}, ${point.y})`}
              role="button"
              tabIndex={0}
              onClick={() => onSelectTreasure?.(treasure)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') onSelectTreasure?.(treasure)
              }}
            >
              <circle r="24" fill="transparent" />
              <circle r="12" className={unlocked ? 'sketch-dot unlocked' : 'sketch-dot'} />
              <text textAnchor="middle" dy="4" className="sketch-star">
                {unlocked ? '✓' : '★'}
              </text>
              <text textAnchor="middle" y="27" className="sketch-name">
                {treasure.name}
              </text>
            </g>
          )
        })}

        {/* 我的位置 */}
        {userPoint && (
          <g transform={`translate(${userPoint.x}, ${userPoint.y})`}>
            <circle r="14" fill="#62b6ff" opacity="0.16" />
            <circle r="5.5" fill="#62b6ff" stroke="#0d1410" strokeWidth="2" />
            {userName && (
              <text textAnchor="middle" y="-14" className="sketch-name sketch-me-name">
                {userName}
              </text>
            )}
          </g>
        )}

        {/* 指北针 */}
        <g transform={`translate(${W - 24}, 26)`} opacity="0.7">
          <path d="M0 -9 L4 5 L0 2 L-4 5 Z" fill="#c9a86a" />
          <text y="17" textAnchor="middle" className="sketch-label">N</text>
        </g>
      </svg>
    </div>
  )
}

export default CampusSketchMap
