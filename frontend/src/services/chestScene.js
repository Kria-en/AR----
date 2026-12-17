// 可复用的 3D 宝箱场景：供普通叠加模式与 WebXR 模式共用。
// 只负责场景内容与动画，不包含 renderer / 相机 / 尺寸管理。
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

const BUILTIN_CHEST_PATH = '/models/treasure-chest.glb'

// 内置宝箱路径（含留空）统一走程序化模型，避免使用粗糙的旧 GLB
function isBuiltinChest(modelUrl) {
  if (!modelUrl) return true
  try {
    return new URL(String(modelUrl), 'https://local.invalid').pathname === BUILTIN_CHEST_PATH
  } catch (err) {
    return String(modelUrl) === BUILTIN_CHEST_PATH
  }
}

// 程序化宝箱：圆角木质箱体 + 金色包边 + 锁扣，箱盖可绕后缘开启
function buildProceduralChest() {
  const root = new THREE.Group()
  const wood = new THREE.MeshStandardMaterial({
    color: 0x5a3016,
    roughness: 0.72,
    metalness: 0.05
  })
  const woodDark = new THREE.MeshStandardMaterial({
    color: 0x43230f,
    roughness: 0.76,
    metalness: 0.05
  })
  const gold = new THREE.MeshStandardMaterial({
    color: 0xefc06a,
    roughness: 0.22,
    metalness: 0.85,
    emissive: 0x4a3208,
    emissiveIntensity: 0.45
  })
  const velvet = new THREE.MeshStandardMaterial({
    color: 0x2a1408,
    roughness: 0.95,
    metalness: 0
  })

  const body = new THREE.Mesh(new RoundedBoxGeometry(2.2, 0.95, 1.5, 5, 0.07), wood)
  body.position.y = 0.5
  root.add(body)

  const cloth = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.04, 1.24), velvet)
  cloth.position.y = 1.0
  root.add(cloth)

  // 金属包角
  ;[
    [-0.98, -0.62],
    [-0.98, 0.62],
    [0.98, -0.62],
    [0.98, 0.62]
  ].forEach(([x, z]) => {
    const foot = new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.16, 0.16, 2, 0.03), gold)
    foot.position.set(x, 0.08, z)
    root.add(foot)
  })

  // 竖向金属条
  ;[-0.68, 0.68].forEach((x) => {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.98, 1.57), gold)
    strap.position.set(x, 0.5, 0)
    root.add(strap)
  })

  // 箱口金属沿
  const rim = new THREE.Mesh(new THREE.BoxGeometry(2.24, 0.06, 1.54), gold)
  rim.position.y = 0.985
  root.add(rim)

  // 箱盖：铰链在箱体后缘，半圆拱形盖更有宝箱感
  const lid = new THREE.Group()
  lid.position.set(0, 1.0, -0.75)
  root.add(lid)

  const lidBoard = new THREE.Mesh(new RoundedBoxGeometry(2.2, 0.12, 1.5, 4, 0.05), woodDark)
  lidBoard.position.set(0, 0.06, 0.75)
  lid.add(lidBoard)

  // 半圆柱拱顶：轴向沿箱宽，局部 z 拉伸到箱深
  const archGeo = new THREE.CylinderGeometry(0.5, 0.5, 2.2, 36, 1, false, 0, Math.PI)
  const arch = new THREE.Mesh(archGeo, woodDark)
  arch.rotation.z = Math.PI / 2
  arch.scale.set(1, 1, 1.5)
  arch.position.set(0, 0.12, 0.75)
  lid.add(arch)

  // 拱顶金属箍
  ;[-0.68, 0.68].forEach((x) => {
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.52, 0.52, 0.09, 36, 1, false, 0, Math.PI),
      gold
    )
    band.rotation.z = Math.PI / 2
    band.scale.set(1, 1, 1.5)
    band.position.set(x, 0.12, 0.75)
    lid.add(band)
  })

  // 锁扣与锁孔
  const lock = new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.3, 0.1, 3, 0.04), gold)
  lock.position.set(0, 0.1, 1.5)
  lid.add(lock)

  const keyhole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.045, 0.04, 16),
    new THREE.MeshStandardMaterial({ color: 0x2a1a06, roughness: 0.9 })
  )
  keyhole.rotation.x = Math.PI / 2
  keyhole.position.set(0, 0.11, 1.56)
  lid.add(keyhole)

  return { root, lid: lid }
}


