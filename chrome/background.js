// ── Zod Browser: the extension's background ─────────────────────────────────────────────────────────────────────────────────────────────
// Keeps a WebSocket open to Zod on this computer (ws://127.0.0.1:<port>/zod-browser?token=…) and does what the agent asks in your tabs:
// list, open, navigate, read a page as text plus a numbered list of what can be clicked, find text, click, hover, type, fill a form, choose,
// press keys, scroll, wait for something to appear, run a snippet of JavaScript, take a picture. After every action it also says what the page looks
// like now (the address, the text on screen, what can be clicked), so the agent never acts blind. What runs inside the page is in page.js.
// Nothing leaves this computer. Pause it from the popup at any time.
import './logo.js'
import { connect, initHosts, links, state, summary } from './hosts.js'
import { findApp, settings } from './shared.js'
import { offsetFor, shootTab } from './window-shot.js'
import * as cdp from './cdp.js'

const cfg = () => settings()
// the toolbar icon is the logo, moving as the app's does: green while Zod is connected, red when not (no badge, no dot)
globalThis.requestAnimationFrame ||= (cb) => setTimeout(() => cb(performance.now()), 33) // a service worker has none: the logo's motion asks for one
let iconOk = false,
  iconPts = null
function drawIcon(outerPts, innerPts) {
  try {
    const M = globalThis.__zodMark,
      images = {},
      d = M.markPathD(outerPts, innerPts)
    for (const size of [16, 32]) {
      const g = new OffscreenCanvas(size, size).getContext('2d'),
        k = size / 360
      g.setTransform(k, 0, 0, k, (size - 320 * k) / 2 - 96 * k, -76 * k)
      g.fillStyle = iconOk ? '#22c55e' : '#ef4444'
      g.fill(new Path2D(d), 'evenodd')
      images[size] = g.getImageData(0, 0, size, size)
    }
    chrome.action.setIcon({ imageData: images })
  } catch {
    /* the toolbar keeps the icon it has */
  }
}
try {
  globalThis.__zodMark.runMarkLoop(({ outerPts, innerPts }) => {
    iconPts = { outerPts, innerPts }
    drawIcon(outerPts, innerPts)
  })
} catch {
  /* no logo motion: the icon stays as in the manifest */
}
const setBadge = (on) => {
  iconOk = !!on
  try {
    chrome.action.setBadgeText({ text: '' })
  } catch {
    /* no badge to clear */
  }
  if (iconPts) drawIcon(iconPts.outerPts, iconPts.innerPts)
}

initHosts({ cfg, setBadge, run: (m, ws) => run(m, ws) })
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (!m) return
  if (m.type === 'state') {
    reply({ ...state, ...summary() })
    return
  }
  if (m.type === 'open-panel') {
    // called straight away (nothing awaited), so the click that asked still counts as the person's own
    if (!chrome.sidePanel?.open) {
      reply({
        ok: false,
        error: 'this Chrome has no side panel for the extension (reload the extension; Chrome 114 or newer)',
      })
      return
    }
    const tabId = sender?.tab?.id,
      winId = sender?.tab?.windowId
    chrome.sidePanel
      .open(tabId != null ? { tabId } : { windowId: winId })
      .then(() => {
        chrome.storage.local.set({ lastPanel: 'opened' })
        reply({ ok: true })
      })
      .catch((e) => {
        chrome.storage.local.set({ lastPanel: String(e?.message || e) })
        reply({ ok: false, error: String(e?.message || e) })
      })
    return true
  }
  if (m.type === 'pair') {
    // "connect again": drop every link and look afresh
    for (const l of links.values()) l.ws.close()
    links.clear()
    void connect().then(() => reply({ ok: links.size > 0, ...summary() }))
    return true
  }
  if (m.type === 'find') {
    settings()
      .then((c) => findApp(c.address))
      .then((a) => reply(a ? { ok: true, ...a.hello, address: a.address } : { ok: false }))
    return true
  }
})
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'zod-panel') return
  // the side panel opened: every tab hears it (only the Zod app's page reacts)
  chrome.tabs
    .query({})
    .then((tabs) => tabs.forEach((t) => tellTab(t.id, { type: 'zod-panel-open' })))
    .catch(() => {})
})
void connect()

