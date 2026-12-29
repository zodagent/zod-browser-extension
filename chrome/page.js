// ── What runs INSIDE the page ─────────────────────────────────────────────────────────────────────────────────────────────────────
// A plain script, put into the tab once per page by background.js (chrome.scripting.executeScript({ files: ['page.js', 'page-keys.js'] })) in the
// extension's own isolated world, so it shares helpers but never touches the page's own variables. It defines globalThis.__zod, the
// commands background.js calls by name. The refs the agent clicks by live in globalThis.__zodRefs (a Map from number to element) and
// reach into open shadow roots and same-origin frames; a ref is valid until the next browser_snapshot or browser_find renumbers them.
// Every function is declared with `function` or `var` so the script can be put in again without an error.

var ZOD_SEL =
  'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=link],[role=tab],[role=menuitem],[role=menuitemcheckbox],[role=menuitemradio],[role=checkbox],[role=switch],[role=option],[role=radio],[role=combobox],[role=listbox],[role=textbox],[role=searchbox],[role=slider],[role=spinbutton],[role=treeitem],[onclick],[contenteditable=""],[contenteditable=true],[contenteditable=plaintext-only],[tabindex]:not([tabindex="-1"])'

function zodRefs() {
  return globalThis.__zodRefs || (globalThis.__zodRefs = new Map())
}
function zodDescs() {
  return globalThis.__zodDescs || (globalThis.__zodDescs = new Map())
}
function zodDesc(el) {
  return {
    tag: el.tagName.toLowerCase(),
    label: zodLabel(el),
    role: el.getAttribute('role') || '',
    type: el.type || '',
  }
}
// a ref names an element; when the page drew it again (a framework replaces the element when it re-renders) the ref still means the same thing: it is found again by what it is
function zodEl(ref) {
  const n = Number(ref),
    refs = zodRefs(),
    el = refs.get(n)
  if (el?.isConnected) return el
  const d = zodDescs().get(n)
  if (d?.label) {
    const hits = zodCollect().filter(
      (e) => e.isConnected && zodVisible(e) && e.tagName.toLowerCase() === d.tag && zodLabel(e) === d.label,
    )
    const pick = hits.find((e) => (e.getAttribute('role') || '') === d.role && (e.type || '') === d.type) || hits[0]
    if (pick) {
      refs.set(n, pick)
      return pick
    }
  }
  throw new Error(`no element ${ref}: read the page again (browser_snapshot)`)
}
function zodWin(el) {
  return el.ownerDocument?.defaultView || window
}
function zodText(s, n) {
  return String(s || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n || 80)
}
// the iframes between the top document and the one `el` is in, outermost first
function zodFrames(el) {
  const out = []
  let w = zodWin(el)
  while (w !== window && w.frameElement) {
    out.unshift(w.frameElement)
    w = w.parent
  }
  return out
}
// where an element is, in the TOP window's viewport (an element inside a frame is offset by the frame)
function zodRect(el) {
  const r = el.getBoundingClientRect()
  let x = r.left,
    y = r.top
  for (const f of zodFrames(el)) {
    const fr = f.getBoundingClientRect()
    x += fr.left
    y += fr.top
  }
  return { left: x, top: y, width: r.width, height: r.height, right: x + r.width, bottom: y + r.height }
}
function zodVisible(el) {
  const r = el.getBoundingClientRect()
  if (!(r.width > 1 && r.height > 1)) return false
  const s = zodWin(el).getComputedStyle(el)
  return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) !== 0
}
function zodInView(el) {
  const r = zodRect(el)
  return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth
}
// what a person would call the element: its accessible name first (aria-label, aria-labelledby, its <label>), then its own text or picture
function zodLabel(el) {
  const doc = el.ownerDocument,
    tag = el.tagName.toLowerCase()
  const byIds = (ids) =>
    String(ids || '')
      .split(/\s+/)
      .filter(Boolean)
      .map((id) => {
        const x = doc.getElementById(id)
        return x ? x.innerText || x.textContent : ''
      })
      .join(' ')
  const labels = el.labels?.length ? [...el.labels].map((l) => l.innerText || l.textContent).join(' ') : ''
  const own =
    tag === 'select' || tag === 'input' || tag === 'textarea'
      ? ''
      : el.innerText || (tag === 'svg' ? '' : el.textContent)
  let pic = ''
  if (el.querySelector) {
    const p = el.querySelector('img[alt],svg title,[aria-label]')
    if (p) pic = p.getAttribute('alt') || p.getAttribute('aria-label') || p.textContent
  }
  const tries = [
    el.getAttribute('aria-label'),
    byIds(el.getAttribute('aria-labelledby')),
    labels,
    own,
    pic,
    el.placeholder,
    el.title,
    el.getAttribute('alt'),
    tag === 'input' && /^(submit|button|reset)$/i.test(el.type || '') ? el.value : '',
    el.getAttribute('name'),
    el.id,
  ]
  for (const t of tries) {
    const s = zodText(t, 80)
    if (s) return s
  }
  return ''
}
// every element that can be clicked or typed into, in the page, its open shadow roots and its same-origin frames
function zodCollect() {
  const found = []
  let scanned = 0
  const walk = (root) => {
    for (const el of root.querySelectorAll(ZOD_SEL)) found.push(el)
    for (const el of root.querySelectorAll('*')) {
      if (++scanned > 40000) return
      if (el.shadowRoot) walk(el.shadowRoot)
      else if (el.tagName === 'IFRAME' || el.tagName === 'FRAME') {
        let d = null
        try {
          d = el.contentDocument
        } catch {
          d = null
        }
        if (d?.body) walk(d)
      }
    }
  }
  walk(document)
  return found
}
// the documents on the page: the top one and every same-origin frame (with the frame element that holds it)
function zodDocs() {
  const out = [{ doc: document, frame: null }]
  for (const f of document.querySelectorAll('iframe,frame')) {
    let d = null
    try {
      d = f.contentDocument
    } catch {
      d = null
    }
    if (d?.body) out.push({ doc: d, frame: f })
  }
  return out
}
function zodFullText(max) {
  let t = document.body ? document.body.innerText : ''
  for (const { doc, frame } of zodDocs().slice(1)) {
    const s = doc.body.innerText
    if (s?.trim()) t += `\n\n[frame ${zodText(frame.title || frame.name || frame.src, 60)}]\n${s}`
  }
  return t.replace(/\n{3,}/g, '\n\n').slice(0, max)
}
// the text that is on screen right now (what a person sees after an action), rather than the top of the page
function zodVisibleText(max) {
  const parts = []
  let n = 0
  for (const { doc } of zodDocs()) {
    if (!doc.body) continue
    const w = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT)
    for (let t = w.nextNode(); t && n < max; t = w.nextNode()) {
      const s = zodText(t.nodeValue, 500)
      if (!s) continue
      const p = t.parentElement
      if (!p || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(p.tagName)) continue
      if (!zodInView(p) || !zodVisible(p)) continue
      parts.push(s)
      n += s.length + 1
    }
  }
  return parts.join('\n').slice(0, max)
}
// the elements of a page, numbered, with the state of each; opts: { compact, maxText, maxElements }
function pageSnapshot(opts) {
  const o = opts || {},
    compact = !!o.compact
  const maxEl = o.maxElements || (compact ? 40 : 250),
    maxText = o.maxText || (compact ? 1500 : 12000)
  const seen = new Set(),
    list = []
  for (const el of zodCollect()) {
    if (seen.has(el) || !zodVisible(el)) continue
    seen.add(el)
    list.push({ el, view: zodInView(el) })
  }
  list.sort((a, b) => (b.view ? 1 : 0) - (a.view ? 1 : 0)) // what is on screen first (the sort is stable: page order inside each group)
  const refs = new Map()
  globalThis.__zodRefs = refs
  const descs = (globalThis.__zodDescs = new Map())
  const elements = []
  for (const { el, view } of list.slice(0, maxEl)) {
    const n = elements.length + 1
    refs.set(n, el)
    try {
      descs.set(n, zodDesc(el))
    } catch {
      /* found again by position only */
    }
    const tag = el.tagName.toLowerCase(),
      r = zodRect(el),
      type = tag === 'input' ? String(el.type || 'text').toLowerCase() : ''
    const item = { ref: n, tag, ...(type ? { type } : {}), label: zodLabel(el) }
    const role = el.getAttribute('role')
    if (role) item.role = role
    if (el.href && tag === 'a') item.href = String(el.href).slice(0, 120)
    if (tag === 'input' || tag === 'textarea') {
      item.value = type === 'password' ? (el.value ? '••••' : '') : String(el.value || '').slice(0, 60)
      if (el.placeholder) item.placeholder = String(el.placeholder).slice(0, 40)
    }
    if (tag === 'select') {
      const s = el.options[el.selectedIndex]
      item.value = s ? s.text.trim().slice(0, 60) : ''
      item.options = [...el.options].slice(0, 12).map((x) => x.text.trim())
      if (el.options.length > 12) item.moreOptions = el.options.length - 12
    }
    if (el.isContentEditable) {
      item.editable = true
      item.value = zodText(el.textContent, 60)
    }
    if (type === 'checkbox' || type === 'radio' || el.getAttribute('aria-checked') != null)
      item.checked = type ? !!el.checked : el.getAttribute('aria-checked') === 'true'
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') item.disabled = true
    if (el.required || el.getAttribute('aria-required') === 'true') item.required = true
    if (el.readOnly) item.readonly = true
    if (el.getAttribute('aria-expanded') != null) item.expanded = el.getAttribute('aria-expanded') === 'true'
    if (el.getAttribute('aria-selected') === 'true' || el.getAttribute('aria-current')) item.selected = true
    if (el.getAttribute('aria-haspopup')) item.opensMenu = true
    if (!view) item.offscreen = true
    if (zodFrames(el).length) item.inFrame = true
    item.at = [Math.round(r.left + r.width / 2 + scrollX), Math.round(r.top + r.height / 2 + scrollY)]
    elements.push(item)
  }
  const topDialog = [...document.querySelectorAll('dialog[open],[role=dialog],[role=alertdialog],[aria-modal=true]')]
    .filter(zodVisible)
    .pop()
  const active = (() => {
    let a = document.activeElement
    while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement
    return a
  })()
  const focused = elements.find((e) => refs.get(e.ref) === active)
  const frames = document.querySelectorAll('iframe,frame').length,
    readable = zodDocs().length - 1
  return {
    url: location.href,
    title: document.title,
    text: compact ? zodVisibleText(maxText) : zodFullText(maxText),
    ...(compact ? { textIs: 'what is on screen now' } : {}),
    elements,
    ...(list.length > elements.length ? { moreElements: list.length - elements.length } : {}),
    ...(focused ? { focused: focused.ref } : {}),
    ...(topDialog ? { dialog: zodText(topDialog.innerText, 300) } : {}),
    ...(frames
      ? {
          frames,
          ...(frames > readable
            ? {
                unreadableFrames: frames - readable,
                note: `${frames - readable} frame(s) from another site cannot be read or clicked from here`,
              }
            : {}),
        }
      : {}),
    scroll: { y: Math.round(scrollY), of: document.documentElement.scrollHeight, viewport: innerHeight },
  }
}

