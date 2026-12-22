// ── The side panel: the Zod app, in the panel ───────────────────────────────────────────────────────────────────────────────────────
// The panel does not draw a chat of its own: it finds the Zod app on this computer (shared.js: the saved address, then ports 8790 to 8799) and
// shows the app's own page in a frame, narrow (?panel=1). So it is always the same Zod as the desktop window: the same chat, model, vaults,
// routines and settings, and every app update reaches it with no extension update. The browser control (background.js) stays in the extension.
// When the app is not running the panel says so and keeps looking, and comes back by itself.
import { DESKTOP_URL, findApp, settings } from './shared.js'

const $ = (id) => document.getElementById(id)
const frame = $('app')
const down = $('down')
let shownAt = '' // the address the frame shows now
let timer = 0

function offline(message) {
  frame.hidden = true
  down.hidden = false
  $('downMsg').textContent = message
  $('retry').hidden = false
  $('install').hidden = false
  $('install').href = DESKTOP_URL
  shownAt = ''
}

async function look() {
  clearTimeout(timer)
  const { address } = await settings()
  const app = await findApp(address)
  if (!app) {
    offline('Zod is not running on this computer. Open the desktop app and this panel connects by itself.')
    timer = setTimeout(look, 3000)
    return
  }
  if (app.hello?.app === 'zod-bridge') {
    // no Zod app, only the standalone bridge: the browser is driven by whichever agent the person connected to it (no chat to show here)
    offline(
      'Connected to the Zod Browser bridge. Your agent (Claude Code or any MCP client) drives this browser; open the Zod app for the chat.',
    )
    $('retry').hidden = true
    timer = setTimeout(look, 5000)
    return
  }
  if (app.address !== shownAt) {
    // the app only loads in a frame for a key it hands to extensions (a website's frame of it is refused)
    const key = await fetch(`${app.address}/api/browser/frame`, { cache: 'no-store' })
      .then((r) => r.json())
      .catch(() => null)
    if (!key?.token) {
      offline('Zod answered but would not open in the panel. Update the Zod app.')
      timer = setTimeout(look, 5000)
      return
    }
    shownAt = app.address
    frame.src = `${app.address}/?panel=1&zod_win=${encodeURIComponent(key.token)}`
  }
  down.hidden = true
  frame.hidden = false
  // keep watching: the app may be closed, or start again on another port
  timer = setTimeout(look, 10000)
}

$('retry').addEventListener('click', () => {
  $('downMsg').textContent = 'Looking for Zod…'
  $('retry').hidden = true
  void look()
})
chrome.storage.onChanged.addListener((changes) => {
  if (changes.address) void look()
})
// what the person is looking at goes to the app in the panel with each change of tab or page (the app sends it to the model with the next message)
async function tell() {
  if (frame.hidden || !shownAt) return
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
  if (r?.result) frame.contentWindow?.postMessage({ type: 'zod-page', ...r.result }, shownAt)
}
chrome.tabs.onActivated.addListener(() => void tell())
chrome.tabs.onUpdated.addListener((_id, info) => info.status === 'complete' && void tell())
frame.addEventListener('load', () => void tell())
const watch = setInterval(() => void tell(), 5000)
addEventListener('pagehide', () => clearInterval(watch))
// the background tells the page tabs the panel is open (their "Zod" tab points at it)
chrome.runtime.connect({ name: 'zod-panel' }).onDisconnect.addListener(() => {})
void look()
