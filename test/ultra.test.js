// node test/ultra.test.js : the ultrafast snapshot, guard and bounded-wait logic of chrome/ultra.js
const fs = require('fs')
const vm = require('vm')
const path = require('path')

function el(tag, opt = {}) {
  const attrs = { ...(opt.attrs || {}) }
  const o = {
    tagName: tag.toUpperCase(),
    type: opt.type || '',
    value: opt.value || '',
    checked: !!opt.checked,
    disabled: !!opt.disabled,
    readOnly: !!opt.readOnly,
    isContentEditable: !!opt.editable,
    isConnected: true,
    innerText: opt.label || '',
    textContent: opt.label || '',
    text: opt.label || '',
    placeholder: opt.placeholder || '',
    title: '',
    href: opt.href || '',
    options: opt.options || [],
    selectedIndex: opt.selectedIndex ?? 0,
    labels: [],
    parentElement: null,
    ownerDocument: null,
    rect: opt.rect || { left: 10, top: 10, width: 100, height: 30 },
    getAttribute: (k) => (k in attrs ? String(attrs[k]) : null),
    setAttribute: (k, v) => (attrs[k] = String(v)),
    removeAttribute: (k) => delete attrs[k],
    closest: (sel) => {
      if (/aria-hidden|inert/.test(sel)) return null
      if (/form|dialog|article|li|tr/.test(sel)) return o.scope || null
      return null
    },
    querySelector: () => null,
    querySelectorAll: () => [],
    getBoundingClientRect: () => o.rect,
    checkVisibility: () => true,
    scrollIntoView: () => {},
    dispatchEvent: () => true,
    focus: () => {},
    contains: (x) => x === o,
    getRootNode: () => ({ host: null }),
    addEventListener: () => {},
  }
  return o
}

function world(controls, textNode) {
  const doc = {
    body: { innerText: textNode || 'Hello page', scrollHeight: 400 },
    documentElement: { scrollHeight: 1200, getAttribute: () => '0', setAttribute: () => {} },
    title: 'Test',
    activeElement: null,
    createTreeWalker: () => ({ nextNode: () => null }),
    createRange: () => ({ selectNodeContents: () => {}, getBoundingClientRect: () => ({ width: 10, height: 10 }) }),
    getElementById: () => null,
    elementFromPoint: () => null,
    querySelectorAll: (sel) => {
      if (/^input,textarea,select$/.test(sel)) return controls.filter((c) => ['INPUT', 'TEXTAREA', 'SELECT'].includes(c.tagName))
      if (/dialog\[open\]/.test(sel)) return []
      return controls
    },
    querySelector: () => null,
    addEventListener: () => {},
  }
  for (const c of controls) {
    c.ownerDocument = doc
    c.selectedOptions = c.options.filter((_, i) => i === c.selectedIndex)
  }
  const ctx = {
    document: doc,
    location: { href: 'https://example.test/' },
    performance: { timeOrigin: 1, now: () => 1000 },
    innerWidth: 1120,
    innerHeight: 780,
    scrollX: 0,
    scrollY: 0,
    scrollTo: () => {},
    scrollBy: () => {},
    setTimeout,
    clearTimeout,
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    getComputedStyle: () => ({ visibility: 'visible', display: 'block', opacity: '1', overflowY: 'auto' }),
    NodeFilter: { SHOW_TEXT: 4 },
    Event: function Event(t, o) { this.type = t; this.options = o },
    MouseEvent: function MouseEvent(t, o) { this.type = t; this.options = o },
    KeyboardEvent: function KeyboardEvent(t, o) { this.type = t; this.options = o },
    console,
  }
  ctx.window = ctx
  ctx.globalThis = ctx
  vm.createContext(ctx)
  const dir = path.join(__dirname, '../chrome')
  vm.runInContext(fs.readFileSync(path.join(dir, 'page.js'), 'utf8'), ctx, { filename: 'page.js' })
  vm.runInContext(fs.readFileSync(path.join(dir, 'page-keys.js'), 'utf8'), ctx, { filename: 'page-keys.js' })
  vm.runInContext(fs.readFileSync(path.join(dir, 'ultra.js'), 'utf8'), ctx, { filename: 'ultra.js' })
  return ctx
}