// Find text on the page and give a ref to what holds it (the nearest thing that can be clicked, else the element itself).
function pageFind(query, limit) {
  const q = String(query || '')
    .toLowerCase()
    .trim()
  if (!q) throw new Error('say what to look for')
  const refs = zodRefs(),
    max = limit || 20
  let next = Math.max(0, ...refs.keys()) + 1
  const out = [],
    seen = new Set()
  const consider = (el, text) => {
    if (out.length >= max) return
    const doc = el.ownerDocument
    const label = el.closest('label')
    const target =
      el.closest(ZOD_SEL) || (label && (label.control || label.querySelector('input,select,textarea,button'))) || el
    if (seen.has(target) || !zodVisible(target)) return
    seen.add(target)
    let ref = [...refs.entries()].find(([, e]) => e === target)?.[0]
    if (!ref) {
      ref = next++
      refs.set(ref, target)
      try {
        zodDescs().set(ref, zodDesc(target))
      } catch {
        /* by position only */
      }
    }
    const i = text.toLowerCase().indexOf(q)
    out.push({
      ref,
      tag: target.tagName.toLowerCase(),
      interactive: target.matches(ZOD_SEL),
      label: zodLabel(target),
      text: zodText(text.slice(Math.max(0, i - 30), i + q.length + 50), 120),
      inViewport: zodInView(target),
      ...(doc !== document ? { inFrame: true } : {}),
    })
  }
  for (const { doc } of zodDocs()) {
    if (!doc.body) continue
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT)
    for (let n = walker.nextNode(); n && out.length < max; n = walker.nextNode()) {
      if (
        n.nodeValue?.toLowerCase().includes(q) &&
        n.parentElement &&
        !/^(SCRIPT|STYLE)$/.test(n.parentElement.tagName)
      )
        consider(n.parentElement, n.nodeValue)
    }
  }
  // what a field or button is called, when its words are not page text (a placeholder, an aria-label, an icon's title)
  for (const el of zodCollect()) {
    if (out.length >= max) break
    const t = `${zodLabel(el)} ${el.value && el.type !== 'password' ? String(el.value).slice(0, 80) : ''}`
    if (t.toLowerCase().includes(q)) consider(el, t)
  }
  return { query, found: out.length, matches: out }
}

