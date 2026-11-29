import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { createChestScene } from '../services/chestScene'

// 3D 宝箱渲染容器：负责 renderer / 相机 / 尺寸，场景内容见 services/chestScene.js
function ARModelViewer({ modelUrl, open = false, className = 'ar-model', quality = 'high' }) {
  const mountRef = useRef(null)
  const [failed, setFailed] = useState(false)
  const openRef = useRef(open ? 1 : 0)

  useEffect(() => {
    openRef.current = open ? 1 : 0
  }, [open])

  useEffect(() => {
    const mount = mountRef.current
    if (!mount) return undefined

    let renderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: quality !== 'low', alpha: true })
    } catch (err) {
      setFailed(true)
      return undefined
    }

    let width = mount.clientWidth || 280
    let height = mount.clientHeight || 280

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality === 'low' ? 1 : 2))
    renderer.setSize(width, height)
    mount.appendChild(renderer.domElement)

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100)
    camera.position.set(0, 0.2, 5)

    const chest = createChestScene({ modelUrl, quality })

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

  if (failed) return null
  return <div ref={mountRef} className={className} aria-hidden="true" />
}

export default ARModelViewer
