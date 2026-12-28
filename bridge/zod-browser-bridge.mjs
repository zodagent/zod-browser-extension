#!/usr/bin/env bun
// ── Zod Browser bridge: drive your logged-in Chrome from any agent, with no Zod app running ─────────────────────────────────────────────
// The Zod Browser extension looks for an app on this computer and takes commands from it over a WebSocket (extension/chrome/background.js).
// This file is that app, reduced to the one job: it speaks the extension's own protocol and hands the same browser tools to any MCP client
// (Claude Code, Claude Desktop, Cursor, ...) over stdio. Nothing else is needed: no Zod, no account, no network, no packages.
//
//   bun /path/to/zod/extension/bridge/zod-browser-bridge.mjs --install     (registers it with Claude Code once)
//
// Listens on 127.0.0.1 only, on the first free port of 8780-8789 (one bridge per agent session; the extension connects to all of them and the Zod app on 8790-8799 at once). Only the extension may
// pair: it must come from a chrome-extension:// page (or have no Origin at all, like the extension's own service worker), and every
// WebSocket needs the token this run made. The token lives in memory only. Control lasts as long as this process; the MCP client's own
// permission prompts decide what the agent may do, and the extension's popup switch pauses it at any time.
import { randomBytes } from 'node:crypto'

// --install: register this bridge with Claude Code once (user scope: every project, every session), then stop
if (process.argv.includes('--install')) {
  const { spawnSync } = await import('node:child_process')
  const me = new URL(import.meta.url).pathname
  const r = spawnSync('claude', ['mcp', 'add', '--scope', 'user', 'zod-browser', '--', process.execPath, me], {
    stdio: 'inherit',
  })
  process.exit(r.status ?? 1)
}
// each bridge (one per agent session) takes the first free port of 8780-8789; the extension connects to every one it finds
const FIRST = Number(process.env.ZOD_BRIDGE_PORT || 8780)
let PORT = FIRST
const TOKEN = randomBytes(24).toString('hex')
const VERSION = '1.0.0'
const log = (...a) => process.stderr.write(`[zod-browser-bridge] ${a.join(' ')}\n`) // stdout belongs to MCP

// ── the extension's side ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// every Chrome connection (a second profile or browser may have the extension too); commands go to the one that spoke last
const clients = new Set() // { ws, hello, at }
let client = null // the one in use: { ws, hello }
let seq = 0
const waiting = new Map()

const originOk = (req) => {
  const o = req.headers.get('origin')
  return !o || o.startsWith('chrome-extension://')
}
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  })

function start(port) {
  return Bun.serve({
    hostname: '127.0.0.1',
    port,
    fetch(req, srv) {
      const url = new URL(req.url)
      if (!originOk(req)) return new Response('only the Zod Browser extension may use this', { status: 403 })
      if (url.pathname === '/zod-browser') {
        if (url.searchParams.get('token') !== TOKEN) return new Response('wrong pairing token', { status: 401 })
        return srv.upgrade(req) ? undefined : new Response('expected a WebSocket', { status: 400 })
      }
      if (url.pathname === '/api/browser/hello')
        return json({ ok: true, app: 'zod-bridge', version: VERSION, enabled: true, connected: !!client?.hello })
      if (url.pathname === '/api/browser') return json({ ok: true, token: TOKEN, enabled: true, bridge: true })
      return json({ ok: false, error: 'not found' }, 404)
    },
    websocket: {
      open(ws) {
        clients.add({ ws, hello: null, at: Date.now() })
      },
      message(ws, data) {
        let m
        try {
          m = JSON.parse(String(data))
        } catch {
          return
        }
        if (m.type === 'hello') {
          const c = [...clients].find((x) => x.ws === ws)
          if (c) {
            c.hello = { name: String(m.name || 'Chrome').slice(0, 40), version: String(m.version || '') }
            client = c
          }
          ws.send(JSON.stringify({ type: 'welcome', server: 'bridge' }))
          log('Chrome connected', client?.hello?.version || '')
          return
        }
        if (m.type === 'ping') return ws.send(JSON.stringify({ type: 'pong' }))
        const from = [...clients].find((x) => x.ws === ws)
        if (from?.hello) client = from
        const w = waiting.get(m.id)
        if (!w) return
        clearTimeout(w.timer)
        waiting.delete(m.id)
        if (m.ok) w.resolve(m.result)
        else w.reject(new Error(m.error || 'the browser could not do that'))
      },
      close(ws) {
        for (const c of clients) if (c.ws === ws) clients.delete(c)
        if (client?.ws !== ws) return
        client = [...clients].find((x) => x.hello) || null
        log('Chrome disconnected')
        if (client) return // another connection takes over
        for (const [id, w] of waiting) {
          clearTimeout(w.timer)
          w.reject(new Error('the browser extension disconnected'))
          waiting.delete(id)
        }
      },
    },
  })
}
// ── the port: taken when free, given back when idle ─────────────────────────────────────────────────────────────────────────────────────
// A bridge used to take a port for as long as its agent session lived, and exit when none was free, so after ten sessions (some of them days old and long
// idle) every new session's bridge died at start ("Connection closed"). Now it never dies for want of a port: it answers its MCP client, takes a port as
// soon as one is free, gives it back after IDLE_MS without a tool call, and takes a free one again on the next call. The extension looks for new hosts every
// 5 seconds, so it rejoins a bridge that has just taken a port within about that long.
const COUNT = Number(process.env.ZOD_BRIDGE_COUNT || (process.env.ZOD_BRIDGE_PORT ? 1 : 10))
const IDLE_MS = Number(process.env.ZOD_BRIDGE_IDLE_MS || 15 * 60 * 1000)
const JOIN_MS = Number(process.env.ZOD_BRIDGE_JOIN_MS ?? 12000) // how long a call waits for Chrome to join a port taken just now
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let server = null
let lastUse = Date.now()
let acquiredAt = 0
let noPortLogged = false