// Click an element by its ref, or at a point. x, y are PAGE coordinates (what `at` in the snapshot gives); with opts.picture they are
// pixels of the last screenshot instead. opts: { button, double, force, picture }
function pageClick(ref, x, y, opts) {
  const o = opts || {},
    before = location.href
  let el, cx, cy
  if (ref != null) {
    el = zodEl(ref)
    el.scrollIntoView({ block: 'center', inline: 'center' })
    const r = el.getBoundingClientRect()
    cx = r.left + r.width / 2
    cy = r.top + r.height / 2
  } else {
    if (!(Number.isFinite(x) && Number.isFinite(y))) throw new Error('give a ref, or x and y')
    let vx, vy
    if (o.picture) {
      vx = (x - (o.offset?.x ?? 0)) / devicePixelRatio // the picture's frame is not the page
      vy = (y - (o.offset?.y ?? 0)) / devicePixelRatio
    } else {
      vx = x - scrollX
      vy = y - scrollY
      if (vx < 0 || vy < 0 || vx > innerWidth || vy > innerHeight) {
        scrollTo(Math.max(0, x - innerWidth / 2), Math.max(0, y - innerHeight / 2))
        vx = x - scrollX
        vy = y - scrollY
      }
    }
    el = document.elementFromPoint(vx, vy)
    if (!el) throw new Error('nothing at that point')
    // down into a shadow root or a same-origin frame at that point
    for (let i = 0; i < 6; i++) {
      if (el.shadowRoot) {
        const d = el.shadowRoot.elementFromPoint(vx, vy)
        if (d && d !== el) {
          el = d
          continue
        }
      }
      if (el.tagName === 'IFRAME' || el.tagName === 'FRAME') {
        let doc = null
        try {
          doc = el.contentDocument
        } catch {
          doc = null
        }
        if (doc) {
          const fr = el.getBoundingClientRect()
          const d = doc.elementFromPoint(vx - fr.left, vy - fr.top)
          if (d) {
            vx -= fr.left
            vy -= fr.top
            el = d
            continue
          }
        }
      }
      break
    }
    cx = vx
    cy = vy
  }
  const doc = el.ownerDocument,
    top = doc.elementFromPoint(cx, cy)
  // something in front of the element (a banner, a dialog). A shadow host in front of its own content, or a label around its input, is not a cover.
  const hosts = []
  for (let r = el.getRootNode(); r?.host; r = r.host.getRootNode()) hosts.push(r.host)
  const isCover =
    top &&
    top !== el &&
    !el.contains(top) &&
    !top.contains(el) &&
    !hosts.some((h) => h === top || top.contains(h) || h.contains(top)) &&
    !(top.closest?.('label') && top.closest('label').control === el)
  if (ref != null && !o.force && isCover) {
    throw new Error(
      'item ' +
        ref +
        ' is covered by <' +
        top.tagName.toLowerCase() +
        '> "' +
        zodText(top.innerText || top.getAttribute('aria-label'), 50) +
        '" (a dialog, banner or menu?): deal with that first, or pass force: true',
    )
  }
  if (el.disabled)
    throw new Error(
      'item ' +
        (ref != null ? ref : `"${zodLabel(el)}"`) +
        ' is disabled: the page does not allow it right now' +
        (el.form ? ' (a required field empty?)' : ''),
    )
  const button = o.button === 'right' ? 2 : o.button === 'middle' ? 1 : 0
  const w = zodWin(el)
  const fire = (t, extra) =>
    el.dispatchEvent(
      new w.MouseEvent(t, {
        bubbles: true,
        cancelable: true,
        view: w,
        clientX: cx,
        clientY: cy,
        button,
        buttons: button === 2 ? 2 : button === 1 ? 4 : 1,
        ...extra,
      }),
    )
  for (const t of ['pointerover', 'mouseover', 'pointerdown', 'mousedown']) fire(t)
  if (typeof el.focus === 'function') el.focus()
  for (const t of ['pointerup', 'mouseup']) fire(t)
  if (button === 2) fire('contextmenu')
  else {
    // an SVG icon (or any non-HTML element) has no click(): send the event itself
    const press = () => (typeof el.click === 'function' ? el.click() : fire('click', { detail: 1 }))
    press()
    if (o.double) {
      press()
      fire('dblclick', { detail: 2 })
    }
  }
  return {
    clicked: ref ?? [Math.round(x), Math.round(y)],
    tag: el.tagName.toLowerCase(),
    label: zodLabel(el).slice(0, 60),
    ...(button ? { button: o.button } : {}),
    ...(o.double ? { double: true } : {}),
    navigated: location.href !== before,
    ...(el.tagName === 'A' && el.target === '_blank' ? { opensNewTab: true } : {}),
  }
}

