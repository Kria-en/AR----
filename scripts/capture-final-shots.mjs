// 一次性投稿截图器：本机 Edge + CDP，零第三方依赖
// 用法：node scripts/capture-final-shots.mjs --out "outputs/2026-12-15_决赛投稿/效果图" [--only 01,07]
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const BASE_URL = 'https://37mnxjx7lcjyumunu87.traesite.cn'
const VIEWPORT = { width: 430, height: 932, scale: 2 }
const EDGE_PATHS = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe'
]
const MOBILE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'

const args = process.argv.slice(2)
const readArg = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}
const OUT_DIR = resolve(readArg('out', 'outputs/2026-12-15_决赛投稿/效果图'))
const ONLY = readArg('only', '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// 页面内通用工具：按文案点击按钮/链接
const CLICK_HELPER = `window.__clickText = function (text) {
  const nodes = Array.from(document.querySelectorAll('button, a, [role="button"], .tab, .map-item'))
  const hit = nodes.find((el) => (el.textContent || '').replace(/\\s+/g, '').includes(String(text).replace(/\\s+/g, '')))
  if (!hit) return false
  hit.scrollIntoView({ block: 'center' })
  hit.click()
  return true
}; true`

// 每张图的拍摄任务；action 在页面上下文执行
const JOBS = [
  {
    id: '01',
    file: '01_首页总览.png',
    path: '/',
    token: 'demo',
    prep: `localStorage.setItem('onboarding_done','1'); true`,
    wait: 4200
  },
  { id: '02', file: '02_校园地图.png', path: '/map', token: 'demo', wait: 7000 },
  {
    id: '03',
    file: '03_AR识别开箱.png',
    path: '/try',
    token: 'demo',
    steps: [
      { action: `window.__clickText('参考视角') || window.__clickText('模拟实拍')`, wait: 1200 },
      { action: `window.__clickText('送入识别')`, wait: 18000 }
    ]
  },
  { id: '04', file: '04_任务中心.png', path: '/tasks', token: 'demo', wait: 4200 },
  { id: '05', file: '05_主线剧情.png', path: '/chapters', token: 'demo', wait: 4200 },
  {
    id: '06',
    file: '06_实时竞赛.png',
    path: '/activities/6b0bdbf9b3f5c1cf3ba49125/race',
    token: 'demo',
    wait: 6000
  },
  {
    id: '07',
    file: '07_排行榜省榜.png',
    path: '/leaderboard',
    token: 'demo',
    steps: [{ action: `window.__clickText('全省')`, wait: 4000 }]
  },
  { id: '08', file: '08_积分商城与商户.png', path: '/shop', token: 'demo', wait: 4500 },
  {
    id: '09',
    file: '09_个人成就与周报.png',
    path: '/profile',
    token: 'demo',
    steps: [
      {
        action: `(function(){
          var el=[].slice.call(document.querySelectorAll('h3,.card-title,span,div')).filter(function(e){
            return (e.textContent||'').replace(/\\s+/g,'').indexOf('我的成就')===0
          }).pop();
          if(!el) return 'notfound';
          el.scrollIntoView({block:'start'});
          var box=el.getBoundingClientRect();
          var node=el.parentElement;
          while(node){ node.scrollTop = node.scrollTop + box.top - 60; node=node.parentElement }
          return 'scrolled';
        })()`,
        wait: 2600
      }
    ]
  },
  {
    id: '10',
    file: '10_运营后台.png',
    path: '/admin',
    token: 'admin',
    steps: [
      { action: `window.__clickText('数据看板')`, wait: 4500 },
      {
        action: `(function(){
          var box=[].slice.call(document.querySelectorAll('.switch')).filter(function(el){
            return (el.textContent||'').indexOf('全部校区')>=0
          })[0];
          if(!box) return 'notfound';
          var input=box.querySelector('input');
          if(input){ input.click(); return 'clicked-input' }
          box.click();
          return 'clicked-label';
        })()`,
        wait: 6000
      }
    ]
  },
  // 备选：AI 向导数字人 / 江农第一站路线（按需替换上面任意一张）
  {
    id: '11',
    file: '11_AI向导数字人.png',
    path: '/map',
    token: 'demo',
    steps: [
      { wait: 7000 },
      {
        action: `document.querySelector('.map-item').click(); true`,
        wait: 1600
      },
      { action: `document.querySelector('.qq-reject').click(); true`, wait: 3500 }
    ]
  },
  { id: '12', file: '12_江农第一站路线.png', path: '/journey', token: 'demo', wait: 4500 },
  { id: '13', file: '13_活动中心.png', path: '/activities', token: 'demo', wait: 5000 }
]

async function login(username, password) {
  let lastError = null
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const res = await fetch(`${BASE_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      })
      const data = await res.json()
      if (data.token) return data.token
      lastError = new Error(`登录失败 ${username}: ${data.error || res.status}`)
    } catch (err) {
      lastError = new Error(`登录失败 ${username}: ${err.message}`)
    }
    await sleep(1500)
  }
  throw lastError
}

class CDP {
  constructor(ws) {
    this.ws = ws
    this.seq = 0
    this.pending = new Map()
    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data)
      const task = this.pending.get(msg.id)
      if (!task) return
      this.pending.delete(msg.id)
      msg.error ? task.reject(new Error(msg.error.message)) : task.resolve(msg.result)
    }
  }

  send(method, params = {}) {
    const id = ++this.seq
    this.ws.send(JSON.stringify({ id, method, params }))
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      setTimeout(() => {
        if (this.pending.delete(id)) reject(new Error(`CDP 超时: ${method}`))
      }, 30000)
    })
  }

  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true
    })
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.text || '页面脚本执行失败')
    }
    return result.result ? result.result.value : undefined
  }
}

function findEdge() {
  return EDGE_PATHS.find((p) => existsSync(p))
}

async function connect() {
  const edgePath = findEdge()
  if (!edgePath) throw new Error('未找到本机 Edge 可执行文件')
  const port = 9411
  const profileDir = join(tmpdir(), `edge-final-shots-${Date.now()}`)
  const child = spawn(
    edgePath,
    [
      '--headless=new',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profileDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      '--hide-scrollbars',
      '--disable-features=Translate,MediaRouter',
      `--window-size=${VIEWPORT.width},${VIEWPORT.height}`,
      'about:blank'
    ],
    { stdio: 'ignore', detached: false }
  )

  let wsUrl = ''
  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`)
      const targets = await res.json()
      const page = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl)
      if (page) {
        wsUrl = page.webSocketDebuggerUrl
        break
      }
    } catch (err) {
      // 端口未就绪，继续等待
    }
    await sleep(300)
  }
  if (!wsUrl) throw new Error('Edge 调试端口未就绪')

  const ws = new WebSocket(wsUrl)
  await new Promise((res, rej) => {
    ws.onopen = res
    ws.onerror = rej
  })
  return { client: new CDP(ws), child, profileDir }
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true })
  const tokens = {
    demo: await login('demo', 'demo123'),
    admin: await login('admin', 'Zxw@070413')
  }

  const { client, child, profileDir } = await connect()
  await client.send('Page.enable')
  await client.send('Runtime.enable')
  await client.send('Emulation.setDeviceMetricsOverride', {
    width: VIEWPORT.width,
    height: VIEWPORT.height,
    deviceScaleFactor: VIEWPORT.scale,
    mobile: true,
    screenWidth: VIEWPORT.width,
    screenHeight: VIEWPORT.height
  })
  await client.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
  await client.send('Network.setUserAgentOverride', { userAgent: MOBILE_UA })

  // 先落到站点根，写入登录态
  await client.send('Page.navigate', { url: `${BASE_URL}/` })
  await sleep(3000)

  const results = []
  try {
    for (const job of JOBS) {
      if (ONLY.length && !ONLY.includes(job.id)) continue
      const prefix = `[${job.id}] ${job.file}`
      try {
        await client.evaluate(`localStorage.setItem('token','${tokens[job.token]}'); true`)
        if (job.prep) await client.evaluate(job.prep)
        await client.evaluate(CLICK_HELPER)
        await client.send('Page.navigate', { url: `${BASE_URL}${job.path}` })
        await sleep(job.wait || 3500)
        await client.evaluate(CLICK_HELPER)
        if (job.steps) {
          for (const step of job.steps) {
            if (step.action) {
              const returned = await client.evaluate(step.action)
              if (returned !== undefined) console.log(`     ${job.id} action -> ${returned}`)
            }
            if (step.wait) await sleep(step.wait)
          }
        }
        const shot = await client.send('Page.captureScreenshot', { format: 'png', fromSurface: true })
        const file = join(OUT_DIR, job.file)
        writeFileSync(file, Buffer.from(shot.data, 'base64'))
        const phase = await client.evaluate('location.pathname')
        results.push(`OK   ${prefix} <- ${phase}`)
        console.log(`OK   ${prefix}`)
      } catch (err) {
        results.push(`FAIL ${prefix}: ${err.message}`)
        console.log(`FAIL ${prefix}: ${err.message}`)
      }
    }
  } finally {
    try {
      await client.send('Browser.close')
    } catch (err) {
      // 忽略关闭异常
    }
    child.kill()
    await sleep(600)
    try {
      rmSync(profileDir, { recursive: true, force: true })
    } catch (err) {
      // 临时目录残留不影响结果
    }
  }

  console.log('\n===== 汇总 =====')
  results.forEach((line) => console.log(line))
}

main().catch((err) => {
  console.error('截图失败:', err.message)
  process.exit(1)
})
