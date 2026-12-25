// ── Shared by the background, the popup and the side panel ─────────────────────────────────────────────────────────────────────────
// Finding the Zod app on this computer and pairing with it, with nothing to paste: the app answers /api/browser/hello on the first free port from
// 8790, and /api/browser gives this computer's extension the pairing token. Only this computer is ever asked.
export const DEFAULT_ADDRESS = 'http://127.0.0.1:8790'
// Zod's own app takes 8790-8799; each standalone bridge (extension/bridge, one per agent such as Claude Code) takes a free port from 8780-8789, so a running Zod app always wins
export const PORTS = [
  ...Array.from({ length: 10 }, (_, i) => 8790 + i),
  ...Array.from({ length: 10 }, (_, i) => 8780 + i),
]
export const DESKTOP_URL = 'https://github.com/zodagent/zodagent#setup-end-to-end'

const timeout = (ms) => AbortSignal.timeout(ms)
const get = async (url, ms = 900) => {
  const r = await fetch(url, { signal: timeout(ms), cache: 'no-store' })
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return r.json()
}

export const settings = () =>
  chrome.storage.local.get({ address: DEFAULT_ADDRESS, token: '', paused: false, ticker: true, debugPictures: false })

// the app to show in the side panel and the popup: the Zod app when it runs, else a bridge; { address, hello } or null
export async function findApp(saved) {
  return (await findAll(saved))[0] || null
}

// every host that answers (the Zod app first, then bridges), so the extension can be connected to all of them at once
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