function pageHover(ref) {
  const el = zodEl(ref),
    w = zodWin(el)
  el.scrollIntoView({ block: 'center', inline: 'center' })
  const r = el.getBoundingClientRect(),
    cx = r.left + r.width / 2,
    cy = r.top + r.height / 2
  for (const t of ['pointerover', 'pointerenter', 'mouseover', 'mouseenter', 'pointermove', 'mousemove'])
    el.dispatchEvent(
      new w.MouseEvent(t, { bubbles: !/enter/.test(t), cancelable: true, view: w, clientX: cx, clientY: cy }),
    )
  return { hovered: ref, label: zodLabel(el).slice(0, 60) }
}

// A date, time, datetime-local, month or week field only takes one exact format (2026-01-15, 15:30, 2026-01-15T15:30, 2026-01, 2026-W03) and silently stays empty for
// anything else ("15/01/2026", "Jan 15, 2026", "3pm"), so what an agent writes is turned into that format first. Returns { value, note? } or { error }.
const ZOD_MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
function zodTemporalValue(type, raw) {
  const s = String(raw ?? '').trim()
  const p2 = (n) => String(n).padStart(2, '0')
  const date = (t) => {
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t)
    if (m) return { y: +m[1], mo: +m[2], d: +m[3] }
    m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/.exec(t) // 15/01/2026 or 01/15/2026
    if (m) {
      const a = +m[1],
        b = +m[2]
      if (a > 12) return { y: +m[3], mo: b, d: a, note: 'read as day/month/year' }
      if (b > 12) return { y: +m[3], mo: a, d: b, note: 'read as month/day/year' }
      return { y: +m[3], mo: a, d: b, note: 'read as month/day/year (day and month are both 12 or less)' }
    }
    m = /^(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3})[a-z]*\.?,?\s+(\d{4})$/i.exec(t) // 15 January 2026
    if (m && ZOD_MONTHS.includes(m[2].toLowerCase())) return { y: +m[3], mo: ZOD_MONTHS.indexOf(m[2].toLowerCase()) + 1, d: +m[1] }
    m = /^([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/i.exec(t) // January 15, 2026
    if (m && ZOD_MONTHS.includes(m[1].toLowerCase())) return { y: +m[3], mo: ZOD_MONTHS.indexOf(m[1].toLowerCase()) + 1, d: +m[2] }
    return null
  }
  const time = (t) => {
    const m = /^(\d{1,2})(?::(\d{2}))?(?::(\d{2}))?\s*([ap]m)?$/i.exec(t)
    if (!m) return null
    let h = +m[1]
    const mi = +(m[2] || 0)
    if (m[4]) {
      if (h < 1 || h > 12) return null
      h = (h % 12) + (/p/i.test(m[4]) ? 12 : 0)
    }
    if (h > 23 || mi > 59) return null
    return `${p2(h)}:${p2(mi)}${m[3] ? ':' + p2(+m[3]) : ''}`
  }
  const okDate = (d) => d && d.mo >= 1 && d.mo <= 12 && d.d >= 1 && d.d <= new Date(d.y, d.mo, 0).getDate()
  if (type === 'date') {
    const d = date(s)
    return okDate(d) ? { value: `${d.y}-${p2(d.mo)}-${p2(d.d)}`, ...(d.note ? { note: d.note } : {}) } : { error: `"${s}" is not a date I can read (use 2026-01-15)` }
  }
  if (type === 'time') {
    const t = time(s)
    return t ? { value: t } : { error: `"${s}" is not a time I can read (use 15:30)` }
  }
  if (type === 'datetime-local') {
    const m = /^(.*?)(?:[T ]|\s+at\s+)(\d{1,2}(?::\d{2})?(?::\d{2})?\s*(?:[ap]m)?)$/i.exec(s)
    const d = m && date(m[1].trim()),
      t = m && time(m[2].trim())
    return okDate(d) && t ? { value: `${d.y}-${p2(d.mo)}-${p2(d.d)}T${t}`, ...(d.note ? { note: d.note } : {}) } : { error: `"${s}" is not a date and time I can read (use 2026-01-15T15:30)` }
  }
  if (type === 'month') {
    let m = /^(\d{4})-(\d{1,2})$/.exec(s)
    if (m && +m[2] >= 1 && +m[2] <= 12) return { value: `${m[1]}-${p2(+m[2])}` }
    m = /^([a-z]{3})[a-z]*\.?,?\s+(\d{4})$/i.exec(s)
    if (m && ZOD_MONTHS.includes(m[1].toLowerCase())) return { value: `${m[2]}-${p2(ZOD_MONTHS.indexOf(m[1].toLowerCase()) + 1)}` }
    return { error: `"${s}" is not a month I can read (use 2026-01)` }
  }
  if (type === 'week') return /^\d{4}-W\d{2}$/.test(s) ? { value: s } : { error: `"${s}" is not a week I can read (use 2026-W03)` }
  return { value: s }
}

