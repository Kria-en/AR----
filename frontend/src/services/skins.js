// 界面皮肤的启用状态：写入 <html data-skin="…">，具体配色在 styles/skins.css 中定义。
// 同时缓存到 localStorage，刷新页面时可在请求用户信息之前先把皮肤铺上，避免闪一下默认皮肤。
const STORAGE_KEY = 'active_skin_v1'
export const DEFAULT_SKIN = 'default'

export function readCachedSkin() {
  try {
    return localStorage.getItem(STORAGE_KEY) || DEFAULT_SKIN
  } catch (err) {
    return DEFAULT_SKIN
  }
}

export function applySkin(id) {
  const value = id || DEFAULT_SKIN
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.skin = value
  }
  try {
    localStorage.setItem(STORAGE_KEY, value)
  } catch (err) {
    // 隐私模式下写入失败不影响本次生效
  }
  return value
}
