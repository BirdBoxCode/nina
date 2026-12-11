// Canvas thumbnails for the zoom-out page transition (components/PageTransition.tsx).
// Opens each page on the canvas map (lib/canvasMap.ts) in the installed Chrome (headless,
// throwaway profile), waits for it to settle in real time, and saves a small WebP to
// public/images/canvas/<name>.webp. Re-run whenever the pages change noticeably.
//
//   node scripts/canvas-shots.mjs [base-url]      (default http://localhost:3000)
//
// Needs: Node 22+ (built-in WebSocket), Google Chrome, cwebp (brew install webp).
// No npm dependencies.
import { spawn, execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = process.argv[2] ?? 'http://localhost:3000'
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'images', 'canvas')
const PORT = 9333
const SETTLE_MS = 7000 // intro + entrance animations + images

// name → path. Keep in step with CANVAS_MAP in lib/canvasMap.ts.
const PAGES = {
  home: '/',
  walls: '/walls',
  paintings: '/paintings',
  illustration: '/illustration',
  installations: '/installations',
  'stage-design': '/stage-design',
  workshops: '/workshops',
  'bio-contact': '/bio-contact',
  shop: '/shop',
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const tmp = mkdtempSync(join(tmpdir(), 'canvas-shots-'))
mkdirSync(OUT, { recursive: true })

const chrome = spawn(CHROME, [
  '--headless=new', '--hide-scrollbars', '--no-first-run', '--mute-audio',
  `--user-data-dir=${join(tmp, 'profile')}`, `--remote-debugging-port=${PORT}`,
  '--window-size=1440,900', 'about:blank',
], { stdio: 'ignore' })

try {
  let targets
  for (let i = 0; i < 50 && !targets; i++) {
    await sleep(200)
    targets = await fetch(`http://127.0.0.1:${PORT}/json`).then((r) => r.json()).catch(() => null)
  }
  const page = targets.find((t) => t.type === 'page')
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((r) => ws.addEventListener('open', r, { once: true }))
  let id = 0
  const pending = new Map()
  ws.addEventListener('message', (e) => {
    const msg = JSON.parse(e.data)
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg)
      pending.delete(msg.id)
    }
  })
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      const n = ++id
      pending.set(n, resolve)
      ws.send(JSON.stringify({ id: n, method, params }))
    })

  await send('Page.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })

  for (const [name, path] of Object.entries(PAGES)) {
    process.stdout.write(`→ ${name} (${path}) `)
    await send('Page.navigate', { url: BASE + path })
    await sleep(SETTLE_MS)
    // Hide Next's dev badge; load any lazy images in view.
    await send('Runtime.evaluate', {
      expression: `document.querySelectorAll('nextjs-portal').forEach(n => n.style.display = 'none');
        document.querySelectorAll('img[loading=lazy]').forEach(i => i.loading = 'eager'); true`,
    })
    await sleep(800)
    const shot = await send('Page.captureScreenshot', { format: 'png' })
    const png = join(tmp, `${name}.png`)
    writeFileSync(png, Buffer.from(shot.result.data, 'base64'))
    execFileSync('cwebp', ['-quiet', '-q', '72', '-resize', '720', '450', png, '-o', join(OUT, `${name}.webp`)])
    console.log('✓')
  }
  ws.close()
  console.log(`Saved to ${OUT}`)
} finally {
  chrome.kill()
  await sleep(300)
  rmSync(tmp, { recursive: true, force: true })
}
