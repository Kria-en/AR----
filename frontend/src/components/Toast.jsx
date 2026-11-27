import { createContext, useCallback, useContext, useRef, useState } from 'react'
import Icon from './Icon'

const ToastContext = createContext(null)

const ICONS = { success: 'check', error: 'alert', info: 'info' }

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const seq = useRef(0)

  const show = useCallback((message, type = 'info', duration = 2600) => {
    const id = ++seq.current
    setToasts((prev) => [...prev, { id, message, type }])
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, duration)
  }, [])

  return (
    <ToastContext.Provider value={{ show }}>
      {children}
      <div className="toast-wrap">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.type}`}>
            <Icon name={ICONS[t.type] || 'info'} size={18} />
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) {
    return { show: () => {} }
  }
  return ctx
}