/** True when this bridge is listening (it already was, or a port was free just now). */
function listen() {
  if (server) return true
  for (let p = FIRST; p < FIRST + COUNT; p++) {
    try {
      server = start(p)
    } catch {
      continue
    }
    PORT = p
    acquiredAt = Date.now()
    noPortLogged = false
    log(`listening on 127.0.0.1:${PORT}`)
    return true
  }
  if (!noPortLogged)
    log(`no free port in ${FIRST}-${FIRST + COUNT - 1}: other bridges hold them; will try again when asked`)
  noPortLogged = true
  return false
}

/** Give the port back: the extension's sockets close, a call waiting for the browser fails now, and the port is free for another session. */
function release(why) {
  if (!server) return
  server.stop(true)
  server = null
  PORT = 0
  for (const c of clients) {
    try {
      c.ws.close()
    } catch {}
  }
  clients.clear()
  client = null
  for (const [id, w] of waiting) {
    clearTimeout(w.timer)
    w.reject(new Error('the bridge gave its port back'))
    waiting.delete(id)
  }
  log(`gave the port back (${why})`)
}

/** Before a tool runs: be listening, and if the port is new, give the extension a moment to join. Returns a problem to tell the agent, or null. */
async function ensure() {
  lastUse = Date.now()
  if (!listen())
    return `Every bridge port (${FIRST}-${FIRST + COUNT - 1}) is held by another agent session, and none has let go yet (a bridge gives its port back after ${Math.round(IDLE_MS / 60000)} minutes without a tool call). Close a session you are not using, or try again shortly.`
  for (let i = 0; i < JOIN_MS / 500 && !client?.hello && Date.now() - acquiredAt < JOIN_MS + 8000; i++) await sleep(500)
  return null
}

listen()
// housekeeping: let go of an unused port; look again for a free one while none is held
setInterval(
  () => {
    if (server && Date.now() - lastUse > IDLE_MS && !waiting.size) release('idle')
    else if (!server && Date.now() - lastUse < IDLE_MS) listen()
  },
  Math.max(200, Math.min(30000, IDLE_MS / 3)),
)

const NOT_CONNECTED =
  'Chrome is not connected. Install the Zod Browser extension (chrome://extensions > Developer mode > Load unpacked > the extension/chrome folder), keep Chrome open, and it pairs with this bridge by itself within a few seconds.'
function relay(cmd, args = {}, timeoutMs = 30000) {
  if (!client?.hello) return Promise.reject(new Error(NOT_CONNECTED))
  const id = ++seq
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      waiting.delete(id)
      reject(new Error(`the browser did not answer in time (${cmd})`))
    }, timeoutMs)
    waiting.set(id, { resolve, reject, timer })
    try {
      client.ws.send(JSON.stringify({ id, cmd, args }))
    } catch (e) {
      clearTimeout(timer)
      waiting.delete(id)
      reject(e)
    }
  })
}

