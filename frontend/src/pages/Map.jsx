import { useState, useEffect, useMemo } from 'react'
import { api } from '../services/api'
import { useSchool } from '../context/SchoolContext'
import { distanceMeters, formatDistance } from '../services/geo'
import { wgs84ToGcj02 } from '../services/coord'
import CampusMap from '../components/CampusMap'
import Icon from '../components/Icon'
import ProgressRing from '../components/ProgressRing'
import AIGuide from '../components/AIGuide'
import Skeleton from '../components/Skeleton'
import EmptyState from '../components/EmptyState'

function Map() {
  const { currentSchool } = useSchool()
  const [treasures, setTreasures] = useState([])
  const [unlockedTreasures, setUnlockedTreasures] = useState([])
  const [coords, setCoords] = useState(null)
  const [loading, setLoading] = useState(true)
  const [guideTreasure, setGuideTreasure] = useState(null)
  const schoolKey = currentSchool ? currentSchool._id : ''

  useEffect(() => {
    let watchId = null
    if (navigator.geolocation) {
      watchId = navigator.geolocation.watchPosition(
        (pos) => setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        () => {},
        { enableHighAccuracy: true, maximumAge: 15000, timeout: 8000 }
      )
    }
    return () => {
      if (watchId !== null && navigator.geolocation) navigator.geolocation.clearWatch(watchId)
    }
  }, [])

  useEffect(() => {
    loadData()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolKey])

  const loadData = async () => {
    try {
      const [treasureList, userData] = await Promise.all([api.treasures.list(), api.users.me()])
      setTreasures(treasureList)
      setUnlockedTreasures(userData.unlockedTreasures || [])
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  // 地图与宝库统一使用 GCJ-02，浏览器 GPS 需要先转换
  const coordsGcj = useMemo(
    () => (coords ? wgs84ToGcj02(coords.lat, coords.lng) : null),
    [coords]
  )

  const isUnlocked = (treasureId) =>
    unlockedTreasures.some((id) => id.toString() === treasureId.toString())

  const unlockedCount = unlockedTreasures.length
  const totalCount = treasures.length
  const progress = totalCount > 0 ? (unlockedCount / totalCount) * 100 : 0
  const hasAmapKey = Boolean(currentSchool && currentSchool.amapKey)

  return (
    <div className="page">
      <div className="page-head">
        <h1 className="page-title">校园地图</h1>
        <p className="page-sub">寻找校园中的宝藏点，靠近后用 AR 识别解锁</p>
      </div>

      {hasAmapKey ? (
        <div className="card">
          <div className="row between mb-8" style={{ alignItems: 'center' }}>
            <strong style={{ fontSize: '15px' }}>{currentSchool.name || '我的校园'}</strong>
            <span className="muted" style={{ fontSize: '12px' }}>
              高德地图
            </span>
          </div>
          <CampusMap
            amapKey={currentSchool.amapKey}
            securityCode={currentSchool.amapSecurityCode}
            center={currentSchool.center}
            zoom={currentSchool.zoom}
            treasures={treasures}
            unlockedIds={unlockedTreasures}
            userCoords={coordsGcj}
            onSelectTreasure={setGuideTreasure}
            height={320}
          />
        </div>
      ) : (
        <div className="card campus-map-empty">
          <Icon name="map" size={22} />
          <div>
            <strong>尚未接入真实校园地图</strong>
            <p className="muted" style={{ fontSize: '12.5px', marginTop: '4px' }}>
              管理员可在后台「校区管理」中填写高德地图 Key 与校园中心，保存后即可显示真实底图。
            </p>
          </div>
        </div>
      )}

      <div className="card" style={{ display: 'flex', alignItems: 'center', gap: '18px' }}>
        <ProgressRing value={progress} size={104} label="已解锁" />
        <div className="grow">
          <div className="home-stat-row">
            <span className="muted">进度</span>
            <strong>
              {unlockedCount}/{totalCount}
            </strong>
          </div>
          <div className="home-stat-row">
            <span className="muted">剩余</span>
            <strong style={{ color: 'var(--warning)' }}>{Math.max(0, totalCount - unlockedCount)}</strong>
          </div>
          <div className="home-stat-row">
            <span className="muted">定位</span>
            <span className="badge badge-success">{coords ? '已开启' : '未开启'}</span>
          </div>
        </div>
      </div>

      {loading ? (
        <Skeleton rows={4} />
      ) : treasures.length === 0 ? (
        <div className="card">
          <EmptyState icon="map" title="暂无宝藏点" text="管理员发布后即可在地图上看到" />
        </div>
      ) : (
        treasures.map((treasure) => {
          const unlocked = isUnlocked(treasure._id)
          const dist =
            coordsGcj && treasure.location ? distanceMeters(coordsGcj, treasure.location) : null
          const cover =
            treasure.image ||
            `https://trae-api-cn.mchost.guru/api/ide/v1/text_to_image?prompt=${encodeURIComponent(
              treasure.name + ' campus landmark'
            )}&image_size=square`
          return (
            <div
              key={treasure._id}
              className={`map-item ${unlocked ? 'unlocked' : ''}`}
              role="button"
              tabIndex={0}
              style={{ cursor: 'pointer' }}
              onClick={() => setGuideTreasure(treasure)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') setGuideTreasure(treasure)
              }}
            >
              <img
                className="map-thumb"
                src={cover}
                alt={treasure.name}
                loading="lazy"
                onError={(e) => {
                  e.currentTarget.style.visibility = 'hidden'
                }}
              />
              <div className="map-main">
                <div className="row between" style={{ alignItems: 'flex-start' }}>
                  <div className="map-name">{treasure.name}</div>
                  {unlocked && <span className="badge badge-success">已解锁</span>}
                </div>
                <div className="map-desc">{treasure.description}</div>
                <div className="meta-row">
                  <span>
                    <Icon name="star" size={13} /> 难度 {treasure.difficulty || 1}
                  </span>
                  <span style={{ color: 'var(--success)' }}>+{treasure.rewardPoints} 积分</span>
                  {dist !== null && (
                    <span>
                      <Icon name="location" size={13} /> {formatDistance(dist)}
                    </span>
                  )}
                  <span style={{ color: 'var(--accent)' }}>
                    <Icon name="sparkles" size={13} /> AI 向导
                  </span>
                </div>
              </div>
            </div>
          )
        })
      )}

      <AIGuide
        open={Boolean(guideTreasure)}
        treasure={guideTreasure}
        onClose={() => setGuideTreasure(null)}
      />
    </div>
  )
}

export default Map
