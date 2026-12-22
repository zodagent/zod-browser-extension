// ── Zod Browser: the keyboard, inside the page ──────────────────────────────────────────────────────────────────────────────────────────────
// Loaded into a page together with page.js (a plain script: both share the page's scope, so page.js finds them in globalThis.__zodKeys
// when they are asked for). pagePress sends one key or combination; pageTypeFocused types a text into whatever has the focus, which on a page
// drawn on a canvas is no field at all, only the keys the page listens to.

// the element the keyboard goes to now: the one with the focus, however deep (a shadow root, a frame of the same site), or the body
function zodFocused() {
  let el = document.activeElement || document.body
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement
  if (el && (el.tagName === 'IFRAME' || el.tagName === 'FRAME')) {
    try {
      const d = el.contentDocument
      if (d?.activeElement) el = d.activeElement
    } catch {
      /* another site's frame */
    }
  }
  return el
}
// a key, or a combination such as Control+a, Shift+Tab, Meta+Enter. When the page does not handle it, the key does what it does in a
// browser: Enter sends a form or presses a button, Tab moves the focus, Backspace and letters edit the focused field, PageDown scrolls.
function pagePress(key) {
  // "Control+a", "Shift+Tab"; but the key itself may be a space (" ", "Shift+ ") or a plus ("+", "Control++"): neither may be trimmed or split away
  const split = String(key).split('+')
  let raw = split.pop()
  if (raw === '' && split.length) {
    raw = '+'
    split.pop()
  }
  raw = /^\s+$/.test(raw) ? ' ' : raw.trim()
  const mods = split.map((m) => m.trim().toLowerCase()).filter(Boolean)
  const NAMES = {
    enter: 'Enter',
    return: 'Enter',
    esc: 'Escape',
    escape: 'Escape',
    tab: 'Tab',
    space: ' ',
    spacebar: ' ',
    backspace: 'Backspace',
    delete: 'Delete',
    del: 'Delete',
    up: 'ArrowUp',
    down: 'ArrowDown',
    left: 'ArrowLeft',
    right: 'ArrowRight',
    arrowup: 'ArrowUp',
    arrowdown: 'ArrowDown',
    arrowleft: 'ArrowLeft',
    arrowright: 'ArrowRight',
    pagedown: 'PageDown',
    pageup: 'PageUp',
    home: 'Home',
    end: 'End',
    insert: 'Insert',
  }
  const main = NAMES[raw.toLowerCase()] || (/^f\d{1,2}$/i.test(raw) ? raw.toUpperCase() : raw)
  const el = zodFocused()
  const doc = el.ownerDocument || document,
    w = zodWin(el)
  const codes = {
    Enter: 13,
    Escape: 27,
    Tab: 9,
    ArrowDown: 40,
    ArrowUp: 38,
    ArrowLeft: 37,
    ArrowRight: 39,
    PageDown: 34,
    PageUp: 33,
    Backspace: 8,
    Delete: 46,
    Home: 36,
    End: 35,
    ' ': 32,
    Insert: 45,
  }
  const code =
    main === ' '
      ? 'Space'
      : /^[a-z]$/i.test(main)
        ? `Key${main.toUpperCase()}`
        : /^\d$/.test(main)
          ? `Digit${main}`
          : main
  const init = {
    key: main,
    code,
    keyCode:
      codes[main] ||
      (/^F\d{1,2}$/.test(main)
        ? 111 + Number(main.slice(1))
        : main.length === 1
          ? main.toUpperCase().charCodeAt(0)
          : 0),
    bubbles: true,
    cancelable: true,
    ctrlKey: mods.includes('control') || mods.includes('ctrl'),
    shiftKey: mods.includes('shift'),
    altKey: mods.includes('alt') || mods.includes('option'),
    metaKey: mods.includes('meta') || mods.includes('cmd') || mods.includes('command'),
  }
  init.which = init.keyCode
  let prevented = false
  for (const t of ['keydown', 'keypress', 'keyup']) {
    if (t === 'keypress' && main.length !== 1 && main !== 'Enter') continue
    const ev = new w.KeyboardEvent(t, init)
    el.dispatchEvent(ev)
    if (ev.defaultPrevented) prevented = true
  }
  const out = { pressed: key }
  if (prevented) {
    out.handledByPage = true
    return out
  }
  const plain = !init.ctrlKey && !init.metaKey && !init.altKey
  const field =
    el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable) && !el.readOnly && !el.disabled
  if (main === 'PageDown') scrollBy(0, innerHeight * 0.9)
  else if (main === 'PageUp') scrollBy(0, -innerHeight * 0.9)
  else if ((init.ctrlKey || init.metaKey) && main.toLowerCase() === 'a') {
    if (typeof el.select === 'function') el.select()
    else if (el.isContentEditable) {
      const sel = w.getSelection(),
        rg = doc.createRange()
      rg.selectNodeContents(el)
      sel.removeAllRanges()
      sel.addRange(rg)
    }
  } else if (main === 'Enter') {
    if (
      el.tagName === 'BUTTON' ||
      (el.tagName === 'A' && el.href) ||
      /^(button|link|menuitem|option|tab)$/.test(el.getAttribute('role') || '')
    )
      el.click()
    else if (el.form && el.tagName === 'INPUT') {
      try {
        el.form.requestSubmit()
      } catch {
        el.form.submit()
      }
    } else if (field && el.tagName === 'TEXTAREA') {
      try {
        doc.execCommand('insertText', false, '\n')
      } catch {
        /* no newline */
      }
    }
  } else if (main === 'Tab') {
    const f = [
      ...doc.querySelectorAll(
        'a[href],button,input,select,textarea,[tabindex],[contenteditable=true],[contenteditable=""]',
      ),
    ].filter((x) => !x.disabled && x.tabIndex >= 0 && zodVisible(x))
    const i = f.indexOf(el),
      n = f[(i + (init.shiftKey ? -1 : 1) + f.length) % f.length]
    if (n) {
      n.focus()
      out.focused = zodLabel(n).slice(0, 60)
    }
  } else if (field && plain && (main === 'Backspace' || main === 'Delete')) {
    try {
      doc.execCommand(main === 'Backspace' ? 'delete' : 'forwardDelete')
    } catch {
      /* nothing to delete */
    }
  } else if (field && plain && main.length === 1) {
    try {
      doc.execCommand('insertText', false, main)
    } catch {
      /* the field refused it */
    }
  } else if (
    main === ' ' &&
    (el.tagName === 'BUTTON' ||
      el.type === 'checkbox' ||
      el.type === 'radio' ||
      /^(button|checkbox|switch|radio)$/.test(el.getAttribute('role') || ''))
  )
    el.click()
  if (field && (main === 'Backspace' || main === 'Delete' || (plain && main.length === 1)))
    out.value = el.isContentEditable
      ? zodText(el.textContent, 100)
      : el.type === 'password'
        ? '••••'
        : String(el.value).slice(0, 100)
  return out
}

