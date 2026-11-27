import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

// 程序化内置模型：发光水晶 + 双环
function buildCrystal() {
  const group = new THREE.Group()

  const gem = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1, 0),
    new THREE.MeshStandardMaterial({
      color: 0x7c5cff,
      emissive: 0x3b2a9e,
      emissiveIntensity: 0.6,
      metalness: 0.7,
      roughness: 0.18,
      flatShading: true
    })
  )
  gem.scale.set(0.95, 1.15, 0.95)
  group.add(gem)

  const ringMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x0e7490,
    emissiveIntensity: 0.8,
    metalness: 0.9,
    roughness: 0.25
  })
  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.035, 16, 120), ringMat)
  ring1.rotation.x = Math.PI / 2.3
  group.add(ring1)

  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(1.8, 0.02, 12, 120), ringMat.clone())
  ring2.rotation.x = Math.PI / 1.7
  ring2.rotation.y = Math.PI / 5
  group.add(ring2)

  return group
}

function disposeObject(root) {
  root.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose()
    if (obj.material) {
      const materials = Array.isArray(obj.material) ? obj.material : [obj.material]
      materials.forEach((m) => {
        Object.keys(m).forEach((key) => {
          const value = m[key]
          if (value && value.isTexture) value.dispose()
        })
        m.dispose()
      })
    }
  })
}

