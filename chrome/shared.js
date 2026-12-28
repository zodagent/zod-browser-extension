// ── Shared by the background, the popup and the side panel ─────────────────────────────────────────────────────────────────────────
// Finding what the extension takes commands from, with nothing to paste: a host answers /api/browser/hello on 127.0.0.1, and /api/browser gives this
// computer's extension the pairing token. Only this computer is ever asked.
//   8780-8789  the Zod daemon (the normal host: MCP server for agents, files, shell, routines, the link to the Zod web app)
//   8790-8799  the Zod desktop app (the older host; it answers with app: 'zod' and wins when both run)
export const DEFAULT_ADDRESS = 'http://127.0.0.1:8790'
export const PORTS = [
  ...Array.from({ length: 10 }, (_, i) => 8790 + i),
  ...Array.from({ length: 10 }, (_, i) => 8780 + i),
]

const timeout = (ms) => AbortSignal.timeout(ms)
const get = async (url, ms = 900) => {
  const r = await fetch(url, { signal: timeout(ms), cache: 'no-store' })
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return r.json()
}

export const settings = () =>
  chrome.storage.local.get({ address: DEFAULT_ADDRESS, token: '', paused: false, ticker: true, debugPictures: false, sharePage: true })

// the host to show in the side panel and the popup: the Zod app when it runs, else the daemon; { address, hello } or null
export async function findApp(saved) {
  return (await findAll(saved))[0] || null
}

// every host that answers (the Zod app first, then daemons), so the extension can be connected to all of them at once
// (the daemon says app: 'zod-bridge' and daemon: true; that name is the protocol's, kept so older daemons keep working)
export const kindOf = (hello) => (hello?.daemon ? 'daemon' : hello?.app === 'zod-bridge' ? 'bridge' : 'zod')
export async function findAll(saved) {
  const tries = [...new Set([saved, ...PORTS.map((p) => `http://127.0.0.1:${p}`)].filter(Boolean))]
  const hit = await Promise.all(
    tries.map((a) =>
      get(`${a.replace(/\/+$/, '')}/api/browser/hello`)
        .then((h) =>
          h && (h.app === 'zod' || h.app === 'zod-bridge') ? { address: a.replace(/\/+$/, ''), hello: h } : null,
        )
        .catch(() => null),
    ),
  )
  return hit.filter(Boolean).sort((x, y) => (y.hello.app === 'zod') - (x.hello.app === 'zod'))
}

/** Is version a newer than version b ("1.18.0" > "1.17.1")? */
export const newer = (a, b) => {
  const x = String(a).split('.').map(Number),
    y = String(b).split('.').map(Number)
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0)
  return false
}