// Type into whatever has the keyboard focus (no ref): a field takes it as in pageSet; a page drawn on a canvas, where there is no field, gets
// the keys one by one (keydown, keypress, keyup: a space, a letter, Enter for a new line), the way pagePress sends them.
function pageTypeFocused(text, clear, submit) {
  const el = zodFocused(),
    tag = el.tagName,
    type = tag === 'INPUT' ? String(el.type || 'text').toLowerCase() : ''
  const t = String(text ?? '')
  const field =
    (tag === 'TEXTAREA' ||
      (tag === 'INPUT' && !/^(submit|button|reset|image|range|color|checkbox|radio|file)$/.test(type)) ||
      el.isContentEditable) &&
    !el.readOnly &&
    !el.disabled
  if (field)
    return { into: 'the field with focus', ...pageSet(null, { el, value: t, clear: !!clear, submit: !!submit }) }
  const chars = [...t].slice(0, 2000)
  let taken = 0
  if (clear) {
    pagePress('Control+a')
    pagePress('Backspace')
  }
  for (const ch of chars) if (pagePress(ch === '\n' ? 'Enter' : ch).handledByPage) taken++
  if (submit) pagePress('Enter')
  const out = {
    into: `what has focus (<${tag.toLowerCase()}>), key by key`,
    typed: `${chars.length} characters`,
    keysTakenByPage: taken,
  }
  if (t.length > chars.length) out.warning = `only the first ${chars.length} characters were typed`
  else if (!taken)
    out.note =
      'the page did not say it took any key (a page drawn on a canvas may not): look at it (browser_screenshot); if nothing changed, click the box first so it has the focus'
  return out
}

// how page.js reaches them (a plain script has no exports)
globalThis.__zodKeys = { press: pagePress, typeFocused: pageTypeFocused }