// Set one field: type into it, choose its option, tick or untick it. o: { value, checked, clear, submit }
// Typing goes the way a keyboard does (execCommand insertText: the page gets real input events, so React, Vue and editors see it), and
// falls back to setting the value with the events frameworks listen for. What the field holds afterwards is read back and reported.
function pageSet(ref, o) {
  o = o || {}
  const el = o.el || zodEl(ref),
    tag = el.tagName,
    type = tag === 'INPUT' ? String(el.type || 'text').toLowerCase() : '',
    doc = el.ownerDocument,
    w = zodWin(el)
  const role = el.getAttribute('role') || ''
  const fire = (t, init) =>
    el.dispatchEvent(
      t === 'input'
        ? new w.InputEvent('input', { bubbles: true, inputType: 'insertText', ...(init || {}) })
        : new w.Event(t, { bubbles: true }),
    )
  el.scrollIntoView({ block: 'center' })
  if (el.disabled || el.getAttribute('aria-disabled') === 'true')
    throw new Error(`item ${ref} is disabled: the page does not allow it right now`)
  if (
    type === 'checkbox' ||
    type === 'radio' ||
    /^(checkbox|switch|radio|menuitemcheckbox|menuitemradio)$/.test(role)
  ) {
    const want =
      o.checked !== undefined
        ? !!o.checked
        : o.value !== undefined
          ? /^(true|yes|on|1|checked)$/i.test(String(o.value))
          : true
    const read = () => (type ? !!el.checked : el.getAttribute('aria-checked') === 'true')
    if (read() !== want) el.click()
    const after = read()
    return { ref, checked: after, ...(after !== want ? { warning: 'the page did not let it change' } : {}) }
  }
  if (tag === 'SELECT') {
    const v = String(o.value ?? '').trim(),
      low = v.toLowerCase(),
      opts = [...el.options]
    const exact =
      opts.find((x) => x.value === v || x.text.trim() === v) ||
      opts.find((x) => x.text.trim().toLowerCase() === low || x.value.toLowerCase() === low)
    const part = exact ? [] : low ? opts.filter((x) => x.text.trim().toLowerCase().includes(low)) : []
    const pick = exact || (part.length === 1 ? part[0] : null)
    if (!pick)
      throw new Error(
        'no option "' +
          v +
          '"' +
          (part.length > 1
            ? ' (several contain it: ' +
              part
                .slice(0, 6)
                .map((x) => x.text.trim())
                .join(', ') +
              ')'
            : '') +
          '; options: ' +
          opts
            .map((x) => x.text.trim())
            .slice(0, 12)
            .join(', '),
      )
    el.focus()
    el.value = pick.value
    fire('input')
    fire('change')
    return { ref, selected: pick.text.trim() }
  }
  if (type === 'file')
    throw new Error(`item ${ref} is a file chooser: a file cannot be put in it from here; ask the person to choose it`)
  if (/^(date|time|datetime-local|month|week)$/.test(type)) {
    // these fields take one exact format and ignore typing: set the value the way the browser's own picker would, tell the page, and read it back
    const t = zodTemporalValue(type, o.value)
    if (t.error) throw new Error(`item ${ref}: ${t.error}`)
    el.focus()
    const set = Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value').set
    set.call(el, t.value)
    fire('input')
    fire('change')
    const got = el.value
    if (got !== t.value)
      throw new Error(`item ${ref} (a ${type} field) did not accept "${t.value}": it holds "${got}"` + (el.min || el.max ? ` (its limits: ${el.min || '-'} to ${el.max || '-'})` : ''))
    const off = el.validity && (el.validity.rangeOverflow || el.validity.rangeUnderflow)
    return {
      ref,
      value: got,
      verified: true,
      ...(t.note ? { note: t.note } : {}),
      ...(off ? { warning: `the value is outside the field's limits (${el.min || '-'} to ${el.max || '-'}): the page may refuse it` } : {}),
    }
  }
  const editable = el.isContentEditable
  const textLike = tag === 'TEXTAREA' || (tag === 'INPUT' && !/^(submit|button|reset|image|range|color)$/.test(type))
  const text = String(o.value ?? '')
  if (!editable && !textLike) {
    if (type === 'range' || type === 'color') {
      el.value = text
      fire('input')
      fire('change')
      return { ref, value: el.value }
    }
    throw new Error(
      'item ' +
        ref +
        ' (<' +
        tag.toLowerCase() +
        '>' +
        (role ? ` ${role}` : '') +
        ') cannot be typed into: click it instead',
    )
  }
  const clear = !!o.clear
  el.focus()
  const read = () => (editable ? String(el.textContent || '') : String(el.value || ''))
  const before = read(),
    want = clear ? text : before + text
  let ok = false
  try {
    if (editable) {
      const sel = w.getSelection(),
        rg = doc.createRange()
      if (clear) rg.selectNodeContents(el)
      else {
        rg.selectNodeContents(el)
        rg.collapse(false)
      }
      sel.removeAllRanges()
      sel.addRange(rg)
    } else if (clear) el.select()
    else {
      try {
        el.setSelectionRange(el.value.length, el.value.length)
      } catch {
        /* a number or email field keeps its caret where it is */
      }
    }
    const ret = doc.execCommand(clear && !text ? 'delete' : 'insertText', false, text)
    const now = read()
    // an editor such as Lexical or ProseMirror applies the input a moment later (the page does not show it yet when execCommand returns): taking that for
    // "nothing happened" and adding the text by hand wrote it twice, so for a rich text box an accepted command is an accepted command
    ok = ret && (text === '' ? !clear || now === '' : now !== before || now === want || editable)
  } catch {
    ok = false
  }
  if (!ok) {
    if (editable) {
      if (clear) el.textContent = ''
      el.appendChild(doc.createTextNode(text))
      fire('input', { data: text })
    } else {
      const proto = tag === 'TEXTAREA' ? w.HTMLTextAreaElement.prototype : w.HTMLInputElement.prototype
      const set = Object.getOwnPropertyDescriptor(proto, 'value').set
      set.call(el, want)
      fire('input', { data: text })
      fire('change')
    }
  }
  const now = read(),
    shown = type === 'password' ? (now ? '••••' : '') : zodText(now, 200)
  const out = { ref, typed: `${text.length} characters`, value: shown, verified: now === want }
  if (editable && now !== want)
    out.note = 'a rich text box updates a moment after it is typed into: read it again with browser_snapshot to be sure (verified: false until the page shows it)'
  if (!editable && now !== want)
    out.warning = `the field now holds "${shown.slice(0, 60)}", not exactly what was typed: the page formats or limits it`
  if (o.submit) {
    let prevented = false
    for (const t of ['keydown', 'keypress', 'keyup']) {
      const ev = new w.KeyboardEvent(t, {
        key: 'Enter',
        code: 'Enter',
        keyCode: 13,
        which: 13,
        bubbles: true,
        cancelable: true,
      })
      el.dispatchEvent(ev)
      if (ev.defaultPrevented) prevented = true
    }
    // the page's own Enter handler already sent it; sending the form as well would send it twice
    if (!prevented && el.form && tag !== 'TEXTAREA') {
      try {
        el.form.requestSubmit()
      } catch {
        el.form.submit()
      }
    }
    out.submitted = true
    if (prevented) out.note = 'the page handled Enter itself'
    else if (!el.form && tag !== 'TEXTAREA')
      out.note = 'the field is not in a form, so Enter may have done nothing: look for a button to click'
  }
  return out
}
function pageType(ref, text, clear, submit) {
  if (ref == null || ref === '') return globalThis.__zodKeys.typeFocused(text, clear, submit)
  const el = zodEl(ref)
  if (el.type === 'checkbox' || el.type === 'radio')
    throw new Error(`item ${ref} is a ${el.type}: click it (or use browser_fill with checked) instead of typing`)
  // typing replaces what the field holds unless the caller says to add to it (a search box typed into twice must not read "Joe Rogan Area 52Joe Rogan")
  return pageSet(ref, { value: String(text ?? ''), clear: clear == null ? true : !!clear, submit: !!submit })
}
function pageSelect(ref, value) {
  const el = zodEl(ref)
  if (el.tagName !== 'SELECT')
    throw new Error(
      'element ' +
        ref +
        ' is not a dropdown' +
        (/^(combobox|listbox)$/.test(el.getAttribute('role') || '')
          ? ' the page can fill: click it, then click the option (browser_find finds it by its text)'
          : ''),
    )
  return pageSet(ref, { value: String(value ?? '') })
}
// several fields in one call: [{ ref, value }] types or chooses, [{ ref, checked }] ticks or unticks
function pageFill(fields) {
  const out = []
  for (const f of fields || []) {
    try {
      out.push({ ok: true, ...pageSet(f.ref, { value: f.value, checked: f.checked, clear: true }) })
    } catch (e) {
      out.push({ ref: f.ref, ok: false, error: String(e?.message || e) })
    }
  }
  return { filled: out.filter((x) => x.ok).length, of: out.length, fields: out }
}

