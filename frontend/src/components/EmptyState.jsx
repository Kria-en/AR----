import Icon from './Icon'

function EmptyState({ icon = 'info', title = '暂无数据', text, children }) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <Icon name={icon} size={28} />
      </div>
      <div className="empty-title">{title}</div>
      {text && <div className="empty-text">{text}</div>}
      {children && <div style={{ marginTop: '16px' }}>{children}</div>}
    </div>
  )
}

export default EmptyState