// ── commands ──
// what the agent is doing, in words a person reads in the page's ticker
const describe = (cmd, a) =>
  ({
    open:
      'opening ' +
      String(a.url || 'a page')
        .replace(/^https?:\/\//, '')
        .slice(0, 40),
    navigate: a.action
      ? `going ${a.action}`
      : 'going to ' +
        String(a.url || '')
          .replace(/^https?:\/\//, '')
          .slice(0, 40),
    click: 'clicking…',
    hover: 'pointing…',
    type: a.text && /^\s*file:/.test(String(a.text)) ? 'adding a file…' : 'typing…',
    fill: 'filling in a form…',
    select: 'choosing an option…',
    press: `pressing ${a.key || 'a key'}`,
    scroll: `scrolling ${a.direction || 'down'}`,
    snapshot: 'reading the page…',
    ultra_snapshot: 'reading the page…',
    ultra_act: `acting on the page (${a.action?.kind || ''})…`,
    find: `looking for “${String(a.query || '').slice(0, 30)}”`,
    screenshot: 'taking a picture…',
    eval: 'running a script…',
    waitfor: 'waiting for the page…',
    wait: 'waiting…',
    tabs: 'listing your tabs…',
    close: 'closing a tab',
    activate: 'switching to a tab',
    tabop: 'managing a tab',
    windows: 'managing windows',
    groups: 'grouping tabs',
    bookmarks: 'using your bookmarks',
    history: 'looking through your history',
    downloads: 'managing downloads',
    recent: 'checking recently closed',
  })[cmd] || `${cmd}…`
const tellTab = (tabId, msg) => {
  if (tabId != null) chrome.tabs.sendMessage(tabId, msg).catch(() => {})
}
async function run(m, ws) {
  let out
  const sess = sessionFor(ws, m.agent)
  const at = m.args && m.args.tabId != null ? m.args.tabId : sess.tab
  tellTab(at, { type: 'zod-activity', text: describe(m.cmd, m.args || {}) })
  try {
    out = { id: m.id, ok: true, result: await handle(m.cmd, m.args || {}, sess) }
  } catch (e) {
    out = { id: m.id, ok: false, error: String(e?.message || e) }
  }
  try {
    ws.send(JSON.stringify(out))
  } catch {
    /* disconnected */
  }
  tellTab(sess.tab != null ? sess.tab : at, {
    type: 'zod-idle',
    text: out.ok ? 'done' : `could not: ${String(out.error || '').slice(0, 60)}`,
  })
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
// ── One session per agent ───────────────────────────────────────────────────────────────────────────────────────────────────────
// Every agent that drives this browser (the Zod app, each agent session the daemon serves, ...) is its own agent id, and gets a session of its own: its
// current tab and its own browser window. The window is opened without taking the focus, and the agent's tabs live in it, so several agents work
// in the same browser at once without taking each other's tabs, and without moving what the person is looking at.
const live = new Set()
const sessionsOf = new WeakMap() // connection -> Map(agent id -> session)
function sessionFor(ws, agent) {
  let m = sessionsOf.get(ws)
  if (!m) sessionsOf.set(ws, (m = new Map()))
  const key = String(agent || '')
  let s = m.get(key)
  if (!s) {
    s = { tab: null, win: null, tabs: new Set(), at: 0 }
    m.set(key, s)
    live.add(s)
  }
  s.at = Date.now()
  return s
}
// An agent that has not asked for anything in a while gives its window back: a chat that is over must not leave a window behind. Only a window
// that holds nothing but the agent's own pages is closed (a person who dragged a tab of theirs into it keeps it).
const IDLE_MS = 20 * 60_000 // (a stored idleMs, set by the tests, replaces it)
async function closeIdleWindows() {
  const idle = (await chrome.storage.local.get('idleMs')).idleMs || IDLE_MS
  for (const s of live) {
    if (s.win == null || Date.now() - s.at < idle) continue
    const win = s.win
    try {
      const w = await chrome.windows.get(win, { populate: true })
      if ((w.tabs || []).every((t) => s.tabs.has(t.id))) await chrome.windows.remove(win)
    } catch {
      /* already gone */
    }
    s.win = null
    s.tab = null
    s.tabs.clear()
  }
}
chrome.alarms.onAlarm.addListener(() => void closeIdleWindows())
async function activeTab() {
  // Only an ordinary browser window: an installed app (the Zod PWA, a web app) or a popup is somebody's own window, never the agent's to drive.
  const wins = await chrome.windows.getAll({ windowTypes: ['normal'] })
  const ok = new Set(wins.map((w) => w.id))
  const [last] = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
  if (last && ok.has(last.windowId)) return last
  const tabs = (await chrome.tabs.query({ active: true })).filter((t) => ok.has(t.windowId))
  const t = tabs.find((x) => wins.find((w) => w.id === x.windowId)?.focused) || tabs[0]
  if (!t) throw new Error('no browser tab is open')
  return t
}
async function tabOf(a, s) {
  return a.tabId != null
    ? chrome.tabs.get(a.tabId)
    : s.tab != null
      ? chrome.tabs.get(s.tab).catch(activeTab)
      : activeTab()
}
chrome.tabs.onRemoved.addListener((id) => {
  for (const s of live) if (s.tab === id) s.tab = null
})
chrome.windows.onRemoved.addListener((id) => {
  for (const s of live) if (s.win === id) s.win = null
})
/** A new page in the agent's own window (made on the first use, without the focus), or in the person's window when `foreground` is asked. */
async function openTab(s, url, foreground) {
  if (foreground) return chrome.tabs.create({ url, active: true })
  if (s.win != null) await chrome.windows.get(s.win).catch(() => (s.win = null))
  if (s.win == null) {
    const w = await chrome.windows.create({ url, focused: false, state: 'normal', width: 1280, height: 860 })
    s.win = w.id
    s.tabs.add(w.tabs[0].id)
    return w.tabs[0]
  }
  // made in the background and then shown in ITS window: creating it as the active tab would bring that window to the front
  const t = await chrome.tabs.create({ windowId: s.win, url, active: false })
  s.tabs.add(t.id)
  return chrome.tabs.update(t.id, { active: true })
}
/** Run `fn` with the tab showing in its window (a picture can only be taken of what shows). The window never gets the focus. In the agent's
 *  own window that changes nothing of the person's; in the person's window the tab they had open is put back afterwards. */
async function whileShown(tab, s, fn) {
  // the agent's own window may have been minimized (by the person, or by the system): a minimized window cannot be photographed, and restoring it would
  // bring it to the front. The page is moved into a new window that never gets the focus, and that window is the agent's from now on.
  if (tab.windowId === s.win) {
    const w = await chrome.windows.get(s.win).catch(() => null)
    if (w?.state === 'minimized') {
      const next = await chrome.windows.create({ tabId: tab.id, focused: false, state: 'normal' })
      s.win = next.id
      tab.windowId = next.id // the picture is taken of the window the page is in now
      tab.active = true
    }
  }
  if (tab.active) return fn()
  const [before] = await chrome.tabs.query({ active: true, windowId: tab.windowId })
  await chrome.tabs.update(tab.id, { active: true })
  try {
    await sleep(250)
    return await fn()
  } finally {
    if (before && tab.windowId !== s.win) chrome.tabs.update(before.id, { active: true }).catch(() => {})
  }
}
// an address as typed by a model: "example.com/x" is a web address, not a relative path, and "localhost:3000" is a host and a port, not a scheme.
// A scheme is something://, or one of the few that have no slashes. A bare local address (localhost, 127.0.0.1, [::1], a *.localhost name) is plain
// http, because a development server has no certificate; any other bare address is https.
const NO_SLASH_SCHEMES = /^(about|data|blob|mailto|tel|javascript|view-source|chrome|chrome-extension|file):/i
const LOCAL_HOST = /^(localhost|[^/:?#]*\.localhost|127(\.\d{1,3}){3}|\[::1\]|0\.0\.0\.0)(?=[:/?#]|$)/i
const fullUrl = (u) => {
  const s = String(u || '').trim()
  if (!s) throw new Error('give a url')
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s) || NO_SLASH_SCHEMES.test(s)) return s
  return `${LOCAL_HOST.test(s) ? 'http' : 'https'}://${s.replace(/^\/\//, '')}`
}
/** Wait until a tab has finished loading. With `expectLoad` (a navigation was just asked for) the tab still shows the OLD page as "complete" for a moment,
 *  so the wait is for a load that starts and then ends; when none starts (a link to the same page, a #fragment) it gives up waiting after a second and a half. */
const settle = (tabId, ms = 15000, expectLoad = false) =>
  new Promise((resolve) => {
    let started = !expectLoad
    const done = () => {
      chrome.tabs.onUpdated.removeListener(on)
      clearTimeout(t)
      clearTimeout(grace)
      setTimeout(resolve, 300)
    }
    const on = (id, info) => {
      if (id !== tabId) return
      if (info.status === 'loading') started = true
      else if (info.status === 'complete' && started) done()
    }
    const t = setTimeout(done, ms)
    const grace = expectLoad ? setTimeout(() => !started && done(), 1500) : 0
    chrome.tabs.onUpdated.addListener(on)
    if (!expectLoad)
      chrome.tabs
        .get(tabId)
        .then((tab) => {
          if (tab.status === 'complete') done()
        })
        .catch(done)
  })
/** Back or forward. chrome.tabs.goBack refuses ("Cannot find a next page in history") when the page never had a real click or keypress, which is every
 *  page an agent drives: Chrome skips such entries. The page's own history.back() does not, so it is the fallback; and when the address does not change
 *  there is no earlier (or later) page, and the agent is told so. */
async function goHistory(tabId, dir) {
  const before = (await chrome.tabs.get(tabId)).url
  const loaded = settle(tabId, 8000, true)
  try {
    await (dir < 0 ? chrome.tabs.goBack(tabId) : chrome.tabs.goForward(tabId))
  } catch {
    // the page may leave before it answers; whether it moved is checked below by the address
    await evalInPage(tabId, dir < 0 ? 'history.back()' : 'history.forward()').catch(() => {})
  }
  await loaded
  if ((await chrome.tabs.get(tabId)).url === before)
    throw new Error(`there is no ${dir < 0 ? 'earlier' : 'later'} page in this tab's history`)
}
const unreachable = (e) =>
  new Error(
    /cannot access|chrome:\/\/|Cannot access contents|extensions gallery|Frame with ID|No tab with id|cannot be scripted/i.test(
      String(e?.message),
    )
      ? 'the page could not be reached (browser pages like chrome:// and the Web Store cannot be controlled)'
      : String(e?.message || e),
  )
// one command of page.js in the tab (its isolated world): page.js is put in once per page, and an error inside it comes back as the error
async function inPage(tabId, name, args = []) {
  const call = () =>
    chrome.scripting.executeScript({
      target: { tabId },
      func: async (n, a) => {
        const z = globalThis.__zod
        // v6 = ultrafast snapshot/act; v7 = activity monitor + event-driven ultraWait. Older/newer compatible builds pass.
        if (!z || (z.v || 0) < 6 || typeof z[n] !== 'function') return { missing: true }
        try {
          return { ok: true, result: await z[n](...a) }
        } catch (e) {
          return { error: String(e?.message || e) }
        }
      },
      args: [name, args],
    })
  let r
  try {
    r = await call()
    if (r?.[0]?.result?.missing) {
      await chrome.scripting.executeScript({ target: { tabId }, files: ['page.js', 'page-keys.js', 'ultra.js'] })
      r = await call()
    }
  } catch (e) {
    throw unreachable(e)
  }
  const out = r?.[0]?.result
  if (!out || out.missing)
    throw new Error(
      'the page could not be read (it may still be loading, or it is a browser page): try again in a moment',
    )
  if (out.error) throw new Error(out.error)
  return out.result
}
// JavaScript in the page's own world (its variables are visible); page.js stays out of that world
async function evalInPage(tabId, code) {
  let r
  try {
    r = await chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      func: async (src) => {
        let fn
        try {
          fn = new Function(`return (async () => {\n${String(src)}\n})()`)
        } catch (e) {
          return { error: `the code does not parse: ${e.message}` }
        }
        try {
          const v = await fn()
          let text
          try {
            text = JSON.stringify(v === undefined ? null : v, (_k, x) =>
              x instanceof Node
                ? `<${(x.tagName || x.nodeName).toLowerCase()}>`
                : typeof x === 'function'
                  ? '[function]'
                  : x,
            )
          } catch {
            text = String(v)
          }
          return {
            ok: true,
            result: { result: text.length > 20000 ? `${text.slice(0, 20000)}…` : text, type: typeof v },
          }
        } catch (e) {
          return { error: String(e?.message || e) }
        }
      },
      args: [String(code || '')],
    })
  } catch (e) {
    throw unreachable(e)
  }
  const out = r?.[0]?.result
  if (!out) throw new Error('the page did not run the code (its security policy may forbid it)')
  if (out.error) throw new Error(out.error)
  return out.result
}

// ── Chrome itself: tabs, windows, tab groups, bookmarks, history, downloads and recently closed (what the browser keeps, not what a page shows) ──
const tabInfo = (t) => ({
  id: t.id,
  title: t.title,
  url: t.url,
  active: t.active,
  pinned: t.pinned,
  muted: !!t.mutedInfo?.muted,
  audible: !!t.audible,
  groupId: t.groupId,
  windowId: t.windowId,
  index: t.index,
})
async function chromeOp(cmd, a) {
  const op = String(a.op || 'list')
  if (cmd === 'tabop') {
    const id = a.tabId
    if (id == null && op !== 'closeOthers') throw new Error('give a tabId (browser_tabs lists them)')
    if (op === 'pin' || op === 'unpin') return tabInfo(await chrome.tabs.update(id, { pinned: op === 'pin' }))
    if (op === 'mute' || op === 'unmute') return tabInfo(await chrome.tabs.update(id, { muted: op === 'mute' }))
    if (op === 'duplicate') return tabInfo(await chrome.tabs.duplicate(id))
    if (op === 'reload') {
      await chrome.tabs.reload(id)
      return { reloaded: id }
    }
    if (op === 'discard') {
      await chrome.tabs.discard(id)
      return { discarded: id }
    }
    if (op === 'move')
      return tabInfo(
        await chrome.tabs.move(id, { index: a.index ?? -1, ...(a.windowId != null ? { windowId: a.windowId } : {}) }),
      )
    if (op === 'zoom') {
      await chrome.tabs.setZoom(id, Number(a.zoom) || 1)
      return { zoom: Number(a.zoom) || 1 }
    }
    throw new Error(`unknown tab action ${op} (pin, unpin, mute, unmute, duplicate, reload, discard, move, zoom)`)
  }
  if (cmd === 'windows') {
    if (op === 'list')
      return (await chrome.windows.getAll({ populate: true })).map((w) => ({
        id: w.id,
        focused: w.focused,
        state: w.state,
        type: w.type,
        incognito: w.incognito,
        width: w.width,
        height: w.height,
        tabs: (w.tabs || []).length,
        activeTab: (w.tabs || []).find((t) => t.active)?.title,
      }))
    if (op === 'create') {
      const w = await chrome.windows.create({
        url: a.url ? fullUrl(a.url) : undefined,
        state: a.state || 'normal',
        focused: true,
      })
      return { id: w.id }
    }
    if (op === 'focus') {
      await chrome.windows.update(a.windowId, { focused: true })
      return { focused: a.windowId }
    }
    if (op === 'state') {
      await chrome.windows.update(a.windowId, { state: a.state || 'normal' })
      return { windowId: a.windowId, state: a.state || 'normal' }
    }
    if (op === 'resize') {
      await chrome.windows.update(a.windowId, {
        state: 'normal',
        ...(a.width ? { width: a.width } : {}),
        ...(a.height ? { height: a.height } : {}),
        ...(a.left != null ? { left: a.left } : {}),
        ...(a.top != null ? { top: a.top } : {}),
      })
      return { windowId: a.windowId }
    }
    if (op === 'close') {
      await chrome.windows.remove(a.windowId)
      return { closed: a.windowId }
    }
    throw new Error(`unknown window action ${op} (list, create, focus, state, resize, close)`)
  }
  if (cmd === 'groups') {
    if (op === 'list') {
      const gs = await chrome.tabGroups.query({})
      const tabs = await chrome.tabs.query({})
      return gs.map((g) => ({
        id: g.id,
        title: g.title,
        color: g.color,
        collapsed: g.collapsed,
        windowId: g.windowId,
        tabs: tabs.filter((t) => t.groupId === g.id).map((t) => ({ id: t.id, title: t.title })),
      }))
    }
    if (op === 'add') {
      const ids = (a.tabIds || []).map(Number)
      if (!ids.length) throw new Error('give tabIds')
      const gid = await chrome.tabs.group({ tabIds: ids, ...(a.groupId != null ? { groupId: a.groupId } : {}) })
      if (a.title || a.color)
        await chrome.tabGroups.update(gid, {
          ...(a.title ? { title: a.title } : {}),
          ...(a.color ? { color: a.color } : {}),
        })
      return { groupId: gid }
    }
    if (op === 'update') {
      await chrome.tabGroups.update(a.groupId, {
        ...(a.title != null ? { title: a.title } : {}),
        ...(a.color ? { color: a.color } : {}),
        ...(a.collapsed != null ? { collapsed: !!a.collapsed } : {}),
      })
      return { updated: a.groupId }
    }
    if (op === 'ungroup') {
      await chrome.tabs.ungroup((a.tabIds || []).map(Number))
      return { ungrouped: a.tabIds }
    }
    throw new Error(`unknown group action ${op} (list, add, update, ungroup)`)
  }
  if (cmd === 'bookmarks') {
    const node = (b) => ({ id: b.id, title: b.title, url: b.url || undefined, folder: !b.url, parentId: b.parentId })
    if (op === 'search') return (await chrome.bookmarks.search(String(a.q || ''))).slice(0, a.limit || 30).map(node)
    if (op === 'tree') {
      const walk = (n, d) => ({
        ...node(n),
        ...(n.children && d > 0 ? { children: n.children.slice(0, 60).map((c) => walk(c, d - 1)) } : {}),
      })
      return (await chrome.bookmarks.getTree()).map((t) => walk(t, a.depth || 2))
    }
    if (op === 'recent') return (await chrome.bookmarks.getRecent(a.limit || 15)).map(node)
    if (op === 'add')
      return node(
        await chrome.bookmarks.create({
          title: a.title || a.url || 'Untitled',
          ...(a.url ? { url: fullUrl(a.url) } : {}),
          ...(a.parentId ? { parentId: String(a.parentId) } : {}),
        }),
      )
    if (op === 'update')
      return node(
        await chrome.bookmarks.update(String(a.id), {
          ...(a.title != null ? { title: a.title } : {}),
          ...(a.url ? { url: fullUrl(a.url) } : {}),
        }),
      )
    if (op === 'remove') {
      await chrome.bookmarks.removeTree(String(a.id))
      return { removed: a.id }
    }
    throw new Error(`unknown bookmark action ${op} (search, tree, recent, add, update, remove)`)
  }
  if (cmd === 'history') {
    if (op === 'search') {
      const days = Number(a.days) || 7
      return (
        await chrome.history.search({
          text: String(a.q || ''),
          maxResults: Math.min(100, a.limit || 25),
          startTime: Date.now() - days * 864e5,
        })
      ).map((h) => ({
        title: h.title,
        url: h.url,
        visits: h.visitCount,
        last: new Date(h.lastVisitTime).toISOString(),
      }))
    }
    if (op === 'delete') {
      await chrome.history.deleteUrl({ url: fullUrl(a.url) })
      return { deleted: a.url }
    }
    throw new Error(`unknown history action ${op} (search, delete)`)
  }
  if (cmd === 'downloads') {
    const item = (d) => ({
      id: d.id,
      file: d.filename,
      url: d.url,
      state: d.state,
      bytes: d.totalBytes,
      received: d.bytesReceived,
      paused: d.paused,
      error: d.error,
    })
    if (op === 'list')
      return (
        await chrome.downloads.search({
          query: a.q ? [String(a.q)] : [],
          orderBy: ['-startTime'],
          limit: a.limit || 15,
        })
      ).map(item)
    if (op === 'start') {
      const id = await chrome.downloads.download({
        url: fullUrl(a.url),
        ...(a.filename ? { filename: String(a.filename) } : {}),
      })
      return { id }
    }
    if (op === 'cancel') {
      await chrome.downloads.cancel(a.id)
      return { cancelled: a.id }
    }
    if (op === 'pause') {
      await chrome.downloads.pause(a.id)
      return { paused: a.id }
    }
    if (op === 'resume') {
      await chrome.downloads.resume(a.id)
      return { resumed: a.id }
    }
    if (op === 'show') {
      chrome.downloads.show(a.id)
      return { shown: a.id }
    }
    if (op === 'open') {
      await chrome.downloads.open(a.id)
      return { opened: a.id }
    }
    throw new Error(`unknown download action ${op} (list, start, cancel, pause, resume, show, open)`)
  }
  if (cmd === 'recent') {
    if (op === 'list')
      return (await chrome.sessions.getRecentlyClosed({ maxResults: a.limit || 10 })).map((x) =>
        x.tab
          ? { sessionId: x.tab.sessionId, kind: 'tab', title: x.tab.title, url: x.tab.url }
          : { sessionId: x.window.sessionId, kind: 'window', tabs: (x.window.tabs || []).length },
      )
    if (op === 'restore') {
      const r = await chrome.sessions.restore(a.sessionId)
      return { restored: !!r }
    }
    throw new Error(`unknown action ${op} (list, restore)`)
  }
  throw new Error(`unknown command ${cmd}`)
}

// A click a person's mouse would make (a trusted event: menus, file pickers and "is this a person" checks react to it). null when it cannot be done, so
// the page-level click runs instead: the debugger is busy, the element is covered, or it is out of view.
async function realClickRef(tabId, a, before) {
  try {
    const loc = await inPage(tabId, 'locate', [a.ref])
    if (loc.covered || !loc.inView) return null
    await cdp.realClick(tabId, loc.x, loc.y, { button: a.button, double: !!a.double })
    await sleep(250)
    const now = (await chrome.tabs.get(tabId)).url
    return { clicked: a.ref, real: true, tag: loc.tag, label: loc.label, ...(now !== before ? { navigated: true } : {}) }
  } catch {
    return null
  }
}
// The paths in a browser_type text that means "put this file there": one per line (or separated by |), each absolute, with or without a leading file:
const asPaths = (text) => {
  const t = String(text ?? '')
  const parts = t
    .split(/\n|\|/)
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => x.replace(/^file:(\/\/)?/i, ''))
  return parts.length && parts.every((x) => /^(\/|~\/|[A-Za-z]:[\\/])/.test(x)) ? parts : null
}
// browser_type { ref, text: "/home/me/photo.png" } on a file input, or "file:/home/me/photo.png" on a button that opens the file picker, uploads the file(s)
async function uploadFromType(tabId, a) {
  const files = asPaths(a.text)
  if (!files) return null
  const explicit = /^\s*file:/i.test(String(a.text))
  const loc = await inPage(tabId, 'locate', [a.ref])
  if (!loc.file && !explicit) return null // an ordinary field that happens to be given a path: typed as text
  if (loc.file) {
    const mark = 'data-zod-mark'
    await inPage(tabId, 'mark', [a.ref, mark, true])
    try {
      const r = await cdp.setFiles(tabId, files, { mark })
      return { uploaded: files, ...r, note: 'the page may need a moment to show the file' }
    } finally {
      await inPage(tabId, 'mark', [a.ref, mark, false]).catch(() => {})
    }
  }
  const r = await cdp.setFiles(tabId, files, {
    open: () => cdp.realClick(tabId, loc.x, loc.y, { button: a.button }),
  })
  return { uploaded: files, ...r, note: 'the page may need a moment to show the file' }
}
// ── pending work in a page the agent works in ───────────────────────────────────────────────────────────────────────────
// browser_settle and networkIdle must not call a page quiet while it has a timer about to fire or a request in flight. A page cannot be asked for its
// timers, so a small counter is put into the tabs the agent works in (and only those): it wraps setTimeout (up to 5 s), fetch and XMLHttpRequest and keeps
// the number of unfinished ones in the attribute data-zod-pending of <html>, which the page script reads. It sees what starts after it is installed:
// it is put in before every command, and as soon as a page the agent touched starts loading.
function installTracker() {
  if (window.__zodTrack) return
  const st = { t: 0, f: 0 },
    timers = new Set()
  window.__zodTrack = st
  const up = () => {
    try {
      document.documentElement.setAttribute('data-zod-pending', String(st.t + st.f))
    } catch {
      /* no <html> yet */
    }
  }
  const nativeSet = window.setTimeout,
    nativeClear = window.clearTimeout
  window.setTimeout = function (fn, ms, ...rest) {
    if (typeof fn !== 'function' || (Number(ms) || 0) > 5000) return nativeSet.call(this, fn, ms, ...rest)
    st.t++
    up()
    const id = nativeSet.call(
      this,
      function (...args) {
        if (timers.delete(id)) st.t--
        up()
        return fn.apply(this, args)
      },
      ms,
      ...rest,
    )
    timers.add(id)
    return id
  }
  window.clearTimeout = function (id) {
    if (timers.delete(id)) {
      st.t--
      up()
    }
    return nativeClear.call(this, id)
  }
  const nativeFetch = window.fetch
  if (nativeFetch)
    window.fetch = function (...args) {
      st.f++
      up()
      const done = () => {
        st.f--
        up()
      }
      const p = nativeFetch.apply(this, args)
      p.then(done, done)
      return p
    }
  const nativeSend = XMLHttpRequest.prototype.send
  XMLHttpRequest.prototype.send = function (...args) {
    st.f++
    up()
    let over = false
    const done = () => {
      if (!over) {
        over = true
        st.f--
        up()
      }
    }
    this.addEventListener('loadend', done)
    return nativeSend.apply(this, args)
  }
  up()
}
const trackedTabs = new Set()
async function trackTab(tabId) {
  trackedTabs.add(tabId)
  try {
    await chrome.scripting.executeScript({ target: { tabId }, world: 'MAIN', injectImmediately: true, func: installTracker })
  } catch {
    /* a browser page, or a tab that is gone */
  }
}
chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (info.status === 'loading' && trackedTabs.has(tabId)) trackTab(tabId)
})