// 程序化内置模型：发光水晶 + 双环
function buildCrystal() {
  const group = new THREE.Group()

  const gem = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1, 0),
    new THREE.MeshStandardMaterial({
      color: 0xd9a441,
      emissive: 0x6b4712,
      emissiveIntensity: 0.6,
      metalness: 0.7,
      roughness: 0.18,
      flatShading: true
    })
  )
  gem.scale.set(0.95, 1.15, 0.95)
  group.add(gem)

  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xffd36e,
    emissive: 0x7a5310,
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

export function disposeObject(root) {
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

/**
 * 创建宝箱场景。
 * @param {{ modelUrl?: string, quality?: 'high'|'low' }} options
 * @returns {{ scene: THREE.Scene, setOpenProgress: (v:number|boolean)=>void, tick: (delta:number, time?:number)=>void, dispose: ()=>void }}
 */
export function createChestScene({ modelUrl, quality = 'high' } = {}) {
  const low = quality === 'low'
  const scene = new THREE.Scene()

  // 灯光取自项目母题色（暖白 + 黄铜），避免紫/青冷光把木质箱体照成塑料粉色
  scene.add(new THREE.AmbientLight(0xfff2df, 1.2))
  const keyLight = new THREE.DirectionalLight(0xffe6bd, 2.6)
  keyLight.position.set(3, 5, 4)
  scene.add(keyLight)
  const rimLight = new THREE.PointLight(0xffb454, 2.8, 12)
  rimLight.position.set(-3, -2, 2)
  scene.add(rimLight)

  const group = new THREE.Group()
  scene.add(group)

  let disposed = false
  let mixer = null
  let loadedModel = null
  let lidPivot = null
  let openProgress = 0
  let openTarget = 0

  // 开箱光效：箱内点光、金色光柱、上浮粒子（流畅模式关闭光柱与粒子）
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
  if (!low) group.add(beam)

  const particleCount = low ? 0 : 60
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
  if (!low) group.add(particles)

  function useFallback() {
    if (disposed) return
    group.add(buildCrystal())
  }

  if (isBuiltinChest(modelUrl)) {
    const chest = buildProceduralChest()
    lidPivot = chest.lid
    group.add(chest.root)
  } else if (modelUrl) {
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
  }

  function setOpenProgress(value) {
    openTarget = value === true ? 1 : value === false ? 0 : Math.min(1, Math.max(0, Number(value) || 0))
  }

  function tick(delta, time = performance.now() / 1000) {
    if (disposed) return
    // 开箱进度平滑逼近目标值
    openProgress += (openTarget - openProgress) * Math.min(1, delta * 6)
    const eased = 1 - Math.pow(1 - openProgress, 3)

    if (lidPivot) lidPivot.rotation.x = -1.95 * eased
    beamMaterial.opacity = 0.34 * eased
    innerLight.intensity = 5 * eased
    particleMaterial.opacity = 0.9 * eased
    beam.visible = !low && openProgress > 0.01
    particles.visible = !low && openProgress > 0.01

    if (!low && openProgress > 0.01) {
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
    group.position.y = Math.sin(time * 1.6) * 0.12
    if (mixer) mixer.update(delta)
  }

  function dispose() {
    disposed = true
    if (loadedModel) disposeObject(loadedModel)
    disposeObject(group)
  }

  return { scene, group, setOpenProgress, tick, dispose }
}
