// ── The hosts: every Zod app and agent bridge on this computer, connected at once ─────────────────────────────────────────────────────────
// Each host answers /api/browser/hello on its own port (the Zod app 8790-8799, an agent bridge 8780-8789). The extension connects to all
// that answer, takes commands from any of them over its own WebSocket (ws://127.0.0.1:<port>/zod-browser?token=…), and answers on the same
// socket. A host that goes away drops out; one that starts later is joined within seconds.
import { findAll } from './shared.js'

export const links = new Map() // address -> { ws, kind, connected, since }
export const state = { connected: false, error: '', last: '' }
let cfg = async () => ({})
let setBadge = () => {}
let run = () => {}
export function initHosts(deps) {
  cfg = deps.cfg
  setBadge = deps.setBadge
  run = deps.run
}
export const summary = () => {
  const list = [...links.entries()].map(([address, l]) => ({
    address,
    kind: l.kind,
    connected: l.connected,
    since: l.since,
  }))
  return { links: list, count: list.filter((l) => l.connected).length }
}
const refresh = () => {
  const { count } = summary()
  state.connected = count > 0
  setBadge(count > 0)
  try {
    chrome.action.setTitle({
      title: count ? `Zod: connected to ${count} host${count > 1 ? 's' : ''}` : 'Zod: not connected',
    })
  } catch {
    /* no title */
  }
}
const wsUrl = (address, token) =>
  `${address.replace(/^http/, 'ws').replace(/\/+$/, '')}/zod-browser?token=${encodeURIComponent(token)}`