// ── Ultrafast path: one atomic snapshot, one guarded action that carries the next snapshot ───────────────────────────────────────────
// No fixed post-action sleeps and no screenshots: the page waits at most two animation frames / 50 ms (200 ms for combobox suggestions),
// and every decision is checked against a freshness marker or a per-node guard before input.
async function ultraSnapshot(tabId, a) {
  return inPage(tabId, 'ultraSnapshot', [{ maxElements: a.maxElements, maxText: a.maxText }])
}
async function ultraAct(tabId, a) {
  const action = a.action
  if (!action || typeof action !== 'object') throw new Error('give an observed action')
  const isWait = action.id === 'wait' || action.kind === 'wait'
  const checked = await inPage(tabId, 'ultraCheck', [action, a.marker, a.guard, a.pageKey])
  if (checked.stale) throw new Error('stale: ' + checked.reason)
  let result = { executed: action.id, ...checked }
  const kind = action.kind
  if (isWait) {
    // Event-driven wait: quiet mutations/events/pending work, up to ~8 s (under the 30 s relay timeout).
    result.wait = await inPage(tabId, 'ultraWait', [{ quietMs: 320, maxMs: 8000 }])
  } else if (kind === 'click' || kind === 'fill') {
    try {
      await cdp.realClick(tabId, checked.x, checked.y)
      result.real = true
    } catch {
      result = { ...result, ...(await inPage(tabId, 'ultraActPage', [{ ...action, kind: 'click' }])) }
    }
    if (kind === 'fill') {
      if (typeof a.text !== 'string' || !a.text.length) throw new Error('TYPE_TEXT needs a text value')
      // `type` resolves __zodRefs by the snapshot INDEX (action.index), not the stable node id.
      result = { ...result, ...(await inPage(tabId, 'type', [action.index, a.text])) }
    }
    await inPage(tabId, 'ultraSettle', [action])
  }
  // A click that starts a navigation may have no document yet; wait only until there is one (bounded, event-aware).
  let after = null
  for (let i = 0; i < 10 && !after; i++) {
    try {
      after = await inPage(tabId, 'ultraSnapshot', [{ maxElements: a.maxElements, maxText: a.maxText }])
    } catch {
      after = null
    }
    if (!after) await sleep(80)
  }
  return { ...result, after: after || { unavailable: 'the page is still loading' } }
}

