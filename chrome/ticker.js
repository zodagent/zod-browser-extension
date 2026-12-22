// ── The Zod tab on every website ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// A small tab on the right edge of the page (drag it up or down). It shows whether Zod is connected, says in a line what the agent is doing in this
// page while it works ("Clicking Submit…"), and opens the Zod side panel. It lives in a shadow root, so the page's styles cannot reach it and it
// does not touch the page. The popup can hide it; it is never put on Zod's own pages.
;(() => {
  if (window.top !== window || window.__zodTicker || !document.documentElement) return
  if (/^(chrome|chrome-extension|edge|about|devtools):/.test(location.protocol)) return
  window.__zodTicker = true
  let host,
    root,
    tab,
    line,
    hideT,
    stopMark = null
  const css = `
    :host { all: initial } * { box-sizing: border-box; font: 12.5px/1.35 system-ui, -apple-system, 'Segoe UI', sans-serif }
    .wrap { position: fixed; right: 0; top: 40%; z-index: 2147483646; display: flex; align-items: center; gap: 8px; flex-direction: row-reverse; pointer-events: none }
    .tab { pointer-events: auto; position: relative; display: grid; place-items: center; width: 46px; height: 58px; border-radius: 18px 0 0 18px; background: linear-gradient(160deg, rgba(34,36,42,.94), rgba(20,21,25,.94)); border: 1px solid rgba(255,255,255,.14); border-right: 0; box-shadow: 0 6px 22px rgba(0,0,0,.38), inset 0 1px 0 rgba(255,255,255,.08); -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px); cursor: pointer; opacity: .82; transform: translateX(8px); transition: opacity .18s, transform .22s cubic-bezier(.2,.8,.2,1), box-shadow .2s; user-select: none; touch-action: none }
    .tab:hover, .tab:focus-visible, .wrap.live .tab { opacity: 1; transform: none; box-shadow: 0 8px 28px rgba(0,0,0,.45), 0 0 0 1px rgba(29,143,255,.35), inset 0 1px 0 rgba(255,255,255,.1); outline: 0 }
    .tab svg { width: 28px; height: 31px; display: block; pointer-events: none }
    .tab path { fill: #22c55e; transition: fill .4s } .tab.off path { fill: #ef4444 } .tab svg { filter: drop-shadow(0 1px 5px rgba(34,197,94,.5)) } .tab.off svg { filter: drop-shadow(0 1px 5px rgba(239,68,68,.5)) }
    .tab:hover, .tab:focus-visible, .wrap.live .tab { box-shadow: 0 8px 28px rgba(0,0,0,.45), 0 0 0 1px rgba(34,197,94,.4), inset 0 1px 0 rgba(255,255,255,.1) } .tab.off:hover, .tab.off:focus-visible { box-shadow: 0 8px 28px rgba(0,0,0,.45), 0 0 0 1px rgba(239,68,68,.4), inset 0 1px 0 rgba(255,255,255,.1) }
    .tab.work::after { content: ''; position: absolute; inset: -1px 0 -1px -1px; border-radius: inherit; border: 1px solid rgba(34,197,94,.75); animation: ring 1.4s ease-out infinite; pointer-events: none }
    @keyframes ring { from { opacity: .9; transform: scale(1) } to { opacity: 0; transform: scale(1.18) } }
    .line { pointer-events: auto; max-width: 300px; padding: 8px 14px; border-radius: 14px; background: linear-gradient(160deg, rgba(34,36,42,.95), rgba(20,21,25,.95)); color: #f2f3f5; border: 1px solid rgba(255,255,255,.14); box-shadow: 0 6px 22px rgba(0,0,0,.38); -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px); opacity: 0; transform: translateX(10px) scale(.97); transition: opacity .2s, transform .22s cubic-bezier(.2,.8,.2,1); white-space: nowrap; overflow: hidden; text-overflow: ellipsis }
    .wrap.live .line { opacity: 1; transform: none } .line b { color: #5aa9ff; font-weight: 600; margin-right: .25em }
    @media (prefers-reduced-motion: reduce) { * { transition: none !important; animation: none !important } }`
  const build = (top) => {
    host = document.createElement('div')
    host.id = 'zod-ticker-host'
    root = host.attachShadow({ mode: 'closed' })
    root.innerHTML =
      '<style>' +
      css +
      '</style><div class="wrap" style="top:' +
      top +
      'px"><div class="tab off" role="button" tabindex="0" aria-label="Open Zod" title="Zod: green is connected, red is not. Click to open the side panel; drag to move"><svg viewBox="96 76 320 360" aria-hidden="true"><path fill="#1d8fff" fill-rule="evenodd" d=""/></svg></div><div class="line" role="status" aria-live="polite"></div></div>'
    const wrap = root.querySelector('.wrap')
    tab = root.querySelector('.tab')
    line = root.querySelector('.line')
    // the logo moves as it does in the app: a hexagon that now and then turns into another polygon and back
    const mark = root.querySelector('path'),
      M = globalThis.__zodMark
    if (M)
      stopMark = M.runMarkLoop(({ outerPts, innerPts }) => mark.setAttribute('d', M.markPathD(outerPts, innerPts)), {
        reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
      }).stop
    else mark.setAttribute('d', 'M256 91 398.9 173.5 398.9 338.5 256 421 113.1 338.5 113.1 173.5Z')
    // click opens the panel; dragging the tab moves it along the edge (its place is remembered)
    let drag = null
    tab.addEventListener('pointerdown', (e) => {
      drag = { y: e.clientY, top: wrap.getBoundingClientRect().top, moved: null }
      tab.setPointerCapture(e.pointerId)
    })
    tab.addEventListener('pointermove', (e) => {
      if (!drag) return
      if (drag.moved == null && Math.abs(e.clientY - drag.y) < 5) return
      const t = Math.max(8, Math.min(innerHeight - 50, drag.top + e.clientY - drag.y))
      wrap.style.top = `${t}px`
      drag.moved = t
    })
    tab.addEventListener('pointerup', () => {
      const d = drag
      drag = null
      if (!d) return
      if (d.moved != null) chrome.storage.local.set({ tickerTop: Math.round(d.moved) })
      else openPanel()
    })
    tab.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        openPanel()
      }
    })
    document.documentElement.appendChild(host)
  }
  const openPanel = () =>
    chrome.runtime.sendMessage({ type: 'open-panel' }, (r) => {
      void chrome.runtime.lastError
      if (!r?.ok) say('<b>Zod</b> use the toolbar icon or press Alt+Z to open the panel', 4000)
    })
  const say = (html, ms) => {
    if (!line) return
    line.innerHTML = html
    root.querySelector('.wrap').classList.add('live')
    clearTimeout(hideT)
    hideT = setTimeout(() => root.querySelector('.wrap').classList.remove('live'), ms)
  }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
  // no dot: the logo is the light (green connected, red not); a ring around it means the agent is working
  const status = (st) => {
    if (tab) {
      tab.classList.toggle('off', !st?.connected)
      tab.classList.remove('work')
    }
  }
  const stop = () => {
    if (stopMark) {
      stopMark()
      stopMark = null
    }
    if (host) {
      host.remove()
      host = null
    }
  }
  const start = async () => {
    const c = await chrome.storage.local.get({ ticker: true, tickerTop: Math.round(innerHeight * 0.4) })
    if (!c.ticker) return stop()
    if (!host) build(c.tickerTop)
    chrome.runtime.sendMessage({ type: 'state' }, (st) => {
      void chrome.runtime.lastError
      status(st)
    })
  }
  chrome.runtime.onMessage.addListener((m) => {
    if (!m) return
    if (m.type === 'zod-panel-open') window.postMessage({ zodExt: 'panel-open' }, '*')
    if (m.type === 'zod-activity') {
      if (tab) {
        tab.classList.remove('off')
        tab.classList.add('work')
      }
      say(`<b>Zod</b> ${esc(m.text)}`, 4000)
    }
    if (m.type === 'zod-idle') {
      chrome.runtime.sendMessage({ type: 'state' }, (st) => {
        void chrome.runtime.lastError
        status(st)
      })
      say(`<b>Zod</b> ${esc(m.text || 'done')}`, 2200)
    }
  })
  chrome.storage.onChanged.addListener((ch) => {
    if (ch.ticker) void start()
  })
  void start()
})()