async function tokenFor(address, c) {
  // the app hands out its token itself; a busy app can be slow, so it is asked twice before the extension gives up on that
  for (let i = 0; i < 2; i++) {
    try {
      const j = await fetch(`${address}/api/browser`, { signal: AbortSignal.timeout(4000), cache: 'no-store' }).then(
        (r) => r.json(),
      )
      if (j?.ok && j.token) return j.token
    } catch {
      /* the app did not hand one out (yet) */
    }
  }
  return c.address.replace(/\/+$/, '') === address && c.token ? c.token : '' // a token pasted by hand
}
// Does the app take this token? A plain request to the socket's address answers 401 for a wrong token and 400 (it wants an upgrade) for a right one.
// Checked before the socket is opened: a socket that is refused is an error in the extension's log on every try, and a token that is wrong stays wrong.
async function accepts(address, token) {
  try {
    const r = await fetch(wsUrl(address, token).replace(/^ws/, 'http'), {
      signal: AbortSignal.timeout(4000),
      cache: 'no-store',
    })
    return r.status !== 401
  } catch {
    return true // not reachable just now: the socket tries, as it always did
  }
}
const refused = new Map() // address -> when to try again: an app that did not take our token is left alone for a while, quietly
chrome.storage.onChanged.addListener(() => refused.clear()) // a new address or token pasted: try at once
// The app keeps this extension's folder current on every update, but Chrome only reads the folder when the extension is loaded. When the app says it
// carries a newer version than this one, reload once to pick it up (not again for the same version: a folder that is not current would loop).
const newer = (a, b) => {
  const x = String(a).split('.').map(Number),
    y = String(b).split('.').map(Number)
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0)
  return false
}
const reloadAsked = new Set()
async function reloadIfOlder(offered) {
  if (!newer(offered, chrome.runtime.getManifest().version) || reloadAsked.has(offered)) return
  reloadAsked.add(offered) // at once: a second welcome that comes while the storage is read must not ask again
  const { reloadedFor } = await chrome.storage.local.get('reloadedFor')
  if (reloadedFor === offered) return
  await chrome.storage.local.set({ reloadedFor: offered })
  chrome.runtime.reload()
}
// Who this Chrome profile is, for an agent that works in several at once: an id of its own (made once, kept in this profile's storage) and the name the
// person gave it in the popup ("Work", "Personal"). Said again to every host whenever the name changes.
async function identity() {
  const { instance, profileLabel } = await chrome.storage.local.get(['instance', 'profileLabel'])
  const id = instance || crypto.randomUUID().replace(/-/g, '').slice(0, 12)
  if (!instance) await chrome.storage.local.set({ instance: id })
  return { instance: id, label: String(profileLabel || '').trim() }
}
async function helloTo(ws) {
  const who = await identity()
  if (ws.readyState !== 1) return
  ws.send(
    JSON.stringify({
      type: 'hello',
      name: 'Chrome',
      version: chrome.runtime.getManifest().version,
      id: chrome.runtime.id,
      ...who,
    }),
  )
}
chrome.storage.onChanged.addListener((ch) => {
  if (ch.profileLabel) for (const l of links.values()) if (l.connected) void helloTo(l.ws)
})
const linking = new Set() // addresses being linked right now: two looks at once (the timer and a changed setting) must not open two sockets to one host
async function link(address, hello) {
  if (links.has(address) || linking.has(address) || (refused.get(address) || 0) > Date.now()) return
  linking.add(address)
  try {
    await linkNow(address, hello)
  } finally {
    linking.delete(address)
  }
}
async function linkNow(address, hello) {
  const c = await cfg()
  const token = await tokenFor(address, c)
  if (!token) return
  if (!(await accepts(address, token))) {
    refused.set(address, Date.now() + 30_000)
    state.error = 'Zod did not accept the pairing token. Press "Connect again", or clear the token under Advanced.'
    return
  }
  let ws
  try {
    ws = new WebSocket(wsUrl(address, token))
  } catch (e) {
    state.error = String(e.message || e)
    return
  }
  const l = { ws, kind: hello?.app === 'zod-bridge' ? 'bridge' : 'zod', connected: false, since: 0 }
  links.set(address, l)
  ws.onopen = () => {
    l.connected = true
    l.since = Date.now()
    state.error = ''
    void helloTo(ws)
    refresh()
  }
  ws.onmessage = (e) => {
    let m
    try {
      m = JSON.parse(e.data)
    } catch {
      return
    }
    if (m.cmd) void run(m, ws)
    else if (m.type === 'welcome' && m.extension) void reloadIfOlder(m.extension)
  }
  const gone = () => {
    if (links.get(address) === l) links.delete(address)
    refresh()
  }
  ws.onclose = gone
  ws.onerror = () => {
    state.error = `Could not reach ${address} (is it running?)`
    gone()
  }
}
// look at every port a host may use and connect to each one that answers; hosts that went away drop out by themselves
let looking = false
export async function connect() {
  if (looking) return
  looking = true
  try {
    const c = await cfg()
    if (c.paused) {
      for (const l of links.values()) l.ws.close()
      links.clear()
      state.error = 'Paused'
      return refresh()
    }
    const found = await findAll(c.address)
    await Promise.all(found.map((a) => link(a.address, a.hello)))
    if (!found.length && !links.size) state.error = 'Connect to the app first'
    refresh()
  } finally {
    looking = false
  }
}
// a service worker sleeps when idle: every 5 s a host that started later (a Claude Code session, the app) is joined, and every 20 s a ping keeps
// the sockets (and the worker) alive; a periodic alarm wakes the worker if it did stop
let tick = 0
const poll = setInterval(() => {
  void connect()
  if (++tick % 4) return
  for (const l of links.values()) if (l.ws.readyState === 1) l.ws.send(JSON.stringify({ type: 'ping' }))
}, 5000)
chrome.runtime.onSuspend.addListener(() => clearInterval(poll)) // Chrome is stopping the worker: the next start makes its own
chrome.alarms.create('zod-keepalive', { periodInMinutes: 0.5 })
chrome.alarms.onAlarm.addListener(() => connect())
chrome.runtime.onStartup.addListener(connect)
chrome.runtime.onInstalled.addListener(connect)
chrome.storage.onChanged.addListener((ch) => {
  if (!(ch.address || ch.token || ch.paused)) return
  for (const l of links.values()) {
    try {
      l.ws.close()
    } catch {
      /* closing */
    }
  }
  links.clear()
  void connect()
})
