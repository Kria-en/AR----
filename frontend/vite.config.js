import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(async () => {
  const plugins = [react()]
  const buildId = process.env.BUILD_ID || Date.now().toString(36)

  // HTTPS=true npm run dev 时启用自签名证书，便于手机局域网测试摄像头/定位
  if (process.env.HTTPS === 'true') {
    try {
      const { default: basicSsl } = await import('@vitejs/plugin-basic-ssl')
      plugins.push(basicSsl())
    } catch (err) {
      console.warn('@vitejs/plugin-basic-ssl 未安装，无法启用 HTTPS')
    }
  }

  // 构建完成后把版本号写入 dist/sw.js：SW 内容随部署变化，旧的 shell/runtime 缓存会被清理
  plugins.push({
    name: 'sw-version',
    apply: 'build',
    closeBundle() {
      const file = fileURLToPath(new URL('./dist/sw.js', import.meta.url))
      if (!fs.existsSync(file)) return
      const content = fs.readFileSync(file, 'utf8')
      fs.writeFileSync(file, content.replaceAll('__SW_VERSION__', buildId))
    }
  })

  return {
    plugins,
    define: {
      // 注入构建版本：页面注册 SW 与 SW 自身缓存命名空间保持一致
      __BUILD_ID__: JSON.stringify(buildId)
    },
    server: {
      host: '0.0.0.0',
      port: 5174,
      proxy: {
        '/api': {
          target: 'http://localhost:3000',
          changeOrigin: true
        },
        '/socket.io': {
          target: 'http://localhost:3000',
          ws: true
        }
      }
    },
    // 生产构建本地验证：npm run build && npm run preview
    build: {
      // tfjs 为 AR 专用懒加载块，体积较大属预期
      chunkSizeWarningLimit: 2000,
      rollupOptions: {
        output: {
          // 把重依赖拆成稳定分块，配合路由懒加载降低首屏体积
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined
            if (id.includes('@tensorflow')) return 'tfjs'
            if (id.includes('three')) return 'three'
            if (id.includes('socket.io')) return 'socket'
            if (id.includes('qrcode.react') || id.includes('jsqr')) return 'qr'
            if (
              id.includes('react-router') ||
              id.includes('/react/') ||
              id.includes('/react-dom/') ||
              id.includes('scheduler')
            ) {
              return 'react'
            }
            // 其余依赖交给 Rollup 归入入口 chunk，避免 vendor 循环引用
            return undefined
          }
        }
      }
    },
    preview: {
      host: '0.0.0.0',
      port: 4173,
      proxy: {
        '/api': {
          target: 'http://localhost:3000',
          changeOrigin: true
        },
        '/socket.io': {
          target: 'http://localhost:3000',
          ws: true
        }
      }
    }
  }
})
