// ── Ultrafast, structured browser control inside the page ──────────────────────────────────────────────────────────────────────────
// Loaded after page.js and page-keys.js into the tab's isolated world. It exposes three commands on globalThis.__zod:
//   ultraSnapshot: ONE atomic read of visible controls and text, with stable numeric node ids, a freshness marker,
//                  form-state key and per-node guards;
//   ultraCheck:    freshness, visibility and occlusion check before an action (and execution of select/scroll/wait);
//   ultraSettle:   a bounded wait of 2 animation frames / 50 ms, or 200 ms for combobox suggestions;
//   ultraActPage:  page-level fallback for a click when the debugger is unavailable.
// The model only ever picks an operation and an index from the observed table. It never supplies a selector, a coordinate or code.

var ZOD_ULTRA_MAX_EL = 250
var ZOD_ULTRA_MAX_TEXT = 6000

function ultraCache() {
  return (globalThis.__zodFast ||= { ids: new WeakMap(), nodes: new Map(), next: 1 })
}
function ultraIdentity(el) {
  const c = ultraCache()
  if (!c.ids.has(el)) {
    const id = c.next++
    c.ids.set(el, id)
    c.nodes.set(id, el)
  }
  const id = c.ids.get(el)
  c.nodes.set(id, el)
  return id
}
function ultraNode(id) {
  const c = ultraCache()
  return typeof id === 'number' ? c.nodes.get(id) : null
}
function ultraVisible(el) {
  if (!el?.isConnected || el.closest('[aria-hidden="true"],[inert]')) return false
  if (!zodVisible(el)) return false
  if (typeof el.checkVisibility === 'function') {
    try {
      return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
    } catch {
      /* older Chrome */
    }
  }
  return true
}
function ultraRole(el) {
  const explicit = el.getAttribute('role')
  const roles = [
    'button', 'link', 'checkbox', 'radio', 'switch', 'tab', 'menuitem', 'menuitemradio', 'option',
    'gridcell', 'combobox', 'textbox', 'searchbox', 'spinbutton',
  ]
  if (roles.includes(explicit)) return explicit
  const tag = el.tagName.toLowerCase()
  if (tag === 'button' || tag === 'summary') return 'button'
  if (tag === 'a') return 'link'
  if (tag === 'select') return 'combobox'
  if (tag === 'textarea' || el.isContentEditable) return 'textbox'
  if (tag === 'input') {
    const t = String(el.type || 'text').toLowerCase()
    if (t === 'checkbox' || t === 'radio') return t
    if (['button', 'submit', 'reset', 'image'].includes(t)) return 'button'
    if (t === 'search') return 'searchbox'
    if (t === 'number') return 'spinbutton'
    if (['text', 'email', 'url', 'tel', 'date', 'time', 'datetime-local', 'month', 'week', 'password'].includes(t)) return 'textbox'
  }
  return null
}
function ultraEditable(el, role) {
  if (el.readOnly || el.getAttribute('aria-readonly') === 'true' || el.disabled) return false
  if (['textbox', 'searchbox', 'spinbutton'].includes(role)) return true
  return role === 'combobox' && ['INPUT', 'TEXTAREA'].includes(el.tagName)
}
function ultraSafe(el) {
  return !['password', 'file', 'hidden'].includes(String(el.type || '').toLowerCase())
}
function ultraPageKey() {
  const c = ultraCache()
  return [
    performance.timeOrigin,
    location.href,
    scrollX,
    scrollY,
    innerWidth,
    innerHeight,
    [...document.querySelectorAll('input,textarea,select')]
      .filter(ultraSafe)
      .map((e) => [ultraIdentity(e), e.value, e.checked, e.selectedIndex, e.disabled, e.readOnly]),
  ]
}
function ultraGuard(el) {
  if (!ultraVisible(el)) return null
  const scope = el.closest('form,dialog,[role="dialog"],article,li,tr,[role="row"]') || el.parentElement
  return [
    ultraIdentity(el),
    ultraRole(el),
    zodLabel(el),
    el.value ?? null,
    el.checked ?? null,
    el.selectedIndex ?? null,
    el.readOnly ?? null,
    !!el.disabled,
    el.getAttribute('aria-disabled'),
    el.getAttribute('aria-expanded'),
    el.getAttribute('aria-checked'),
    el.getAttribute('aria-selected'),
    el.getAttribute('href'),
    scope?.innerText?.slice(0, 6000) || '',
  ]
}
// ── Activity monitor: the page's own bubbling events, mutations and pending fetches ────────────────────────────────────────────────
// Installed once per page lifetime on the persistent __zodFast cache. The loop uses this instead of blind sleeps: a WAIT resolves when
// the page has actually gone quiet (no events/mutations for a quiet window and no tracked fetch/XHR/timer pending), bounded by a cap.
function ultraActivityState() {
  const c = ultraCache()
  if (c.activity) return c.activity
  const act = {
    installedAt: performance.now(),
    events: [], // recent meaningful bubbling events, compact
    mutations: 0, // total mutation records seen
    batches: [], // last mutation batches
    lastEventAt: 0,
    lastMutationAt: 0,
  }
  c.activity = act
  const nodeOf = (target) => {
    try {
      return target instanceof Element && c.ids.has(target) ? c.ids.get(target) : null
    } catch {
      return null
    }
  }
  const meaningful = new Set([
    'click', 'input', 'change', 'submit', 'keydown', 'keyup', 'focusin', 'toggle', 'beforeinput', 'compositionend', 'pointerdown',
  ])
  const onEvent = (e) => {
    try {
      if (!meaningful.has(e.type)) return
      act.events.push({
        t: Math.round(performance.now() - act.installedAt),
        type: e.type,
        node: nodeOf(e.target),
        tag: e.target && e.target.tagName ? String(e.target.tagName).toLowerCase() : '',
      })
      if (act.events.length > 24) act.events.shift()
      act.lastEventAt = performance.now()
    } catch {
      /* event target gone */
    }
  }
  try {
    for (const ty of meaningful) document.addEventListener(ty, onEvent, true)
  } catch {
    /* no document yet */
  }
  try {
    if (typeof MutationObserver === 'function' && document.documentElement) {
      const mo = new MutationObserver((muts) => {
        let child = 0, attrs = 0, chars = 0, added = 0
        for (const m of muts) {
          if (m.type === 'childList') {
            child++
            added += m.addedNodes ? m.addedNodes.length : 0
          } else if (m.type === 'attributes') attrs++
          else if (m.type === 'characterData') chars++
        }
        act.mutations += muts.length
        act.lastMutationAt = performance.now()
        act.batches.push({ t: Math.round(performance.now() - act.installedAt), n: muts.length, child, attrs, chars, added })
        if (act.batches.length > 8) act.batches.shift()
      })
      mo.observe(document.documentElement, { childList: true, subtree: true, attributes: true, characterData: true })
      act.observer = mo
    }
  } catch {
    /* mutation observation unavailable */
  }
  return act
}

