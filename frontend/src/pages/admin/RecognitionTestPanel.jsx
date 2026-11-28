import { useState } from 'react'
import { api } from '../../services/api'
import { LandmarkMatcher } from '../../services/landmarkRecognizer'
import Icon from '../../components/Icon'
import { useToast } from '../../components/Toast'
import { compressImage, loadImageElement } from '../../utils/image'

// 地标识别测试：上传照片，对已配置参考图的宝藏打分排序
function RecognitionTestPanel() {
  const { show } = useToast()
  const [testImage, setTestImage] = useState('')
  const [testResults, setTestResults] = useState([])
  const [testing, setTesting] = useState(false)

  const runRecognitionTest = async (e) => {
    const file = e.target.files && e.target.files[0]
    if (!file) return
    setTesting(true)
    setTestResults([])
    try {
      const compressed = await compressImage(file, 640, 0.85)
      setTestImage(compressed)

      const landmarks = await api.treasures.landmarks()
      const withImage = (landmarks || []).filter(
        (l) => (l.landmarkImages && l.landmarkImages.length > 0) || l.landmarkImage
      )
      if (withImage.length === 0) {
        show('没有可用地标参考图，请先为宝藏上传参考图', 'error')
        setTesting(false)
        return
      }

      const matcher = new LandmarkMatcher(withImage)
      await matcher.prepare()

      const img = await loadImageElement(compressed)
      const canvas = document.createElement('canvas')
      canvas.width = 224
      canvas.height = 224
      const ctx = canvas.getContext('2d')
      const side = Math.min(img.width, img.height)
      ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 224, 224)

      const result = await matcher.matchCanvas(canvas)
      matcher.dispose()
      setTestResults(result?.top3 || [])
    } catch (err) {
      show('识别测试失败', 'error')
    } finally {
      setTesting(false)
      e.target.value = ''
    }
  }

  return (
    <div className="card">
      <h3 className="card-title">
        <Icon name="target" size={17} /> 地标识别测试
      </h3>
      <p className="upload-hint mb-16">
        上传一张地标照片，系统会对所有已配置参考图的宝藏打分并排序，帮助你判断识别阈值是否合适。
      </p>

      <div className="upload-box mb-16">
        {testImage ? (
          <img className="upload-preview" src={testImage} alt="测试图" />
        ) : (
          <div className="upload-preview" style={{ display: 'grid', placeItems: 'center', color: 'var(--muted)' }}>
            <Icon name="camera" size={22} />
          </div>
        )}
        <div className="grow">
          <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
            <Icon name="upload" size={15} /> {testing ? '识别中…' : '选择测试图片'}
            <input
              type="file"
              accept="image/*"
              onChange={runRecognitionTest}
              style={{ display: 'none' }}
              disabled={testing}
            />
          </label>
        </div>
      </div>

      {testing && (
        <div className="row gap-8 muted" style={{ fontSize: '13px' }}>
          <div className="spinner" style={{ width: 18, height: 18, borderWidth: 2 }} /> 正在计算相似度…
        </div>
      )}

      {testResults.length > 0 && (
        <div className="test-result">
          <div className="muted" style={{ fontSize: '12px', marginBottom: '8px' }}>
            识别结果（Top 3）
          </div>
          {testResults.map((r, i) => {
            const pct = Math.round(r.score * 100)
            const threshold = r.treasure?.threshold ?? 0.72
            const pass = r.score >= threshold
            return (
              <div key={r.id || i} className="test-row">
                <span
                  style={{
                    width: '88px',
                    fontWeight: 600,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap'
                  }}
                >
                  {r.name}
                </span>
                <span className="candidate-bar">
                  <i style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
                </span>
                <span style={{ fontVariantNumeric: 'tabular-nums' }}>{pct}%</span>
                <span className={`badge ${pass ? 'badge-success' : 'badge-muted'}`}>
                  {pass ? '命中' : `阈值 ${Math.round(threshold * 100)}%`}
                </span>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default RecognitionTestPanel