async function handle(cmd, a, s) {
  if (['tabop', 'windows', 'groups', 'bookmarks', 'history', 'downloads', 'recent'].includes(cmd))
    return chromeOp(cmd, a)
  if (cmd === 'tabs') {
    const tabs = await chrome.tabs.query({})
    return tabs.map((t) => ({
      id: t.id,
      title: t.title,
      url: t.url,
      active: t.active,
      windowId: t.windowId,
      ...(t.id === s.tab ? { current: true } : {}),
      ...(t.windowId === s.win || s.tabs.has(t.id) ? { yours: true } : {}),
    }))
  }
  if (cmd === 'open') {
    const t = await openTab(s, fullUrl(a.url), a.foreground === true)
    s.tab = t.id
    trackTab(t.id)
    await settle(t.id)
    return { tabId: t.id, url: (await chrome.tabs.get(t.id)).url, after: await look(t.id, '') }
  }
  if (cmd === 'close') {
    await chrome.tabs.remove(a.tabId)
    if (s.tab === a.tabId) s.tab = null
    return { closed: a.tabId }
  }
  const tab = await tabOf(a, s)
  s.tab = tab.id
  trackTab(tab.id) // not awaited: the counter goes into the page while the command starts
  if (cmd === 'ultra_snapshot') return ultraSnapshot(tab.id, a)
  if (cmd === 'ultra_act') return ultraAct(tab.id, a)
  if (cmd === 'navigate') {
    if (a.action === 'back' || a.action === 'forward') await goHistory(tab.id, a.action === 'back' ? -1 : 1)
    else {
      if (!a.action && !a.url) throw new Error('give a url or an action (back, forward, reload)')
      if (a.action && a.action !== 'reload') throw new Error(`unknown action ${a.action} (back, forward, reload)`)
      const loaded = settle(tab.id, 15000, true)
      if (a.action === 'reload') await chrome.tabs.reload(tab.id)
      else await chrome.tabs.update(tab.id, { url: fullUrl(a.url) })
      await loaded
    }
    const t = await chrome.tabs.get(tab.id)
    return { tabId: t.id, url: t.url, title: t.title, after: await look(t.id, '') }
  }
  if (cmd === 'screenshot') {
    // a picture of a page that is still being drawn (a canvas app) can fail or hang: try again, a few times. No window is brought to the front for it.
    let shot
    try {
      shot = await whileShown(tab, s, () => shootTab(tab))
    } catch (e) {
      // Chrome is behind other windows (or the picture hung): the debugger takes it without needing the window in front
      try {
        shot = { data: await cdp.picture(tab.id), scale: 1, offset: { x: 0, y: 0 }, viewport: null }
      } catch {
        throw e
      }
    }
    let view = null
    try {
      view = await inPage(tab.id, 'snapshot', [{ compact: true, maxElements: 1, maxText: 1 }])
    } catch {
      /* a browser page: the picture alone */
    }
    return {
      url: tab.url,
      mimeType: 'image/jpeg',
      data: shot.data.split(',')[1],
      ...(shot.viewport ? { pictureScale: shot.scale, viewport: shot.viewport } : {}),
      ...(view?.scroll && { scroll: view.scroll }),
      note: 'A point on this picture is clicked with browser_click { x, y, picture: true }; browser_snapshot gives refs, which are more exact.',
    }
  }
  if (cmd === 'wait') {
    await sleep(Math.max(0.2, Math.min(10, a.seconds || 1)) * 1000)
    return { waited: a.seconds, after: await look(tab.id, tab.url) }
  }
  if (cmd === 'activate') {
    await chrome.tabs.update(tab.id, { active: true })
    await chrome.windows.update(tab.windowId, { focused: true })
    return { tabId: tab.id, url: tab.url, title: tab.title }
  }
  if (cmd === 'snapshot') return inPage(tab.id, 'snapshot', [{ maxText: a.maxText, maxElements: a.maxElements }])
  if (cmd === 'find') return inPage(tab.id, 'find', [String(a.query || ''), a.limit || 20])
  if (cmd === 'waitfor') {
    // only a number of seconds given: a plain wait
    if (!a.text && !a.textGone && !a.selector && !a.url && !a.networkIdle && !a.settle) {
      await sleep(Math.max(0.2, Math.min(20, Number(a.seconds) || 1)) * 1000)
      return { waited: Number(a.seconds) || 1, after: await look(tab.id, tab.url) }
    }
    // the wait runs inside the page; when the page navigates meanwhile (a click that loads the next page), it is started again there
    const until = Date.now() + Math.min(20000, (Number(a.seconds) || 10) * 1000)
    for (;;) {
      const left = until - Date.now()
      try {
        return await inPage(tab.id, 'waitfor', [
          { text: a.text, textGone: a.textGone, selector: a.selector, url: a.url, networkIdle: a.networkIdle, settle: a.settle, quietMs: a.quietMs },
          Math.max(300, left),
        ])
      } catch (e) {
        if (/still not there|not a valid selector|say what to wait for/.test(String(e.message)) || left < 600) throw e
        await sleep(300)
      }
    }
  }
  if (cmd === 'eval') {
    // browser_eval { code: "//zod:upload <css selector> <absolute path>" } puts the file(s) into that file input, hidden or not (one path per line or separated by |)
    const up = /^\s*\/\/\s*zod:upload\s+(\S+)\s+([\s\S]+)$/.exec(String(a.code || ''))
    if (up) {
      const files = asPaths(up[2])
      if (!files) throw new Error('give absolute file paths after the selector')
      const mark = 'data-zod-mark'
      const hit = await cdp.evaluate(
        tab.id,
        `const e = document.querySelector(${JSON.stringify(up[1])}); if (!e) return false; e.setAttribute('${mark}', '1'); return true`,
      )
      if (hit.result !== 'true') throw new Error(`no element matches ${up[1]}`)
      try {
        return { uploaded: files, ...(await cdp.setFiles(tab.id, files, { mark })) }
      } finally {
        await cdp.evaluate(tab.id, `document.querySelector('[${mark}]')?.removeAttribute('${mark}')`).catch(() => {})
      }
    }
    // a page whose Content Security Policy forbids eval (most big sites) refuses the in-page way: the debugger runs the code instead
    try {
      return await evalInPage(tab.id, a.code)
    } catch (e) {
      if (!/Content Security Policy|unsafe-eval|security policy|Trusted Type/i.test(String(e?.message || e))) throw e
      return cdp.evaluate(tab.id, a.code)
    }
  }
  // an action: do it, let the page settle, and say what the page looks like now
  const before = tab.url
  let result,
    lookAt = tab.id
  if (cmd === 'click') {
    // a link that opens a new tab: follow it, and say so (the agent's next commands go to that tab)
    let opened = null
    const onNew = (t) => {
      if (t.openerTabId === tab.id) opened = t
    }
    chrome.tabs.onCreated.addListener(onNew)
    try {
      if (a.ref != null && !a.force && !a.picture && a.real !== false) result = await realClickRef(tab.id, a, before)
      result ||= await inPage(tab.id, 'click', [
        a.ref ?? null,
        a.x ?? null,
        a.y ?? null,
        {
          button: a.button,
          double: !!a.double,
          force: !!a.force,
          picture: !!a.picture,
          ...(a.picture ? { offset: offsetFor(tab.id) } : {}),
        },
      ])
      await sleep(250)
    } finally {
      chrome.tabs.onCreated.removeListener(onNew)
    }
    if (opened) {
      s.tabs.add(opened.id) // the agent's own page now: marked yours in browser_tabs, and its window still closes when the agent has been idle
      s.tab = opened.id
      lookAt = opened.id
      await settle(opened.id, 10000)
      result.openedTab = {
        tabId: opened.id,
        url: (await chrome.tabs.get(opened.id).catch(() => ({}))).url,
        note: 'the click opened a new tab, which is now the one you work in',
      }
    } else if (result.navigated) await settle(tab.id, 8000)
  } else if (cmd === 'hover') result = await inPage(tab.id, 'hover', [a.ref])
  else if (cmd === 'type')
    result =
      (a.ref != null && (await uploadFromType(tab.id, a))) ||
      (await inPage(tab.id, 'type', [
      a.ref ?? null,
      String(a.text ?? ''),
      a.clear == null ? null : !!a.clear,
      !!a.submit,
    ]))
  else if (cmd === 'fill') result = await inPage(tab.id, 'fill', [Array.isArray(a.fields) ? a.fields : []])
  else if (cmd === 'select') result = await inPage(tab.id, 'select', [a.ref, String(a.value ?? '')])
  else if (cmd === 'press') result = await inPage(tab.id, 'press', [String(a.key || '')])
  else if (cmd === 'scroll')
    result = await inPage(tab.id, 'scroll', [String(a.direction || 'down'), Number(a.amount) || 1, a.ref ?? null])
  else throw new Error(`unknown command ${cmd}`)
  return { ...result, after: await look(lookAt, before) }
}
// what the page looks like after an action: a short snapshot of what is on screen, or why there is none (still loading, or a browser page)
async function look(tabId, before) {
  try {
    await sleep(350)
    const t = await chrome.tabs.get(tabId)
    if (t.status === 'loading') await settle(tabId, 6000)
    const snap = await inPage(tabId, 'snapshot', [{ compact: true }])
    return { ...snap, ...(snap.url !== before ? { addressChanged: true } : {}) }
  } catch (e) {
    return { unavailable: String(e?.message || e).slice(0, 160) }
  }
}