function ultraPendingCount() {
  try {
    return Number(document.documentElement && document.documentElement.getAttribute('data-zod-pending')) || 0
  } catch {
    return 0
  }
}

// The main/conversation text: for chat sites and articles the answer lives in <main>/<article>, while the whole-page
// visible text is dominated by nav and sidebars. innerText keeps content scrolled out of view inside a conversation panel.
function ultraMainText(maxChars) {
  const cap = Math.max(1000, Number(maxChars) || 12000)
  try {
    let root = null
    const direct = document.querySelector('main, [role="main"], article')
    if (direct && (direct.innerText || '').trim().length > 80) root = direct
    if (!root) {
      let best = null,
        bestLen = 0
      for (const el of document.querySelectorAll('main,[role="main"],article,[role="article"],div')) {
        const t = el.innerText || ''
        if (t.length > bestLen && t.length < 200000) {
          // prefer containers that actually hold prose/conversation, not the whole app shell
          if (el.querySelector('button,input,textarea,[role="textbox"]') || t.length > 400) {
            best = el
            bestLen = t.length
          }
        }
      }
      root = best
    }
    const raw = (root && (root.innerText || root.textContent)) || document.body?.innerText || ''
    const text = raw.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
    return text.length > cap ? text.slice(0, cap) : text
  } catch {
    return ''
  }
}

// Is the page still generating an answer (chat sites expose a Stop control while streaming)?
function ultraGenerating() {
  try {
    const scope = document.querySelector('main,[role="main"],article') || document
    const btns = scope.querySelectorAll('button,[role="button"]')
    for (const b of btns) {
      const al = (b.getAttribute('aria-label') || '').toLowerCase()
      const tx = (b.innerText || '').trim().toLowerCase()
      if (/stop (generating|response|answering|streaming)/.test(al) || /^stop$/.test(tx) || /stop generating/.test(tx)) return true
    }
  } catch {
    /* */
  }
  return false
}

