import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { createChestScene } from '../services/chestScene'
import { requestARSession } from '../services/xr'

/**
 * WebXR 真 AR 舞台：命中平面放置宝箱，再次点击开箱。
 * 不支持或启动失败时通过 onExit 回到普通模式。
 */
function ARXrStage({ modelUrl, onExit }) {
  const mountRef = useRef(null)
  const onExitRef = useRef(onExit)

  useEffect(() => {
    onExitRef.current = onExit
  }, [onExit])

  useEffect(() => {
    const mount = mountRef.current
    if (!mount) return undefined

    let disposed = false
    let renderer = null
    let session = null
    let hitTestSource = null
    let chest = null
    let placed = false
    let opened = false

    const exit = (message) => {
      if (disposed) return
      disposed = true
      onExitRef.current && onExitRef.current(message || '')
    }

    ;(async () => {
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
        renderer.setSize(mount.clientWidth || window.innerWidth, mount.clientHeight || window.innerHeight)
        renderer.xr.enabled = true
        renderer.xr.setReferenceSpaceType('local')
        mount.appendChild(renderer.domElement)

        const scene = new THREE.Scene()
        const camera = new THREE.PerspectiveCamera()

        // 地面命中光圈
        const reticle = new THREE.Mesh(
          new THREE.RingGeometry(0.08, 0.12, 36).rotateX(-Math.PI / 2),
          new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.85 })
        )
        reticle.matrixAutoUpdate = false
        reticle.visible = false
        scene.add(reticle)

        chest = createChestScene({ modelUrl })
        chest.scene.visible = false
        scene.add(chest.scene)

        try {
          session = await requestARSession({ domOverlayRoot: mount })
        } catch (err) {
          exit('无法启动真 AR：设备或浏览器不支持')
          return
        }
        if (disposed) {
          session.end().catch(() => {})
          return
        }

        session.addEventListener('end', () => exit('真 AR 已结束'))

        await renderer.xr.setSession(session)
        const viewerSpace = await session.requestReferenceSpace('viewer')
        hitTestSource = await session.requestHitTestSource({ space: viewerSpace })

        session.addEventListener('select', () => {
          if (!placed) {
            if (!reticle.visible) return
            chest.scene.position.setFromMatrixPosition(reticle.matrix)
            chest.scene.visible = true
            placed = true
            reticle.visible = false
            return
          }
          if (!opened) {
            opened = true
            chest.setOpenProgress(1)
          }
        })

        renderer.setAnimationLoop((time, frame) => {
          if (!frame) return
          const refSpace = renderer.xr.getReferenceSpace()
          if (hitTestSource && !placed) {
            const hits = frame.getHitTestResults(hitTestSource)
            if (hits.length > 0) {
              const pose = hits[0].getPose(refSpace)
              reticle.visible = true
              reticle.matrix.fromArray(pose.transform.matrix)
            } else {
              reticle.visible = false
            }
          }
          chest.tick(0.016, time / 1000)
          renderer.render(scene, camera)
        })
      } catch (err) {
        exit('真 AR 启动失败')
      }
    })()

    return () => {
      disposed = true
      if (hitTestSource) {
        try {
          hitTestSource.cancel()
        } catch (err) {
          // 忽略
        }
        hitTestSource = null
      }
      if (session) {
        try {
          session.end()
        } catch (err) {
          // 忽略
        }
        session = null
      }
      if (chest) {
        chest.dispose()
        chest = null
      }
      if (renderer) {
        renderer.setAnimationLoop(null)
        renderer.dispose()
        if (renderer.domElement.parentNode) {
          renderer.domElement.parentNode.removeChild(renderer.domElement)
        }
      }
    }
  }, [modelUrl])

  return (
    <div ref={mountRef} className="ar-xr-stage">
      <div className="ar-xr-hint">移动手机寻找平面，点击放置宝箱</div>
      <button
        className="btn btn-secondary ar-xr-exit"
        onClick={() => onExitRef.current && onExitRef.current('')}
      >
        退出 AR
      </button>
    </div>
  )
}

export default ARXrStage