function ARModelViewer({ modelUrl, open = false, className = 'ar-model' }) {
  const mountRef = useRef(null)
  const [failed, setFailed] = useState(false)
  const openTargetRef = useRef(open ? 1 : 0)

  useEffect(() => {
    openTargetRef.current = open ? 1 : 0
  }, [open])

  useEffect(() => {
    const mount = mountRef.current
    if (!mount) return undefined

    let renderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    } catch (err) {
      setFailed(true)
      return undefined
    }

    let width = mount.clientWidth || 280
    let height = mount.clientHeight || 280

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(width, height)
    mount.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100)
    camera.position.set(0, 0.2, 5)

    scene.add(new THREE.AmbientLight(0xffffff, 1.4))
    const keyLight = new THREE.DirectionalLight(0xc4b5ff, 2.4)
    keyLight.position.set(3, 5, 4)
    scene.add(keyLight)
    const rimLight = new THREE.PointLight(0x22d3ee, 4, 12)
    rimLight.position.set(-3, -2, 2)
    scene.add(rimLight)

    const group = new THREE.Group()
    scene.add(group)

    let disposed = false
    let mixer = null
    let loadedModel = null
    let lidPivot = null
    let openProgress = 0

    // 开箱光效：箱内点光、金色光柱、上浮粒子
    const innerLight = new THREE.PointLight(0xffc95c, 0, 7)
    innerLight.position.set(0, 0.95, 0)
    group.add(innerLight)

    const beamMaterial = new THREE.MeshBasicMaterial({
      color: 0xffd36e,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    })
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.62, 2.4, 24, 1, true), beamMaterial)
    beam.position.y = 2.0
    beam.visible = false
    group.add(beam)

    const particleCount = 60
    const particlePositions = new Float32Array(particleCount * 3)
    const particleSpeeds = new Float32Array(particleCount)
    for (let i = 0; i < particleCount; i++) {
      particlePositions[i * 3] = (Math.random() - 0.5) * 1.0
      particlePositions[i * 3 + 1] = 0.35 + Math.random() * 1.6
      particlePositions[i * 3 + 2] = (Math.random() - 0.5) * 0.6
      particleSpeeds[i] = 0.35 + Math.random() * 0.55
    }
    const particleGeometry = new THREE.BufferGeometry()
    particleGeometry.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3))
    const particleMaterial = new THREE.PointsMaterial({
      color: 0xffd36e,
      size: 0.08,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
    const particles = new THREE.Points(particleGeometry, particleMaterial)
    particles.visible = false
    group.add(particles)

    function useFallback() {
      if (disposed) return
      group.add(buildCrystal())
    }

    if (modelUrl) {
      const loader = new GLTFLoader()
      loader.load(
        modelUrl,
        (gltf) => {
          if (disposed) {
            disposeObject(gltf.scene)
            return
          }
          loadedModel = gltf.scene
          const box = new THREE.Box3().setFromObject(loadedModel)
          const size = box.getSize(new THREE.Vector3())
          const center = box.getCenter(new THREE.Vector3())
          loadedModel.position.sub(center)
          const maxDim = Math.max(size.x, size.y, size.z) || 1
          loadedModel.scale.setScalar(2.4 / maxDim)
          group.add(loadedModel)

          // 找到箱盖节点，以后沿为铰链建立旋转轴，实现开盖
          const lid = loadedModel.getObjectByName('ChestLid')
          if (lid && lid.geometry) {
            lid.updateMatrix()
            lid.geometry.computeBoundingBox()
            const geoBox = lid.geometry.boundingBox
            const parentBox = new THREE.Box3()
            const corner = new THREE.Vector3()
            for (let xi = 0; xi < 2; xi++) {
              for (let yi = 0; yi < 2; yi++) {
                for (let zi = 0; zi < 2; zi++) {
                  corner
                    .set(
                      xi ? geoBox.max.x : geoBox.min.x,
                      yi ? geoBox.max.y : geoBox.min.y,
                      zi ? geoBox.max.z : geoBox.min.z
                    )
                    .applyMatrix4(lid.matrix)
                  parentBox.expandByPoint(corner)
                }
              }
            }
            const pivot = new THREE.Group()
            pivot.position.set(
              (parentBox.min.x + parentBox.max.x) / 2,
              parentBox.min.y,
              parentBox.min.z
            )
            lid.parent.add(pivot)
            lid.position.sub(pivot.position)
            pivot.add(lid)
            lidPivot = pivot
          }

          if (gltf.animations && gltf.animations.length > 0) {
            mixer = new THREE.AnimationMixer(loadedModel)
            gltf.animations.forEach((clip) => mixer.clipAction(clip).play())
          }
        },
        undefined,
        () => useFallback()
      )
    } else {
      useFallback()
    }

    let lastTime = performance.now()
    let raf = 0
    const animate = () => {
      raf = requestAnimationFrame(animate)
      const now = performance.now()
      const delta = Math.min((now - lastTime) / 1000, 0.05)
      lastTime = now
      const t = now / 1000

      // 开箱进度平滑逼近目标值
      openProgress += (openTargetRef.current - openProgress) * Math.min(1, delta * 6)
      const eased = 1 - Math.pow(1 - openProgress, 3)

      if (lidPivot) lidPivot.rotation.x = -1.95 * eased
      beamMaterial.opacity = 0.34 * eased
      innerLight.intensity = 5 * eased
      particleMaterial.opacity = 0.9 * eased
      beam.visible = openProgress > 0.01
      particles.visible = openProgress > 0.01

      if (openProgress > 0.01) {
        const arr = particleGeometry.attributes.position.array
        for (let i = 0; i < particleCount; i++) {
          const iy = i * 3 + 1
          arr[iy] += delta * particleSpeeds[i]
          if (arr[iy] > 2.3) {
            arr[iy] = 0.35 + Math.random() * 0.3
            arr[i * 3] = (Math.random() - 0.5) * 1.0
            arr[i * 3 + 2] = (Math.random() - 0.5) * 0.6
          }
        }
        particleGeometry.attributes.position.needsUpdate = true
      }

      // 宝箱保持正面朝向，仅保留开盖旋转；没有箱盖的模型（如水晶）继续缓慢自转
      if (!lidPivot) group.rotation.y += delta * 0.75
      group.position.y = Math.sin(t * 1.6) * 0.12
      if (mixer) mixer.update(delta)
      renderer.render(scene, camera)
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
      disposed = true
      cancelAnimationFrame(raf)
      observer.disconnect()
      if (loadedModel) disposeObject(loadedModel)
      disposeObject(group)
      renderer.dispose()
      if (renderer.domElement.parentNode) {
        renderer.domElement.parentNode.removeChild(renderer.domElement)
      }
    }
  }, [modelUrl])

  if (failed) return null
  return <div ref={mountRef} className={className} aria-hidden="true" />
}

export default ARModelViewer