function ok(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg)
}

// A button, an editable combobox and a native select with two options.
const button = el('button', { label: 'Search' })
const from = el('input', { type: 'text', label: 'Where from?', value: 'Zurich', attrs: { role: 'combobox' } })
const list = el('select', {
  label: 'Cabin',
  selectedIndex: 0,
  options: [el('option', { label: 'Economy', value: 'eco' }), el('option', { label: 'Business', value: 'biz' })],
})
const controls = [button, from, list]
const ctx = world(controls, 'Flights')
const z = ctx.globalThis.__zod
ok(z.v === 7, 'version is 7')
const snap = z.ultraSnapshot({})
ok(snap.elements.length === 3, 'three indexed elements')
ok(snap.elements[0].index === '1' && snap.elements[0].label === 'Search', 'element 1 is the button')
ok(snap.elements[1].value === 'Zurich', 'field value is read')
ok(snap.elements[2].options.length === 2, 'select options are read')
const byKind = (k) => snap.actions.filter((a) => a.kind === k)
ok(byKind('click').some((a) => a.index === '1'), 'click target')
ok(byKind('fill').some((a) => a.index === '2'), 'type_text target')
ok(byKind('select').length === 2, 'one select action per native option')
ok(byKind('select')[0].id === '3:1' && byKind('select')[1].id === '3:2', 'option target ids')
ok(['scroll_down', 'wait'].every((id) => snap.actions.some((a) => a.id === id)), 'scroll and wait actions')
ok(typeof snap.marker === 'string' && snap.marker.length > 20, 'marker')
ok(Array.isArray(snap.page_key) && snap.guards['1'] && snap.guards['2'], 'page key and guards')
ok(ctx.globalThis.__zodRefs.get(1) === button, 'numeric ref resolves to the live node')
ok(snap.activity && Array.isArray(snap.activity.events) && typeof snap.activity.busy === 'boolean', 'activity summary in snapshot')
ok(typeof z.ultraActivity === 'function' && typeof z.ultraWait === 'function', 'activity + wait exposed')

// Freshness: unchanged page passes, changed text fails, changed guard fails.
const click = byKind('click').find((a) => a.index === '1')
const g = snap.guards[String(click.node)]
ok(!z.ultraCheck(click, snap.marker, g, snap.page_key).stale, 'fresh click passes')
ok(z.ultraCheck(click, snap.marker + 'x', null, snap.page_key).stale, 'changed marker is stale')
button.disabled = true
ok(z.ultraCheck(click, snap.marker, g, snap.page_key).stale, 'disabled target is stale')
button.disabled = false
from.value = 'London'
ok(z.ultraCheck(click, snap.marker, g, snap.page_key).stale, 'form state change is stale')

// Occlusion: something on top of the target rejects execution.
from.value = 'Zurich'
const fill = byKind('fill').find((a) => a.index === '2')
const overlay = el('div', { label: 'modal', rect: { left: 0, top: 0, width: 1120, height: 780 } })
ctx.document.elementFromPoint = () => overlay
ok(z.ultraCheck(fill, snap.marker, snap.guards[String(fill.node)], snap.page_key).stale, 'covered target is stale')
ctx.document.elementFromPoint = () => null
const checked = z.ultraCheck(fill, snap.marker, snap.guards[String(fill.node)], snap.page_key)
ok(!checked.stale && checked.x === 60 && checked.y === 25, 'clear target returns its centre')

// Native select executes only when the observed option still exists.
const opt = byKind('select')[1]
ok(!z.ultraCheck(opt, snap.marker, snap.guards[String(opt.node)], snap.page_key).stale, 'select check passes')
ok(list.value === 'biz', 'native select was set')

// Bounded wait: never longer than the 50 ms cap for a non-combobox action.
;(async () => {
  const t0 = Date.now()
  const settle = await z.ultraSettle(click)
  ok(settle.waitedMs <= 80, 'bounded settle under 80 ms (got ' + settle.waitedMs + ')')
  ok(Date.now() - t0 <= 200, 'real time bounded')
  console.log('ultra: all checks ok')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