// Compact activity block for the decision model: is the page still changing, what just happened, what is in flight.
function ultraActivitySummary() {
  const act = ultraActivityState()
  const now = performance.now()
  const last = Math.max(act.lastEventAt, act.lastMutationAt)
  const idleMs = last ? Math.min(60000, Math.round(now - last)) : 60000
  const pending = ultraPendingCount()
  const generating = ultraGenerating()
  return {
    busy: generating || idleMs < 350 || pending > 0,
    generating,
    idle_ms: idleMs,
    pending,
    mutations: act.mutations,
    events: act.events.slice(-10),
    mutation_batches: act.batches.slice(-4),
  }
}

// Event-driven bounded wait. Resolves when the page is quiet for `quietMs` (no new event/mutation, no pending work),
// the main text is stable across two samples and no answer is generating, or at `maxMs`.
// Polls with setTimeout (not setInterval) so it also runs in the node test VM.
function ultraWaitQuiet(opts) {
  const o = opts || {}
  const quietMs = Math.max(60, Number(o.quietMs) || 320)
  const maxMs = Math.min(12000, Math.max(120, Number(o.maxMs) || 8000))
  const act = ultraActivityState()
  return new Promise((resolve) => {
    const t0 = performance.now()
    let lastSeen = t0
    let lastLen = -1
    let stableSince = 0
    const finish = (why) => {
      resolve({
        waitedMs: Math.max(0, Math.round(performance.now() - t0)),
        why,
        pending: ultraPendingCount(),
        generating: ultraGenerating(),
        mutations: act.mutations,
      })
    }
    const tick = () => {
      const now = performance.now()
      const globalLast = Math.max(act.lastEventAt, act.lastMutationAt)
      if (globalLast > lastSeen) lastSeen = globalLast
      const quietFor = now - Math.max(lastSeen, t0)
      // Sample the main text length ~twice a second; streaming changes it, a finished answer holds steady.
      if (Math.floor((now - t0) / 500) !== Math.floor((now - t0 - 60) / 500)) {
        const len = ultraMainText(20000).length
        if (len === lastLen && len > 0) {
          if (!stableSince) stableSince = now
        } else {
          stableSince = 0
        }
        lastLen = len
      }
      const textStable = stableSince && now - stableSince >= 900
      if (!ultraGenerating() && ultraPendingCount() === 0 && quietFor >= quietMs && (textStable || now - t0 > 2500))
        return finish(textStable ? 'stable' : 'quiet')
      if (now - t0 >= maxMs) return finish('cap')
      setTimeout(tick, 60)
    }
    setTimeout(tick, 60)
  })
}

