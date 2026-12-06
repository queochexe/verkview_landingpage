// Headless-Chrome CDP screenshot pipeline for landing-page captures.
// Seeds auth via addScriptToEvaluateOnNewDocument, drives views, saves 2x PNGs.
import WebSocket from 'ws'
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const OUT = path.dirname(new URL(import.meta.url).pathname)
const PROFILE = path.join(OUT, 'chrome-profile')
const PORT = 9333
const APP = 'http://localhost:5173'

const TOKENS = JSON.parse(fs.readFileSync(path.join(OUT, 'tokens.json'), 'utf8'))

fs.rmSync(PROFILE, { recursive: true, force: true })
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
  '--no-first-run', '--hide-scrollbars', '--window-size=1600,1000', 'about:blank'
], { stdio: 'ignore' })
process.on('exit', () => chrome.kill())
await new Promise(r => setTimeout(r, 2500))

const { webSocketDebuggerUrl } = await fetch(`http://localhost:${PORT}/json/version`).then(r => r.json())
const ws = new WebSocket(webSocketDebuggerUrl, { maxPayload: 512 * 1024 * 1024 })
await new Promise(r => ws.on('open', r))

let msgId = 0
const pending = new Map()
ws.on('message', (data) => {
  const m = JSON.parse(data)
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) }
})
function send(method, params = {}, sessionId) {
  const id = ++msgId
  return new Promise((resolve, reject) => {
    pending.set(id, (m) => m.error ? reject(new Error(`${method}: ${JSON.stringify(m.error)}`)) : resolve(m.result))
    ws.send(JSON.stringify({ id, method, params, sessionId }))
  })
}

const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
const cdp = (method, params) => send(method, params, sessionId)

await cdp('Page.enable')
await cdp('Runtime.enable')

await cdp('Page.addScriptToEvaluateOnNewDocument', {
  source: `
    try {
      localStorage.setItem('accessToken', ${JSON.stringify(TOKENS.accessToken)});
      localStorage.setItem('refreshToken', ${JSON.stringify(TOKENS.refreshToken)});
      localStorage.setItem('verkview-onboarding-v1', JSON.stringify({ completed: true, completedAt: '2026-07-04T09:00:00.000Z' }));
      localStorage.setItem('verkview-gs-used-ai', 'true');
      localStorage.setItem('verkview-gs-completed', 'true');
      if (!localStorage.getItem('kanban-theme-preference')) localStorage.setItem('kanban-theme-preference', 'light');
    } catch (e) {}
  `
})

const sleep = (ms) => new Promise(r => setTimeout(r, ms))
async function evaluate(expr) {
  const { result, exceptionDetails } = await cdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })
  if (exceptionDetails) throw new Error('evaluate failed: ' + JSON.stringify(exceptionDetails).slice(0, 300))
  return result.value
}
async function nav(url, settle = 3500) {
  await cdp('Page.navigate', { url })
  await sleep(settle)
}
async function shot(name) {
  const { data } = await cdp('Page.captureScreenshot', { format: 'png' })
  fs.writeFileSync(path.join(OUT, name), Buffer.from(data, 'base64'))
  console.log('saved', name)
}
async function viewport(width, height, mobile = false) {
  await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile })
}
const setLS = (k, v) => evaluate(`(() => { localStorage.setItem('${k}', '${v}'); return 'ok' })()`)

const MOBILE_ONLY = process.argv.includes('--mobile-only')