// ── the tools (the same names, commands and arguments as src/server/agent/browser.js) ─────────────────────────────────────────────────────
// props: "name:type" with n number, s string, b boolean, a array of numbers, o array of objects; a trailing "?" makes it optional.
const TAB = 'tabId:n?'
const TOOLS = [
  ['browser_status', null, '', 'Whether the Chrome extension is connected to this bridge.'],
  ['browser_tabs', 'tabs', '', "The tabs open in the person's browser: id, title, address, which is active."],
  [
    'browser_open',
    'open',
    'url:s foreground:b?',
    "Open an address in a new tab of YOUR OWN browser window and work in it. Returns its tab id. The window does not take the focus, and other agents have windows of their own, so many agents work in the same browser at once. foreground: true opens it in the person's window instead.",
    45000,
  ],
  [
    'browser_navigate',
    'navigate',
    `url:s? action:s? ${TAB}`,
    'Go to an address in a tab, or back, forward, reload with action.',
    45000,
  ],
  [
    'browser_snapshot',
    'snapshot',
    `${TAB} maxText:n? maxElements:n?`,
    'Read the page: its text and a numbered list of what can be clicked or typed into (use the numbers as ref), with names, state and place. Do this before acting. Every action already returns a short `after` snapshot.',
  ],
  [
    'browser_find',
    'find',
    `query:s limit:n? ${TAB}`,
    'Find text on the page (visible text, labels, placeholders) and get a ref for what holds it.',
  ],
  [
    'browser_wait_for',
    'waitfor',
    `text:s? textGone:s? selector:s? url:s? seconds:n? ${TAB}`,
    'Wait until the page shows text, loses textGone, has a CSS selector, or its address contains url (up to seconds, default 10, at most 20).',
    25000,
  ],
  ['browser_hover', 'hover', `ref:n ${TAB}`, 'Move the pointer over an element by its ref.'],
  [
    'browser_fill',
    'fill',
    `fields:o ${TAB}`,
    'Fill several form fields at once: fields is a list of { ref, value } or { ref, checked }.',
  ],
  [
    'browser_eval',
    'eval',
    `code:s ${TAB}`,
    'Run JavaScript inside the page (the body of an async function; `return` the result). It runs as the person, in their logged-in page.',
  ],
  ['browser_activate', 'activate', 'tabId:n', 'Bring a tab to the front and work in it.'],
  [
    'browser_screenshot',
    'screenshot',
    TAB,
    'A picture of the tab as it looks now (the browser window). Takes no focus: nothing the person is looking at changes.',
  ],
  [
    'browser_click',
    'click',
    `ref:n? x:n? y:n? picture:b? button:s? double:b? force:b? label:s? ${TAB}`,
    'Click an element by its ref (from browser_snapshot or browser_find), or at a point x, y. Returns the page after.',
  ],
  [
    'browser_type',
    'type',
    `ref:n text:s clear:b? submit:b? label:s? ${TAB}`,
    'Type into a field by its ref the way a keyboard does. clear (default) replaces; submit presses Enter afterwards.',
  ],
  [
    'browser_select',
    'select',
    `ref:n value:s ${TAB}`,
    'Choose an option in a dropdown by its ref, by value or visible text.',
  ],
  [
    'browser_press',
    'press',
    `key:s ${TAB}`,
    'Press a key or combination (Enter, Escape, Tab, ArrowDown, Control+a, ...) where the focus is.',
  ],
  [
    'browser_scroll',
    'scroll',
    `direction:s amount:n? ref:n? ${TAB}`,
    'Scroll: direction up, down, top, bottom, or "to" with a ref to bring that element into view.',
  ],
  [
    'browser_wait',
    'wait',
    `seconds:n ${TAB}`,
    'Wait up to 10 seconds for a page to settle, then say what is on screen.',
    15000,
  ],
  ['browser_close_tab', 'close', 'tabId:n', 'Close a tab.'],
  [
    'browser_tab_actions',
    'tabop',
    'op:s tabId:n index:n? windowId:n? zoom:n?',
    'Manage one tab: op pin, unpin, mute, unmute, duplicate, reload, discard, move (index, windowId) or zoom (zoom: 1 is normal).',
  ],
  [
    'browser_windows',
    'windows',
    'op:s windowId:n? url:s? state:s? width:n? height:n? left:n? top:n?',
    'Windows: op list, create, focus, state (normal, minimized, maximized, fullscreen), resize or close.',
  ],
  [
    'browser_tab_groups',
    'groups',
    'op:s tabIds:a? groupId:n? title:s? color:s? collapsed:b?',
    "Chrome's tab groups: op list, add, update or ungroup.",
  ],
  [
    'browser_bookmarks',
    'bookmarks',
    'op:s q:s? id:s? url:s? title:s? parentId:s? depth:n? limit:n?',
    'Bookmarks: op search, recent, tree, add, update or remove.',
  ],
  [
    'browser_history',
    'history',
    'op:s q:s? days:n? limit:n? url:s?',
    'History: op search (q, days, limit) or delete (url).',
  ],
  [
    'browser_downloads',
    'downloads',
    'op:s id:n? url:s? filename:s? q:s? limit:n?',
    'Downloads: op list, start, cancel, pause, resume, show or open.',
  ],
  [
    'browser_recently_closed',
    'recent',
    'op:s sessionId:s? limit:n?',
    'Recently closed tabs and windows: op list or restore.',
  ],
]
const KIND = { n: 'number', s: 'string', b: 'boolean', a: 'array', o: 'array' }
function schema(spec) {
  const properties = {}
  const required = []
  for (const p of spec.split(/\s+/).filter(Boolean)) {
    const [name, t] = p.split(':')
    const kind = t.replace('?', '')
    properties[name] =
      kind === 'a'
        ? { type: 'array', items: { type: 'number' } }
        : kind === 'o'
          ? { type: 'array', items: { type: 'object' } }
          : { type: KIND[kind] }
    if (!t.endsWith('?')) required.push(name)
  }
  return { type: 'object', properties, ...(required.length ? { required } : {}) }
}
const BY_NAME = new Map(TOOLS.map((t) => [t[0], t]))
const toolList = () => TOOLS.map(([name, , spec, description]) => ({ name, description, inputSchema: schema(spec) }))