// ── the side panel, the toolbar, the menus and the shortcut ──
const onInstall = () => {
  try {
    chrome.sidePanel?.setPanelBehavior({ openPanelOnActionClick: false })
  } catch {
    /* an older Chrome: the popup has the button */
  }
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'zod-panel',
      title: 'Open Zod side panel',
      contexts: ['page', 'selection', 'action'],
    })
  })
}
chrome.runtime.onInstalled.addListener(onInstall)
chrome.runtime.onStartup.addListener(onInstall)
// First install only: if no daemon (or app) is found within a few seconds, open the setup page once, so the person is not left with a red icon and no
// idea why. It is not opened on updates or restarts, and not at all when a host is already there.
chrome.runtime.onInstalled.addListener(async (d) => {
  if (d.reason !== 'install') return
  await sleep(6000)
  await connect()
  if (summary().count === 0) chrome.tabs.create({ url: chrome.runtime.getURL('setup.html') })
})
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === 'zod-panel' && tab && chrome.sidePanel) {
    chrome.sidePanel.open({ tabId: tab.id }).catch(() => {})
    return
  }
})
chrome.commands.onCommand.addListener((cmd, tab) => {
  if (cmd === 'open-panel' && tab && chrome.sidePanel) chrome.sidePanel.open({ tabId: tab.id }).catch(() => {})
})