// ============ DESKTOP LIGHT ============
if (!MOBILE_ONLY) {
await viewport(1760, 1000)
await setLS('kanban-theme-preference', 'light').catch(() => {})
await nav(`${APP}/board`, 4500)
await shot('board-light.png')

await setLS('kanban-calendar-view', 'month')
await nav(`${APP}/calendar`, 4000)
await shot('calendar-month-light.png')

await setLS('kanban-calendar-view', 'week')
await nav(`${APP}/calendar`, 4000)
// scroll the time grid so the working day (from ~06:45) fills the frame
await evaluate(`(() => {
  const grids = [...document.querySelectorAll('*')].filter(el => el.scrollHeight > el.clientHeight + 200 && /auto|scroll/.test(getComputedStyle(el).overflowY));
  const grid = grids.sort((a, b) => b.scrollHeight - a.scrollHeight)[0];
  if (!grid) return 'no grid';
  grid.scrollTop = (grid.scrollHeight / 24) * 6.75;
  return 'scrolled ' + grid.scrollTop;
})()`)
await sleep(800)
await shot('calendar-week-light.png')

const RUN_AI = process.argv.includes('--ai')
if (RUN_AI) {
// ============ AI FLOW ============
await nav(`${APP}/board`, 4500)
const opened = await evaluate(`(() => {
  const btn = [...document.querySelectorAll('button')].find(b => (b.getAttribute('aria-label')||'').toLowerCase().includes('ai chat'));
  if (!btn) return 'NOT FOUND';
  btn.click();
  return 'opened';
})()`)
console.log('AI panel:', opened)
await sleep(1200)

const typeAndSend = (text) => evaluate(`(() => {
  const box = document.querySelector('input[placeholder*="Ask"], textarea[placeholder*="Ask"]');
  if (!box) return 'NO INPUT';
  const proto = box.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(box, ${JSON.stringify(text)});
  box.dispatchEvent(new Event('input', { bubbles: true }));
  const form = box.closest('form');
  if (!form) return 'NO FORM';
  form.requestSubmit();
  return 'sent';
})()`)

console.log(await typeAndSend('/plan'))
await sleep(2000)
console.log(await typeAndSend('Renovate the Rossi bathroom — tiling is running, still need fixtures installation, silicone sealing and a final check with the customer'))

let acceptCount = 0
for (let i = 0; i < 35; i++) {
  await sleep(1000)
  acceptCount = await evaluate(`[...document.querySelectorAll('button')].filter(b => b.textContent.trim() === 'Accept').length`)
  if (acceptCount >= 3) break
}
console.log('accept buttons:', acceptCount)

// accept the first suggestion → mixed state on board + confirmation in chat
await evaluate(`(() => {
  const accept = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Accept');
  if (!accept) return 'none';
  accept.click();
  return 'accepted';
})()`)
await sleep(6500) // let toasts fade

// scroll the chat panel up so intro + first suggestion cards are framed
await evaluate(`(() => {
  const panels = [...document.querySelectorAll('*')].filter(el => el.scrollHeight > el.clientHeight + 50 && /auto|scroll/.test(getComputedStyle(el).overflowY));
  const panel = panels.pop();
  if (panel) panel.scrollTop = Math.max(0, panel.scrollHeight - panel.clientHeight - 620);
  return 'scrolled';
})()`)
await sleep(600)
await shot('ai-suggestions.png')
}

// ============ DARK BOARD ============
await setLS('kanban-theme-preference', 'dark')
await nav(`${APP}/board`, 4500)
await shot('board-dark.png')
await setLS('kanban-theme-preference', 'light')
}

// ============ MOBILE ============
await viewport(390, 844, true)
await nav(`${APP}/calendar`, 3500) // establish app origin (needed in --mobile-only mode)
await setLS('kanban-calendar-view', 'month')
await nav(`${APP}/calendar`, 4000)
await shot('mobile-calendar-month.png')

// mobile shows the calendar by default — reach the board via the drawer
await nav(`${APP}/board`, 4000)
console.log(await evaluate(`(() => {
  const burger = [...document.querySelectorAll('button')].find(b => b.querySelector('svg.lucide-menu, [class*="menu"]')) || document.querySelector('header button, nav button');
  if (!burger) return 'NO BURGER';
  burger.click();
  return 'burger clicked';
})()`))
await sleep(900)
console.log(await evaluate(`(() => {
  const link = [...document.querySelectorAll('a, button')].find(el => el.textContent.trim() === 'Board');
  if (!link) return 'NO BOARD LINK';
  link.click();
  return 'board clicked';
})()`))
await sleep(2500)
await shot('mobile-board.png')

console.log('ALL DONE')
chrome.kill()
process.exit(0)
