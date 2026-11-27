function ProgressRing({ value = 0, size = 118, label, sublabel }) {
  const safe = Math.max(0, Math.min(100, value))
  const deg = safe * 3.6
  return (
    <div
      className="ring"
      style={{
        width: size,
        height: size,
        background: `conic-gradient(var(--primary) 0deg, var(--accent) ${deg}deg, rgba(255,255,255,.08) ${deg}deg)`
      }}
    >
      <div className="ring-inner">
        <div className="ring-value">{Math.round(safe)}%</div>
        {label && <div className="ring-label">{label}</div>}
        {sublabel && <div className="ring-label">{sublabel}</div>}
      </div>
    </div>
  )
}

export default ProgressRing
