import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../services/api'
import { compressImage } from '../utils/image'
import Icon from './Icon'
import { useToast } from './Toast'

// 宝藏点回忆：查看与上传地标照片
function MemoryPanel({ open, treasure, activityId = '', onClose, onOpenGuide }) {
  const { show } = useToast()
  const navigate = useNavigate()
  const [photos, setPhotos] = useState([])
  const [loading, setLoading] = useState(false)
  const [preview, setPreview] = useState('')
  const [viewing, setViewing] = useState(-1)
  const [caption, setCaption] = useState('')
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef(null)

  const load = async () => {
    if (!treasure) return
    setLoading(true)
    try {
      const list = await api.memories.list(treasure._id)
      setPhotos(Array.isArray(list) ? list : [])
    } catch (err) {
      show(err.message || '加载回忆失败', 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!open || !treasure) return
    setPreview('')
    setCaption('')
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, treasure?._id])

  // 大图预览：Esc 关闭，左右方向键切换
  useEffect(() => {
    if (viewing < 0) return undefined
    const onKey = (event) => {
      if (event.key === 'Escape') setViewing(-1)
      if (event.key === 'ArrowLeft') {
        setViewing((index) => (index <= 0 ? photos.length - 1 : index - 1))
      }
      if (event.key === 'ArrowRight') {
        setViewing((index) => (index + 1) % Math.max(photos.length, 1))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [viewing, photos.length])

  if (!open || !treasure) return null

  const handleFile = async (event) => {
    const file = event.target.files && event.target.files[0]
    event.target.value = ''
    if (!file) return
    try {
      setPreview(await compressImage(file, 1280, 0.82))
    } catch (err) {
      show(err.message || '读取图片失败', 'error')
    }
  }

  const handleUpload = async () => {
    if (!preview) return
    setUploading(true)
    try {
      const row = await api.memories.create({
        treasureId: treasure._id,
        image: preview,
        caption: caption.trim()
      })
      setPhotos((prev) => [row, ...prev])
      setPreview('')
      setCaption('')
      show('回忆已保存', 'success')
    } catch (err) {
      show(err.message || '保存失败', 'error')
    } finally {
      setUploading(false)
    }
  }

  const handleDelete = async (photo) => {
    if (!window.confirm('删除这张回忆照片吗？')) return
    try {
      await api.memories.remove(photo._id)
      setPhotos((prev) => prev.filter((row) => row._id !== photo._id))
      setViewing(-1)
      show('已删除', 'success')
    } catch (err) {
      show(err.message || '删除失败', 'error')
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal memory-modal" onClick={(event) => event.stopPropagation()}>
        <div className="memory-head">
          <div className="grow">
            <div className="memory-title">{treasure.name}</div>
            <div className="memory-sub">我的回忆 · {photos.length} 张照片</div>
          </div>
          <button type="button" className="qq-icon-btn" onClick={onClose} aria-label="关闭">
            <Icon name="close" size={16} />
          </button>
        </div>

        <div className="memory-actions">
          <button
            type="button"
            className="qq-accept"
            onClick={() => fileRef.current && fileRef.current.click()}
          >
            <Icon name="camera" size={15} /> 添加照片
          </button>
          <button type="button" className="qq-reject" onClick={onOpenGuide}>
            <Icon name="sparkles" size={14} /> AI 向导 · 指路
          </button>
          <button
            type="button"
            className="qq-reject"
            onClick={() => {
              const treasureId = treasure._id
              // 活动宝藏需要带上活动，AR 才能加载活动限定宝藏作为识别目标
              const arActivityId = activityId || (treasure.activityId ? String(treasure.activityId) : '')
              if (onClose) onClose()
              navigate(
                `/ar?treasure=${treasureId}${arActivityId ? `&activity=${arActivityId}` : ''}`
              )
            }}
          >
            <Icon name="zap" size={14} /> AR 寻宝
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={handleFile}
        />

        {preview && (
          <div className="memory-preview">
            <img src={preview} alt="预览" />
            <input
              type="text"
              value={caption}
              maxLength={100}
              placeholder="写一句回忆（可选）"
              onChange={(event) => setCaption(event.target.value)}
            />
            <div className="memory-preview-actions">
              <button
                type="button"
                className="qq-reject"
                onClick={() => {
                  setPreview('')
                  setCaption('')
                }}
              >
                取消
              </button>
              <button
                type="button"
                className="qq-accept"
                disabled={uploading}
                onClick={handleUpload}
              >
                {uploading ? '保存中…' : '保存回忆'}
              </button>
            </div>
          </div>
        )}

        {loading ? (
          <p className="muted" style={{ fontSize: '13px' }}>
            加载中…
          </p>
        ) : photos.length === 0 ? (
          <div className="memory-empty">
            <Icon name="camera" size={26} />
            <p>还没有回忆照片，拍一张留在这里吧。</p>
          </div>
        ) : (
          <div className="memory-grid">
            {photos.map((photo, index) => (
              <div key={photo._id} className="memory-card">
                <img
                  src={photo.image}
                  alt={photo.caption || treasure.name}
                  loading="lazy"
                  onClick={() => setViewing(index)}
                />
                <div className="memory-card-foot">
                  <span className="memory-caption">{photo.caption || '校园回忆'}</span>
                  {photo.mine && (
                    <button
                      type="button"
                      className="memory-del"
                      onClick={() => handleDelete(photo)}
                      aria-label="删除照片"
                    >
                      <Icon name="trash" size={13} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {viewing >= 0 && photos[viewing] && (
          <div className="memory-lightbox" onClick={() => setViewing(-1)}>
            <button
              type="button"
              className="memory-lightbox-close"
              onClick={(event) => {
                event.stopPropagation()
                setViewing(-1)
              }}
              aria-label="关闭大图"
            >
              <Icon name="close" size={20} />
            </button>
            {photos.length > 1 && (
              <>
                <button
                  type="button"
                  className="memory-lightbox-nav prev"
                  onClick={(event) => {
                    event.stopPropagation()
                    setViewing((index) => (index <= 0 ? photos.length - 1 : index - 1))
                  }}
                  aria-label="上一张"
                >
                  <Icon name="chevron" size={22} />
                </button>
                <button
                  type="button"
                  className="memory-lightbox-nav next"
                  onClick={(event) => {
                    event.stopPropagation()
                    setViewing((index) => (index + 1) % photos.length)
                  }}
                  aria-label="下一张"
                >
                  <Icon name="chevron" size={22} />
                </button>
              </>
            )}
            <img
              src={photos[viewing].image}
              alt={photos[viewing].caption || treasure.name}
              onClick={(event) => event.stopPropagation()}
            />
            <div className="memory-lightbox-bar">
              <span>{photos[viewing].caption || '校园回忆'}</span>
              <span>
                {viewing + 1} / {photos.length} ·{' '}
                {new Date(photos[viewing].createdAt).toLocaleDateString('zh-CN')}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default MemoryPanel