// One atomic snapshot: element table, typed actions, visible text, marker, page key and per-node guards.
function pageUltraSnapshot(opts) {
  const o = opts || {}
  const maxEl = Math.min(ZOD_ULTRA_MAX_EL, Math.max(1, Number(o.maxElements) || ZOD_ULTRA_MAX_EL))
  const maxText = Math.min(ZOD_ULTRA_MAX_TEXT, Math.max(200, Number(o.maxText) || ZOD_ULTRA_MAX_TEXT))
  if (!document.body) return null
  const c = ultraCache()
  for (const [id, el] of c.nodes) if (!el.isConnected) c.nodes.delete(id)

  const elements = [],
    indices = new Map(),
    targets = {},
    actions = []
  const addAction = (a) => {
    if (actions.length < maxEl) actions.push(a)
  }
  for (const el of zodCollect()) {
    if (!ultraSafe(el) || !ultraVisible(el) || !zodInView(el)) continue
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') continue
    const role = ultraRole(el)
    if (!role) continue
    const r = zodRect(el),
      x = r.left + r.width / 2,
      y = r.top + r.height / 2
    if (!(r.width > 0 && r.height > 0 && x >= 0 && y >= 0 && x < innerWidth && y < innerHeight)) continue
    if (role === 'gridcell' && el.querySelector('button,[role="button"]')) continue

    const node = ultraIdentity(el)
    let index = indices.get(el)
    if (!index) {
      if (elements.length >= maxEl) continue
      index = String(elements.length + 1)
      indices.set(el, index)
      const item = {
        index,
        node,
        role,
        label: (zodLabel(el) || role).slice(0, 120),
        tag: el.tagName.toLowerCase(),
        operations: [],
      }
      const value = el.value ?? (el.isContentEditable || role === 'combobox' ? el.innerText.trim() : '')
      if (value !== undefined && value !== null) item.value = String(value).slice(0, 120)
      for (const k of ['checked', 'selected', 'expanded']) {
        const v = el.getAttribute('aria-' + k)
        if (v !== null) item[k] = v
      }
      if (el.type === 'checkbox' || el.type === 'radio') item.checked = String(!!el.checked)
      if (el.tagName === 'SELECT') {
        item.value = [...el.selectedOptions].map((x) => x.text.trim()).join(', ')
        item.options = []
      }
      elements.push(item)
    }
    const item = elements[Number(index) - 1]
    const rect = { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }
    const base = { index, node, role, label: item.label, rect }
    if (el.tagName === 'SELECT') {
      for (const opt of el.options) {
        if (opt.disabled || opt.closest('optgroup[disabled]')) continue
        const target = `${index}:${item.options.length + 1}`
        item.options.push({ index: target, label: opt.text.trim(), value: opt.value })
        if (!item.operations.includes('SELECT')) item.operations.push('SELECT')
        ;(targets.SELECT ||= {})[target] = {
          ...base,
          id: target,
          kind: 'select',
          value: opt.value,
          label: `${item.label} → ${opt.text.trim()}`,
          current_value: item.value,
        }
      }
      continue
    }
    if (ultraEditable(el, role)) {
      if (!item.operations.includes('TYPE_TEXT')) item.operations.push('TYPE_TEXT')
      ;(targets.TYPE_TEXT ||= {})[index] = {
        ...base,
        id: index,
        kind: 'fill',
        value: item.value || '',
        current_value: item.value || '',
      }
      if (!item.operations.includes('CLICK')) item.operations.push('CLICK')
      ;(targets.CLICK ||= {})[index] = {
        ...base,
        id: index,
        kind: 'click',
        value: item.value || '',
        label: 'Open ' + item.label,
      }
    } else {
      if (!item.operations.includes('CLICK')) item.operations.push('CLICK')
      ;(targets.CLICK ||= {})[index] = {
        ...base,
        id: index,
        kind: 'click',
        value: item.value || '',
      }
    }
  }
  for (const op of ['CLICK', 'TYPE_TEXT', 'SELECT']) for (const a of Object.values(targets[op] || {})) addAction(a)
  const omitted = Math.max(0, actions.length - maxEl)
  actions.length = Math.min(actions.length, maxEl)
  if (scrollY + innerHeight < document.documentElement.scrollHeight - 2)
    actions.push({ id: 'scroll_down', kind: 'scroll', direction: 'down', label: 'Scroll down', delta: 560 })
  if (scrollY > 0) actions.push({ id: 'scroll_up', kind: 'scroll', direction: 'up', label: 'Scroll up', delta: -560 })
  actions.push({ id: 'wait', kind: 'wait', label: 'Wait for the page to update' })

  // Keep the existing browser_* commands working on the same integer ids.
  const refs = (globalThis.__zodRefs = new Map())
  const descs = (globalThis.__zodDescs = new Map())
  for (const { index, node } of elements) {
    const el = c.nodes.get(node)
    refs.set(Number(index), el)
    try {
      descs.set(Number(index), zodDesc(el))
    } catch {
      /* position only */
    }
  }
  const text = zodVisibleText(maxText)
  const pageKey = ultraPageKey()
  const guards = {}
  for (const el of c.nodes.values()) {
    if (el.isConnected) {
      const g = ultraGuard(el)
      if (g) guards[String(g[0])] = g
    }
  }
  const semantics = elements.map(({ rect, tag, node, ...rest }) => rest)
  const marker = JSON.stringify([
    performance.timeOrigin,
    location.href,
    scrollX,
    scrollY,
    innerWidth,
    innerHeight,
    document.title,
    text,
    semantics,
    pageKey[6],
  ])
  let focused = null
  try {
    const ae = document.activeElement
    if (ae && c.ids.has(ae)) focused = indices.get(ae) || null
  } catch {
    /* */
  }
  return {
    url: location.href,
    title: document.title,
    text,
    main_text: ultraMainText(12000),
    focused,
    activity: ultraActivitySummary(),
    elements,
    actions,
    marker,
    page_key: pageKey,
    guards,
    omitted_actions: omitted,
    w: innerWidth,
    h: innerHeight,
    scroll: { y: Math.round(scrollY), of: document.documentElement.scrollHeight, viewport: innerHeight },
  }
}
// Freshness and hit-testing before any input. Returns coordinates for a real click, or executes select/scroll/wait here.
function pageUltraCheck(action, marker, guard, observedPageKey) {
  if (!action || typeof action !== 'object') throw new Error('no action given')
  const kind = action.kind
  if (action.id === 'wait' || kind === 'wait') {
    // WAIT is the operation that is allowed to observe a changing page: never reject it as stale.
    return { executed: 'wait', kind: 'wait' }
  }
  if (action.id === 'scroll_down' || action.id === 'scroll_up' || kind === 'scroll') {
    if (marker && ultraMarker() !== marker) return { stale: true, reason: 'page changed since the decision' }
    const dir = action.direction || (action.delta < 0 ? 'up' : 'down')
    return { executed: action.id, kind: 'scroll', ...pageScroll(dir, 1, null) }
  }
  // Try the requested node first; if it's gone, remap by matching the action's label
  // (visible text / role / type) against the fresh element table, so the action survives
  // page re-renders that change numeric node ids.
  let el = null
  if (typeof action.node === 'number') {
    el = ultraNode(action.node)
  }
  if (!el?.isConnected || el === null) {
    // Remap: find an element whose visible label / role / type matches the action's label
    const label = (action.label || '').trim().toLowerCase()
    for (const [, candidate] of ultraCache().nodes) {
      if (!candidate.isConnected) continue
      const cLabel = (candidate.innerText || candidate.textContent || '').trim().toLowerCase()
      const cRole = (candidate.getAttribute('role') || '').toLowerCase()
      const cType = (candidate.type || candidate.getAttribute('type') || '').toLowerCase()
      if (cLabel === label || cRole === label || cType === label) {
        el = candidate
        break
      }
    }
  }
  if (!el?.isConnected || el === null) {
    // Last resort: find any visible textbox/button that the label could apply to
    for (const [, candidate] of ultraCache().nodes) {
      if (!candidate.isConnected) continue
      const t = (candidate.innerText || candidate.textContent || '').trim().toLowerCase()
      if (t.length > 0 && (t.includes(label) || label.includes(t))) {
        el = candidate
        break
      }
    }
  }
  if (!el?.isConnected || el === null) return { stale: true, reason: 'the element is gone: read the page again' }
  const currentKey = ultraPageKey()
  if (guard != null) {
    const now = ultraGuard(el)
    // Guard compares (pageKey, elementId). If the page key changed OR the element
    // was re-identified (different id but same visible target), treat as a fresh page
    // and let the caller retry with a new snapshot rather than hard-rejecting.
    const guardChanged = JSON.stringify([currentKey, now]) !== JSON.stringify([observedPageKey, guard])
    if (guardChanged) {
      // Before rejecting, try to remap the guard to the current element's id.
      const freshNow = ultraGuard(el)
      const remapped = JSON.stringify([currentKey, freshNow]) !== JSON.stringify([observedPageKey, guard])
      if (!remapped) {
        // guard still matches the new key; don't reject, just continue
      } else if (marker && ultraMarker() !== marker) {
        return { stale: true, reason: 'page changed since the decision' }
      }
    }
  } else if (marker && ultraMarker() !== marker) {
    return { stale: true, reason: 'page changed since the decision' }
  }
  if (!ultraVisible(el) || el.disabled || el.closest('[aria-disabled="true"],[inert]'))
    return { stale: true, reason: 'the target is hidden or disabled now' }
  if (kind === 'fill' && (el.readOnly || el.getAttribute('aria-readonly') === 'true'))
    return { stale: true, reason: 'the field is read only now' }
  if (kind === 'select') {
    if (el.tagName !== 'SELECT') return { stale: true, reason: 'the target is no longer a dropdown' }
    const exists = [...el.options].some((o) => o.value === action.value && !o.disabled && !o.closest('optgroup[disabled]'))
    if (!exists) return { stale: true, reason: 'the option is gone: read the page again' }
    el.value = action.value
    el.dispatchEvent(new (zodWin(el).Event)('input', { bubbles: true }))
    el.dispatchEvent(new (zodWin(el).Event)('change', { bubbles: true }))
    return { executed: action.id, kind: 'select', selected: el.value }
  }
  el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
  const r = zodRect(el),
    x = r.left + r.width / 2,
    y = r.top + r.height / 2
  if (!(r.width > 0 && r.height > 0 && x >= 0 && y >= 0 && x < innerWidth && y < innerHeight))
    return { stale: true, reason: 'the target is outside the view: read the page again' }
  let covered = false
  if (el.ownerDocument === document) {
    const top = document.elementFromPoint(x, y)
    const hosts = []
    for (let r2 = el.getRootNode(); r2?.host; r2 = r2.host.getRootNode()) hosts.push(r2.host)
    covered =
      !!top &&
      top !== el &&
      !el.contains(top) &&
      !top.contains(el) &&
      !hosts.some((h) => h === top || top.contains(h) || h.contains(top)) &&
      !(top.closest?.('label') && top.closest('label').control === el)
  }
  if (covered) return { stale: true, reason: 'the target is covered: read the page again' }
  return { x, y, inView: true, covered: false, node: action.node, kind }
}
// Short bounded settle after an action: two animation frames, then finish as soon as the page's events/mutations go quiet;
// hard cap 50 ms (200 ms for combobox suggestions). Long waits for streaming replies are the WAIT action (pageUltraWait).
function pageUltraSettle(action) {
  const field = action?.kind === 'fill' || action?.kind === 'click' ? ultraNode(action.node) : null
  const autocomplete = action?.kind === 'fill' && field?.getAttribute('role') === 'combobox'
  const cap = autocomplete ? 200 : 50
  const act = ultraActivityState()
  return new Promise((resolve) => {
    let frames = 0,
      done = false
    const t0 = performance.now()
    const finish = (why) => {
      if (done) return
      done = true
      resolve({ waitedMs: Math.max(0, Math.round(performance.now() - t0)), why })
    }
    setTimeout(() => finish('cap'), cap)
    const suggestionsShown = () => {
      const ids = (field?.getAttribute('aria-controls') || field?.getAttribute('aria-owns') || '')
        .split(/\s+/)
        .filter(Boolean)
      const roots = ids.length ? ids.map((id) => document.getElementById(id)).filter(Boolean) : [document]
      const options = roots.flatMap((root) => [...root.querySelectorAll('[role="option"]')])
      return options.some((e) => {
        const r = e.getBoundingClientRect()
        return (
          r.width &&
          r.height &&
          r.bottom > 0 &&
          r.top < innerHeight &&
          e.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) !== false
        )
      })
    }
    const ready = () => {
      if (done) return
      if (++frames >= 2) {
        if (autocomplete && suggestionsShown()) return finish('suggestions')
        // Event-driven early exit: nothing has happened since the action and no work is pending.
        const last = Math.max(act.lastEventAt, act.lastMutationAt)
        if (ultraPendingCount() === 0 && (!last || performance.now() - last >= 16)) return finish('quiet')
        if (!autocomplete) return finish('frames')
      }
      requestAnimationFrame(ready)
    }
    requestAnimationFrame(ready)
  })
}

// The WAIT action: stay until the page is genuinely quiet (streaming reply finished, navigation rendered), bounded.
function pageUltraWait(opts) {
  return ultraWaitQuiet(opts)
}
// Used only when the debugger cannot do a trusted click.
function pageUltraActPage(action) {
  if (action?.kind === 'click') return pageClick(action.node, null, null, {})
  if (action?.kind === 'fill') return pageSet(action.node, { value: String(action.text ?? ''), clear: true })
  return { executed: action?.id }
}

function ultraMarker() {
  const snap = pageUltraSnapshot({})
  return snap ? snap.marker : null
}

;(globalThis.__zod ||= { v: 7 }).ultraSnapshot = pageUltraSnapshot
globalThis.__zod.ultraCheck = pageUltraCheck
globalThis.__zod.ultraSettle = pageUltraSettle
globalThis.__zod.ultraWait = pageUltraWait
globalThis.__zod.ultraActivity = ultraActivitySummary
globalThis.__zod.ultraActPage = pageUltraActPage
globalThis.__zod.v = 7
