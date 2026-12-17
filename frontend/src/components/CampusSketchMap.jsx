import { useMemo } from 'react'

// 无高德 Key 时的示意地图：底图按当前校区的宝藏点/定位动态取景，
// 不再写死某一个校区的经纬度范围，换校区后点位仍然分布正确。
const W = 320
const H = 380
// 最小跨度约 200 米：只有单个点或点位几乎重合时，仍能留出可读的底图范围
const MIN_SPAN = 0.002

function computeBounds(points, center) {
  const lats = []
  const lngs = []
  points.forEach((point) => {
    if (point && Number.isFinite(point.lat) && Number.isFinite(point.lng)) {
      lats.push(point.lat)
      lngs.push(point.lng)
    }
  })
  if (lats.length === 0 && center && Number.isFinite(center.lat) && Number.isFinite(center.lng)) {
    lats.push(center.lat)
    lngs.push(center.lng)
  }
  if (lats.length === 0) {
    return { minLat: 0, maxLat: MIN_SPAN, minLng: 0, maxLng: MIN_SPAN }
  }
  const minLat = Math.min(...lats)
  const maxLat = Math.max(...lats)
  const minLng = Math.min(...lngs)
  const maxLng = Math.max(...lngs)
  const padLat = Math.max(MIN_SPAN, (maxLat - minLat) * 0.15)
  const padLng = Math.max(MIN_SPAN, (maxLng - minLng) * 0.15)
  return {
    minLat: minLat - padLat,
    maxLat: maxLat + padLat,
    minLng: minLng - padLng,
    maxLng: maxLng + padLng
  }
}

function project(location, bounds) {
  if (!location) return null
  const { lat, lng } = location
  if (typeof lat !== 'number' || typeof lng !== 'number') return null
  const spanLng = bounds.maxLng - bounds.minLng || MIN_SPAN
  const spanLat = bounds.maxLat - bounds.minLat || MIN_SPAN
  const x = ((lng - bounds.minLng) / spanLng) * W
  const y = ((bounds.maxLat - lat) / spanLat) * H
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
  center = null,
  onSelectTreasure,
  height = 360
}) {
  const unlockedSet = useMemo(
    () => new Set((unlockedIds || []).map(String)),
    [unlockedIds]
  )
  // 视野由本校区实际点位决定：换校区后不会把新校区的点全部挤到边界上
  const bounds = useMemo(() => {
    const points = treasures.map((treasure) => treasure.location)
    if (userCoords) points.push(userCoords)
    return computeBounds(points, center)
  }, [treasures, userCoords, center])
  const userPoint = project(userCoords, bounds)

  return (
    <div className="sketch-map" style={{ height }}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label="校园示意地图">
        <defs>
          <linearGradient id="sketch-bg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fbf6ea" />
            <stop offset="100%" stopColor="#efe6d2" />
          </linearGradient>
          <linearGradient id="sketch-building" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ece2ca" />
            <stop offset="100%" stopColor="#ddcfb0" />
          </linearGradient>
        </defs>

        <rect width={W} height={H} fill="url(#sketch-bg)" />
        {/* 草坪与地块 */}
        <ellipse cx="86" cy="120" rx="78" ry="62" fill="#e6eeda" />
        <ellipse cx="238" cy="300" rx="92" ry="66" fill="#e2ead6" />
        <ellipse cx="188" cy="176" rx="120" ry="96" fill="#dfe8d2" />

        {/* 主干道 */}
        <g stroke="#d6c8a9" strokeWidth="15" fill="none" strokeLinecap="round">
          <path d="M28 356 L74 306 L150 258 L206 196 L208 96 L200 40" />
          <path d="M18 150 L120 156 L188 186 L262 214 L306 254" />
          <path d="M74 306 L168 320 L262 300" />
        </g>
        <g stroke="#8f6a24" strokeOpacity="0.3" strokeWidth="1.4" fill="none" strokeDasharray="7 8">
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
          <rect x="176" y="24" width="94" height="50" rx="9" fill="url(#sketch-building)" stroke="#c3b491" />

          <rect x="152" y="226" width="92" height="58" rx="9" fill="url(#sketch-building)" stroke="#c3b491" />

          <rect x="252" y="272" width="58" height="66" rx="9" fill="url(#sketch-building)" stroke="#c3b491" />

          <rect x="244" y="132" width="62" height="44" rx="8" fill="url(#sketch-building)" stroke="#c3b491" />
          <text x="275" y="158" className="sketch-label" textAnchor="middle">食堂</text>

          <rect x="44" y="212" width="64" height="42" rx="8" fill="url(#sketch-building)" stroke="#c3b491" />
          <text x="76" y="237" className="sketch-label" textAnchor="middle">学生宿舍</text>

          <rect x="92" y="60" width="56" height="38" rx="8" fill="url(#sketch-building)" stroke="#c3b491" />
          <text x="120" y="83" className="sketch-label" textAnchor="middle">教学楼</text>
        </g>

        {/* 先贤广场 */}
        <circle cx="62" cy="330" r="30" fill="#e3d7bd" stroke="#c3b491" strokeDasharray="4 5" />
        <circle cx="62" cy="330" r="13" fill="#ece0c6" stroke="#ab9a76" />

        {/* 树木点缀 */}
        <g fill="#9dbb8b" opacity="0.9">
          {[
            [150, 104], [166, 96], [236, 92], [252, 100], [36, 256],
            [326 - 8, 330], [140, 344], [216, 344], [96, 292], [126, 176]
          ].map(([cx, cy]) => (
            <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="4.5" />
          ))}
        </g>

        {/* 宝藏点 */}
        {treasures.map((treasure) => {
          const point = project(treasure.location, bounds)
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
            <circle r="5.5" fill="#62b6ff" stroke="#fffdf8" strokeWidth="2" />
            {userName && (
              <text textAnchor="middle" y="-14" className="sketch-name sketch-me-name">
                {userName}
              </text>
            )}
          </g>
        )}

        {/* 指北针 */}
        <g transform={`translate(${W - 24}, 26)`} opacity="0.7">
          <path d="M0 -9 L4 5 L0 2 L-4 5 Z" fill="#8f6a24" />
          <text y="17" textAnchor="middle" className="sketch-label">N</text>
        </g>
      </svg>
    </div>
  )
}

export default CampusSketchMap
