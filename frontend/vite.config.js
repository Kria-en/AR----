import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(async () => {
  const plugins = [react()]

  // HTTPS=true npm run dev 时启用自签名证书，便于手机局域网测试摄像头/定位
  if (process.env.HTTPS === 'true') {
    try {
      const { default: basicSsl } = await import('@vitejs/plugin-basic-ssl')
      plugins.push(basicSsl())
    } catch (err) {
      console.warn('@vitejs/plugin-basic-ssl 未安装，无法启用 HTTPS')
    }
  }

  return {
    plugins,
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
