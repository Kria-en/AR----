import { useState } from 'react'
import { Link } from 'react-router-dom'
import ARModelViewer from '../components/ARModelViewer'
import Icon from '../components/Icon'

// 开发预览：用真实地标照片模拟 AR 命中画面，验证 3D 模型叠加效果
function ARPreview() {
  const [show3D, setShow3D] = useState(true)
  const [model, setModel] = useState('chest')
  const [opened, setOpened] = useState(false)
  const modelUrl = model === 'chest' ? '/models/treasure-chest.glb' : ''

  return (
    <div className="page ar-page" style={{ paddingBottom: 0 }}>
      <div
        className="ar-stage"
        style={{
          height: '100vh',
          backgroundImage: 'url(/landmarks/statue_1.jpg)',
          backgroundSize: 'cover',
          backgroundPosition: 'center'
        }}
      >
        <div className="ar-scrim" />

        <div className="ar-topbar">
          <div className="ar-status">
            <span className="ar-dot" /> 3D 预览 · 模拟 AR 命中
          </div>
          <div className="ar-top-actions">
            <button className="ar-retry" onClick={() => setShow3D((v) => !v)}>
              {show3D ? '隐藏 3D' : '显示 3D'}
            </button>
            <Link className="ar-retry" to="/ar">
              返回 AR
            </Link>
          </div>
        </div>

        <div className="ar-reticle matched">
          <span className="ar-corner tl" />
          <span className="ar-corner tr" />
          <span className="ar-corner bl" />
          <span className="ar-corner br" />
          <span className="ar-scanline" />
        </div>

        {show3D && <ARModelViewer className="ar-model" modelUrl={modelUrl} open={opened} />}

        <div className="ar-info">
          <div className="ar-info-title">
            <h3>校史馆前雕像</h3>
            <span className="badge badge-success">模拟命中</span>
          </div>
          <div className="ar-info-desc">
            用于验证 3D 模型叠加在真实校园地标画面上的显示效果。正式 AR 中该画面来自摄像头实时取景。
          </div>
          <div className="ar-info-meta">
            <span className="chip">
              <Icon name="star" size={14} /> 宝箱 GLB 模型
            </span>
            <span className="chip">
              <Icon name="sparkles" size={14} /> 水晶为加载兜底
            </span>
          </div>
          <div className="ar-actions">
            <button
              className={`btn ${model === 'chest' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setModel('chest')}
            >
              宝箱模型
            </button>
            <button
              className={`btn ${model === 'crystal' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setModel('crystal')}
            >
              内置水晶
            </button>
            <button className="btn btn-secondary" onClick={() => setOpened((v) => !v)}>
              {opened ? '复位宝箱' : '播放开箱'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

export default ARPreview