// the thing that scrolls when the page itself does not (an app with its own scrolling panel): the biggest scrollable box on screen
function zodScroller() {
  if (
    document.documentElement.scrollHeight > innerHeight + 1 ||
    (document.body &&
      document.body.scrollHeight > innerHeight + 1 &&
      getComputedStyle(document.body).overflowY !== 'hidden')
  )
    return null
  let best = null,
    area = 0,
    n = 0
  for (const el of document.querySelectorAll('div,main,section,article,ul,ol,aside,nav,form,table,tbody')) {
    if (++n > 6000) break
    if (el.scrollHeight <= el.clientHeight + 1) continue
    const s = getComputedStyle(el)
    if (!/(auto|scroll|overlay)/.test(s.overflowY)) continue
    const r = el.getBoundingClientRect()
    if (r.bottom <= 0 || r.top >= innerHeight || r.width < 100 || r.height < 100) continue
    const a = Math.min(r.right, innerWidth) - Math.max(r.left, 0),
      b = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)
    if (a * b > area) {
      area = a * b
      best = el
    }
  }
  return best
}
// direction: up, down, top, bottom, or "to" with a ref (scroll that element into view)
function pageScroll(direction, amount, ref) {
  if (direction === 'to' || ref != null) {
    const el = zodEl(ref)
    el.scrollIntoView({ block: 'center' })
    return {
      scrollY: Math.round(scrollY),
      of: document.documentElement.scrollHeight,
      scrolledTo: ref,
      label: zodLabel(el).slice(0, 60),
    }
  }
  const box = zodScroller(),
    n = Number(amount) || 1
  if (box) {
    const h = box.clientHeight
    if (direction === 'top') box.scrollTop = 0
    else if (direction === 'bottom') box.scrollTop = box.scrollHeight
    else box.scrollTop += (direction === 'up' ? -1 : 1) * h * 0.85 * n
    return {
      scrolled:
        '<' +
        box.tagName.toLowerCase() +
        (box.id ? `#${box.id}` : '') +
        '> (the page itself does not scroll; this box does)',
      scrollY: Math.round(box.scrollTop),
      of: box.scrollHeight,
    }
  }
  if (direction === 'top') scrollTo(0, 0)
  else if (direction === 'bottom') scrollTo(0, document.documentElement.scrollHeight)
  else scrollBy(0, (direction === 'up' ? -1 : 1) * innerHeight * 0.85 * n)
  return { scrollY: Math.round(scrollY), of: document.documentElement.scrollHeight }
}

