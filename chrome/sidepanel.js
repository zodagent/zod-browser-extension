// ── The side panel: Zod's own chat, in the panel ────────────────────────────────────────────────────────────────────────────────────
// The panel does not draw a chat of its own. It shows Zod's page in a frame, narrow (?panel=1), so it is always the same Zod: the same chat, model and
// settings, and every update reaches it with no extension update. Which page:
//   - the Zod desktop app, when it runs (ports 8790-8799), as it always was;
//   - otherwise the Zod web app (the PWA, WEB_APP_URL) paired with the Zod daemon. The panel pairs it by itself: it asks the daemon for a one-time code
//     (the daemon gives one only to the extension it is connected to), loads the app with it, and the app keeps the pairing. Nothing to type. A daemon
//     too old to hand out a code gets the old way: `zod-daemon pair`, and the person pastes the code.
// When nothing runs the panel says how to install the daemon and keeps looking, and comes back by itself.
import { DAEMON_DOWNLOAD_URL, WEB_APP_URL, commands } from './daemon.js'
import { findApp, settings } from './shared.js'

const PWA_ORIGIN = new URL(WEB_APP_URL).origin

const $ = (id) => document.getElementById(id)
const frame = $('app')
const down = $('down')
let shownAt = '' // what the frame shows now (the desktop app's address, or 'pwa:<daemon port>')
let frameOrigin = '' // where page context is posted: only to the page the frame shows
let pairing = false // the manual pairing step is on screen: the person is typing, leave it alone
let busy = false // a pairing is being arranged right now
let timer = 0

// what the panel offers when there is no chat to show: install the daemon (nothing runs), or open the web app (a daemon runs, the chat lives in the app)
function offline(title, message, { install = true } = {}) {
  frame.hidden = true
  down.hidden = false
  $('downTitle').textContent = title
  $('downMsg').textContent = message
  $('cmd').hidden = $('copyCmd').hidden = !install
  $('cmd').textContent = commands().install
  $('install').hidden = false
  $('install').textContent = install ? 'Download page instead' : 'Open the Zod web app'
  $('install').href = install ? DAEMON_DOWNLOAD_URL : WEB_APP_URL
  $('retry').hidden = false
  $('pair').hidden = true
  pairing = false
  shownAt = ''
}
$('copyCmd').onclick = async () => {
  try {
    await navigator.clipboard.writeText(commands().install)
    $('copyCmd').textContent = 'Copied: paste it in a terminal'
  } catch {
    $('copyCmd').textContent = 'Could not copy'
  }
  setTimeout(() => ($('copyCmd').textContent = 'Copy the line'), 2200)
}

async function look() {
  clearTimeout(timer)
  const { address } = await settings()
  const app = await findApp(address)
  if (!app) {
    offline(
      'Zod is not running',
      'Install the Zod daemon (one line in a terminal) or start it with zod-daemon start. This panel opens the chat by itself as soon as it runs.',
    )
    timer = setTimeout(look, 3000)
    return
  }
  if (app.hello?.app === 'zod-bridge') {
    // no Zod desktop app, only the daemon: the chat is the Zod web app, paired with it
    await showWebApp(app)
    timer = setTimeout(look, 5000)
    return
  }
  if (app.address !== shownAt) {
    // the app only loads in a frame for a key it hands to extensions (a website's frame of it is refused)
    const key = await fetch(`${app.address}/api/browser/frame`, { cache: 'no-store' })
      .then((r) => r.json())
      .catch(() => null)
    if (!key?.token) {
      offline('Zod would not open here', 'The Zod app answered but would not open in the panel. Update the Zod app.', { install: false })
      timer = setTimeout(look, 5000)
      return
    }
    shownAt = app.address
    frameOrigin = app.address
    frame.src = `${app.address}/?panel=1&zod_win=${encodeURIComponent(key.token)}`
  }
  down.hidden = true
  $('pair').hidden = true
  frame.hidden = false
  // keep watching: the app may be closed, or start again on another port
  timer = setTimeout(look, 10000)
}

