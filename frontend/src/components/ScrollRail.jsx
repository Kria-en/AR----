import { useCallback, useEffect, useRef, useState } from 'react'

// 横向滚动条：容器内容超出时出现，可拖动滑块查看右侧未显示完的内容（桌面端演示友好）
function ScrollRail({ targetRef }) {
  const trackRef = useRef(null)
  const dragRef = useRef(null)
  const [rail, setRail] = useState({ visible: false, thumbWidth: 0, thumbLeft: 0 })

  const sync = useCallback(() => {
    const el = targetRef.current
    const track = trackRef.current
    if (!el || !track) return
    const trackWidth = track.clientWidth
    const maxScroll = el.scrollWidth - el.clientWidth
    if (trackWidth === 0 || maxScroll <= 1) {
      setRail((prev) => (prev.visible ? { visible: false, thumbWidth: 0, thumbLeft: 0 } : prev))
      return
    }
    const thumbWidth = Math.max(40, Math.round((trackWidth * el.clientWidth) / el.scrollWidth))
    const maxThumbLeft = trackWidth - thumbWidth
    const thumbLeft = maxThumbLeft > 0 ? Math.round((el.scrollLeft / maxScroll) * maxThumbLeft) : 0
    setRail({ visible: true, thumbWidth, thumbLeft })
  }, [targetRef])

  useEffect(() => {
    const el = targetRef.current
    if (!el) return undefined
    sync()
    el.addEventListener('scroll', sync, { passive: true })
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(sync) : null
    if (observer) observer.observe(el)
    window.addEventListener('resize', sync)
    return () => {
      el.removeEventListener('scroll', sync)
      if (observer) observer.disconnect()
      window.removeEventListener('resize', sync)
    }
  }, [sync, targetRef])

  const scrollToThumbLeft = useCallback(
    (thumbLeft) => {
      const el = targetRef.current
      const track = trackRef.current
      if (!el || !track) return
      const maxThumbLeft = track.clientWidth - rail.thumbWidth
      const maxScroll = el.scrollWidth - el.clientWidth
      if (maxThumbLeft <= 0 || maxScroll <= 0) return
      const clamped = Math.min(Math.max(thumbLeft, 0), maxThumbLeft)
      el.scrollLeft = (clamped / maxThumbLeft) * maxScroll
    },
    [rail.thumbWidth, targetRef]
  )

  const handleTrackDown = (event) => {
    if (dragRef.current) return
    const track = trackRef.current
    if (!track) return
    const offsetX = event.clientX - track.getBoundingClientRect().left
    // 点在滑块上时交给滑块的拖拽逻辑
    if (offsetX >= rail.thumbLeft && offsetX <= rail.thumbLeft + rail.thumbWidth) return
    scrollToThumbLeft(offsetX - rail.thumbWidth / 2)
  }

  const handleThumbDown = (event) => {
    event.stopPropagation()
    dragRef.current = { startX: event.clientX, startLeft: rail.thumbLeft }
    if (event.currentTarget.setPointerCapture) {
      event.currentTarget.setPointerCapture(event.pointerId)
    }
  }

  const handleThumbMove = (event) => {
    if (!dragRef.current) return
    scrollToThumbLeft(dragRef.current.startLeft + (event.clientX - dragRef.current.startX))
  }

  const endDrag = () => {
    dragRef.current = null
  }

  return (
    <div
      className={`hscroll-rail${rail.visible ? '' : ' is-hidden'}`}
      ref={trackRef}
      onPointerDown={handleTrackDown}
      role="scrollbar"
      aria-orientation="horizontal"
      aria-hidden={!rail.visible}
    >
      <div
        className="hscroll-thumb"
        style={{ width: `${rail.thumbWidth}px`, transform: `translateX(${rail.thumbLeft}px)` }}
        onPointerDown={handleThumbDown}
        onPointerMove={handleThumbMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      />
    </div>
  )
}

export default ScrollRail
