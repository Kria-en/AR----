import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { createChestScene } from '../services/chestScene'

// 3D 宝箱渲染容器：负责 renderer / 相机 / 尺寸，场景内容见 services/chestScene.js
// 图形环境不可用时通过 onError 通知父级，父级可改用简化开箱，识别结果不受影响
function ARModelViewer({ modelUrl, open = false, className = 'ar-model', quality = 'high', onError }) {
  const mountRef = useRef(null)
  const [failed, setFailed] = useState(false)
  const openRef = useRef(open ? 1 : 0)
  const onErrorRef = useRef(onError)

  useEffect(() => {
    onErrorRef.current = onError
  }, [onError])

  useEffect(() => {
    openRef.current = open ? 1 : 0
  }, [open])

  useEffect(() => {
    const mount = mountRef.current
    if (!mount) return undefined

    setFailed(false)
    let notified = false
    const reportFailure = (error) => {
      setFailed(true)
      if (notified) return
      notified = true
      if (onErrorRef.current) onErrorRef.current(error)
    }

    let renderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: quality !== 'low', alpha: true })
    } catch (err) {
      reportFailure(err)
      return undefined
    }

    let width = mount.clientWidth || 280
    let height = mount.clientHeight || 280

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality === 'low' ? 1 : 2))
    renderer.setSize(width, height)
    mount.appendChild(renderer.domElement)

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100)
    // 略微拉近取景，让宝箱在开箱卡片里占住画面主体，避免大块空黑底
    camera.position.set(0, 0.3, 4)

    let chest
    try {
      chest = createChestScene({ modelUrl, quality })
    } catch (err) {
      renderer.dispose()
      if (renderer.domElement.parentNode) {
        renderer.domElement.parentNode.removeChild(renderer.domElement)
      }
      reportFailure(err)
      return undefined
    }

    // 室内环境贴图：让金属包边与木质表面有真实反射，避免发黑
    let envTexture = null
    let pmrem = null
    try {
      pmrem = new THREE.PMREMGenerator(renderer)
      envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
      chest.scene.environment = envTexture
    } catch (err) {
      // 环境贴图生成失败不影响渲染
    }

    let lastTime = performance.now()
    let raf = 0
    const animate = () => {
      raf = requestAnimationFrame(animate)
      const now = performance.now()
      const delta = Math.min((now - lastTime) / 1000, 0.05)
      lastTime = now
      chest.setOpenProgress(openRef.current)
      chest.tick(delta, now / 1000)
      renderer.render(chest.scene, camera)
    }
    animate()

    const handleResize = () => {
      if (!mount) return
      width = mount.clientWidth || width
      height = mount.clientHeight || height
      if (!width || !height) return
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      renderer.setSize(width, height)
    }
    const observer = new ResizeObserver(handleResize)
    observer.observe(mount)

    return () => {
      cancelAnimationFrame(raf)
      observer.disconnect()
      chest.dispose()
      if (envTexture) envTexture.dispose()
      if (pmrem) pmrem.dispose()
      renderer.dispose()
      if (renderer.domElement.parentNode) {
        renderer.domElement.parentNode.removeChild(renderer.domElement)
      }
    }
  }, [modelUrl, quality])

  // 失败时保留空容器，避免卸载后无法在参数变化时重新初始化
  return <div ref={mountRef} className={className} data-failed={failed || undefined} aria-hidden="true" />
}
export default ARModelViewer