// wait until the page shows something: { text }, { textGone }, { selector }, { url } (a part of the address), up to timeoutMs (at most 20 s)
async function pageWaitFor(cond, timeoutMs) {
  const c = cond || {},
    limit = Math.min(20000, Math.max(300, Number(timeoutMs) || 10000)),
    t0 = Date.now()
  let idleCount = -1,
    idleText = '',
    idleSince = Date.now()
  const met = () => {
    const body = zodFullText(400000).toLowerCase()
    // text is matched in what the page shows and also in the names that are not visible text: aria-label, title, placeholder and alt
    const named = () => {
      const q = String(c.text).toLowerCase()
      for (const el of document.querySelectorAll('[aria-label],[title],[placeholder],[alt]'))
        for (const a of ['aria-label', 'title', 'placeholder', 'alt'])
          if (String(el.getAttribute(a) || '').toLowerCase().includes(q)) return a
      return ''
    }
    if (c.text && !body.includes(String(c.text).toLowerCase()) && !named()) return false
    if (c.textGone && body.includes(String(c.textGone).toLowerCase())) return false
    if (c.selector) {
      let el = null
      try {
        el = document.querySelector(c.selector)
      } catch {
        throw new Error(`"${c.selector}" is not a valid selector`)
      }
      if (!el) return false
    }
    if (c.url && !location.href.includes(c.url)) return false
    // networkIdle: the page is loaded and has requested nothing new for 600 ms (counted from the resource timeline: fetch, XHR, images, scripts)
    // settle: the same, and the page's text has not changed for quietMs; both also wait for the timers (up to 5 s) and requests that the page script
    // counter (installed by the extension in the tabs the agent works in) says are still pending
    if (c.networkIdle || c.settle) {
      const n = performance.getEntriesByType('resource').length
      const pending = Number(document.documentElement.getAttribute('data-zod-pending') || 0)
      const hash = c.settle ? zodFullText(20000) : ''
      if (document.readyState !== 'complete' || n !== idleCount || pending > 0 || hash !== idleText) {
        idleCount = n
        idleText = hash
        idleSince = Date.now()
        return false
      }
      if (Date.now() - idleSince < (c.settle ? Math.max(200, Number(c.quietMs) || 700) : 600)) return false
    }
    return !!(c.text || c.textGone || c.selector || c.url || c.networkIdle || c.settle)
  }
  if (!(c.text || c.textGone || c.selector || c.url || c.networkIdle || c.settle))
    throw new Error('say what to wait for: text, textGone, selector, url, networkIdle or settle')
  while (Date.now() - t0 < limit) {
    if (met()) return { met: true, waitedMs: Date.now() - t0 }
    await new Promise((r) => setTimeout(r, 150))
  }
  throw new Error(
    'still not there after ' +
      Math.round(limit / 1000) +
      ' s (' +
      Object.entries(c)
        .filter(([, v]) => v)
        .map(([k, v]) => `${k}: ${String(v).slice(0, 40)}`)
        .join(', ') +
      '). The page now says: ' +
      zodText(zodVisibleText(400) || zodFullText(400), 200),
  )
}