// ── the Zod web app, paired with the daemon ──
const portOf = (app) => new URL(app.address).port
/** A one-time pairing code from what the person pasted: the bare code, or the whole link `zod-daemon open` prints (…#code=XXXX&daemon=8780). */
export function codeFrom(text) {
  const t = String(text || '').trim()
  let c = ''
  try {
    c = new URLSearchParams(new URL(t).hash.replace(/^#/, '')).get('code') || ''
  } catch {
    /* not a link: a bare code */
  }
  if (!c) c = t.replace(/^code[=:\s]*/i, '')
  return /^[A-Za-z0-9]{4,16}$/.test(c) ? c : ''
}
function loadWebApp(app, code) {
  const key = `pwa:${portOf(app)}`
  down.hidden = true
  $('pair').hidden = true
  pairing = false
  frame.hidden = false
  frameOrigin = PWA_ORIGIN
  // with a code the app pairs itself from the address (it clears it afterwards); a fresh load is forced so it runs
  if (code) {
    shownAt = key
    frame.src = 'about:blank'
    setTimeout(() => (frame.src = `${WEB_APP_URL}?panel=1#code=${encodeURIComponent(code)}&daemon=${portOf(app)}`), 80)
  } else if (shownAt !== key) {
    shownAt = key
    frame.src = `${WEB_APP_URL}?panel=1`
  }
}
/** A one-time code from the daemon for the web app, asked for with the pairing token the extension already holds. Null when the daemon is too old (or refuses). */
async function autoCode(app) {
  try {
    const t = await fetch(`${app.address}/api/browser`, { cache: 'no-store' }).then((r) => r.json())
    if (!t?.token) return null
    const r = await fetch(`${app.address}/api/browser/pair-code`, {
      method: 'POST',
      cache: 'no-store',
      headers: { authorization: `Bearer ${t.token}` },
    })
    const j = await r.json().catch(() => null)
    return j?.ok && j.code ? String(j.code) : null
  } catch {
    return null
  }
}
/** The manual way, for a daemon that cannot hand out a code by itself: run zod-daemon pair, paste what it prints. */
function askPairing(app, { old = false } = {}) {
  pairing = true
  frame.hidden = true
  down.hidden = true
  $('pair').hidden = false
  shownAt = ''
  $('pairNote').hidden = !old
  $('pairForm').onsubmit = async (e) => {
    e.preventDefault()
    const code = codeFrom($('pairCode').value)
    if (!code) {
      $('pairMsg').textContent = 'That does not look like a code. It is 8 letters and digits, like 7A5743DF.'
      return
    }
    await chrome.storage.local.set({ pwaPaired: portOf(app) })
    $('pairCode').value = ''
    $('pairMsg').textContent = ''
    loadWebApp(app, code)
  }
  $('skipPair').onclick = async () => {
    await chrome.storage.local.set({ pwaPaired: portOf(app) })
    loadWebApp(app)
  }
}
async function showWebApp(app) {
  if (pairing || busy) return // the person is on the pairing step, or one is being arranged
  const { pwaPaired } = await chrome.storage.local.get({ pwaPaired: '' })
  if (pwaPaired === portOf(app)) return loadWebApp(app)
  // not paired in this panel yet: the daemon gives a code, the app takes it
  busy = true
  try {
    frame.hidden = true
    $('pair').hidden = true
    down.hidden = false
    $('downTitle').textContent = 'Connecting the chat…'
    $('downMsg').textContent = ''
    $('cmd').hidden = $('copyCmd').hidden = $('install').hidden = $('retry').hidden = true
    const code = await autoCode(app)
    if (code) {
      await chrome.storage.local.set({ pwaPaired: portOf(app) })
      loadWebApp(app, code)
    } else askPairing(app, { old: true })
  } finally {
    busy = false
  }
}
// The web app's connection icon (in its header) asks for a fresh pairing when it finds itself unpaired: the panel forgets the old one and arranges a new one.
addEventListener('message', async (e) => {
  if (e.origin !== PWA_ORIGIN || e.source !== frame.contentWindow || e.data?.type !== 'zod-pair-again') return
  await chrome.storage.local.set({ pwaPaired: '' })
  shownAt = ''
  pairing = false
  void look()
})
$('copyPair').onclick = async () => {
  try {
    await navigator.clipboard.writeText('zod-daemon pair')
    $('copyPair').textContent = 'Copied: paste it in a terminal'
  } catch {
    $('copyPair').textContent = 'Could not copy'
  }
  setTimeout(() => ($('copyPair').textContent = 'Copy the command'), 2200)
}

$('retry').addEventListener('click', () => {
  $('downTitle').textContent = 'Looking for Zod…'
  $('retry').hidden = true
  void look()
})
chrome.storage.onChanged.addListener((changes) => {
  if (changes.address) void look()
})
// what the person is looking at goes to the app in the panel with each change of tab or page (the app sends it to the model with the next message)
async function tell() {
  if (frame.hidden || !shownAt || !frameOrigin) return
  if ((await chrome.storage.local.get({ sharePage: true })).sharePage === false) return // the person switched sharing off in the popup
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }).catch(() => [])
  if (!tab?.id || !/^https?:/.test(tab.url || '')) return
  const [r] = await chrome.scripting
    .executeScript({
      target: { tabId: tab.id },
      func: () => ({
        url: location.href,
        title: document.title,
        selection: String(getSelection() || ''),
        text: (document.body?.innerText || '').slice(0, 16000),
      }),
    })
    .catch(() => [])
  if (r?.result) frame.contentWindow?.postMessage({ type: 'zod-page', ...r.result }, frameOrigin)
}
chrome.tabs.onActivated.addListener(() => void tell())
chrome.tabs.onUpdated.addListener((_id, info) => info.status === 'complete' && void tell())
frame.addEventListener('load', () => void tell())
const watch = setInterval(() => void tell(), 5000)
addEventListener('pagehide', () => clearInterval(watch))
// the background tells the page tabs the panel is open (their "Zod" tab points at it)
chrome.runtime.connect({ name: 'zod-panel' }).onDisconnect.addListener(() => {})
void look()
