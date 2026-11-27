import { useMemo } from 'react'

const COLORS = ['#7c5cff', '#22d3ee', '#2dd4bf', '#fbbf24', '#fb7185', '#5b8cff']

function Confetti({ count = 26 }) {
  const pieces = useMemo(
    () =>
      Array.from({ length: count }).map((_, i) => ({
        id: i,
        left: Math.random() * 100,
        delay: Math.random() * 0.5,
        duration: 1.3 + Math.random() * 0.9,
        color: COLORS[i % COLORS.length],
        rotate: Math.random() * 360
      })),
    [count]
  )

  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
      {pieces.map((p) => (
        <span
          key={p.id}
          className="confetti"
          style={{
            left: `${p.left}%`,
            background: p.color,
            animationDelay: `${p.delay}s`,
            animationDuration: `${p.duration}s`,
            transform: `rotate(${p.rotate}deg)`
          }}
        />
      ))}
    </div>
  )
}

export default Confetti