// Where an element is on screen, for a real mouse click: scrolled to the middle of the view, then the centre of its box in the top page's coordinates.
function pageLocate(ref) {
  const el = zodEl(ref)
  el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
  const r = zodRect(el),
    x = r.left + r.width / 2,
    y = r.top + r.height / 2
  let covered = false
  if (el.ownerDocument === document) {
    const top = document.elementFromPoint(x, y)
    covered = !!top && top !== el && !el.contains(top) && !top.contains(el) && !(top.closest?.('label') && top.closest('label').control === el)
  }
  return {
    x,
    y,
    covered,
    inView: x >= 0 && y >= 0 && x <= innerWidth && y <= innerHeight,
    tag: el.tagName.toLowerCase(),
    type: el.type || '',
    file: el.tagName === 'INPUT' && el.type === 'file',
    label: zodLabel(el).slice(0, 60),
  }
}
// Marks (or unmarks) an element with an attribute the debugger can find it by (a file input that is to receive files).
function pageMark(ref, name, on) {
  const el = zodEl(ref)
  if (on) el.setAttribute(name, '1')
  else el.removeAttribute(name)
  return true
}

globalThis.__zod = {
  v: 5, // 5: a click on an SVG element works; 4: locate and mark (real clicks and file uploads); 3: the keys moved to page-keys.js and a space, and typing with no ref, work
  snapshot: pageSnapshot,
  find: pageFind,
  click: pageClick,
  locate: pageLocate,
  mark: pageMark,
  hover: pageHover,
  set: pageSet,
  type: pageType,
  select: pageSelect,
  fill: pageFill,
  press: (...a) => globalThis.__zodKeys.press(...a), // page-keys.js, loaded with this file
  scroll: pageScroll,
  waitfor: pageWaitFor,
}