const textOut = (v, isError = false) => ({
  content: [{ type: 'text', text: typeof v === 'string' ? v : JSON.stringify(v, null, 1) }],
  isError,
})
async function callTool(name, args = {}) {
  const t = BY_NAME.get(name)
  if (!t) return textOut({ error: `no tool ${name}` }, true)
  const [, cmd, , , ms] = t
  const problem = await ensure()
  if (!cmd)
    return textOut({
      connected: !!client?.hello,
      chrome: client?.hello || null,
      port: server ? PORT : null,
      hint: problem || (client?.hello ? '' : NOT_CONNECTED),
    })
  if (problem) return textOut({ error: problem }, true)
  try {
    const r = await relay(cmd, args, ms)
    if (cmd === 'screenshot' && r?.data)
      return {
        content: [
          {
            type: 'text',
            text: `The page ${r.url || ''}${r.viewport ? ` (the window is ${r.viewport.width} x ${r.viewport.height}; the picture is ${r.pictureScale || 1}x that)` : ''}:`,
          },
          { type: 'image', data: r.data, mimeType: r.mimeType || 'image/jpeg' },
        ],
      }
    return textOut(r)
  } catch (e) {
    return textOut({ error: e.message }, true)
  }
}

// ── MCP over stdio (newline-delimited JSON-RPC 2.0) ───────────────────────────────────────────────────────────────────────────────────────
const send = (o) => process.stdout.write(`${JSON.stringify(o)}\n`)
async function onRequest(m) {
  const { id, method, params } = m
  const reply = (result) => id !== undefined && send({ jsonrpc: '2.0', id, result })
  const fail = (code, message) => id !== undefined && send({ jsonrpc: '2.0', id, error: { code, message } })
  if (method === 'initialize')
    return reply({
      protocolVersion: params?.protocolVersion || '2025-03-26',
      capabilities: { tools: {} },
      serverInfo: { name: 'zod-browser', version: VERSION },
      instructions:
        'Controls the Chrome you are logged in to, through the Zod Browser extension. Call browser_snapshot before acting.',
    })
  if (method === 'ping') return reply({})
  if (method === 'tools/list') return reply({ tools: toolList() })
  if (method === 'tools/call') return reply(await callTool(params?.name, params?.arguments || {}))
  if (method?.startsWith('notifications/')) return
  fail(-32601, `unknown method ${method}`)
}
let buf = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', (chunk) => {
  buf += chunk
  let i
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim()
    buf = buf.slice(i + 1)
    if (!line) continue
    try {
      void onRequest(JSON.parse(line))
    } catch (e) {
      log('bad message:', e.message)
    }
  }
})
process.stdin.on('end', () => process.exit(0)) // the MCP client closed: stop, and free the port
process.stdin.on('close', () => process.exit(0))
for (const sig of ['SIGTERM', 'SIGHUP', 'SIGINT']) process.on(sig, () => process.exit(0)) // stopped from outside: stop cleanly, the port goes with the process
