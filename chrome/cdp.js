// ── Real input, files and unrestricted JavaScript, through Chrome's debugging protocol ────────────────────────────────────────────────
// What a page's own scripts cannot do from inside it, the debugger permission can: a click the page sees as a person's (a trusted mouse event, so
// menus, uploads and "isTrusted" checks work), a file put into an <input type=file> (or into the file picker a button opens), and JavaScript that
// the page's Content Security Policy would refuse (LinkedIn, GitHub and most big sites). Chrome shows its "started debugging this browser" bar on
// a tab while this is attached, and it is let go again a few seconds after the last command.
// Everything here is used only when the host asks for it, one tab at a time, and falls back to the page-level way when the debugger is busy
// (a tab that already has DevTools open refuses a second debugger).

const IDLE_MS = 6000
const held = new Map() // tabId -> idle timer

chrome.debugger?.onDetach?.addListener((src) => {
  clearTimeout(held.get(src.tabId))
  held.delete(src.tabId)
})

export async function attach(tabId) {
  if (!chrome.debugger) throw new Error('this Chrome has no debugger access for the extension')
  if (!held.has(tabId)) {
    try {
      await chrome.debugger.attach({ tabId }, '1.3')
    } catch (e) {
      const m = String(e?.message || e)
      if (!/already attached/i.test(m)) throw new Error(`the debugger could not be attached (${m})`)
      // attached by this extension a moment ago (or by DevTools: the first command then says so)
    }
  }
  clearTimeout(held.get(tabId))
  held.set(tabId, setTimeout(() => detach(tabId), IDLE_MS))
}

export async function detach(tabId) {
  clearTimeout(held.get(tabId))
  held.delete(tabId)
  await chrome.debugger.detach({ tabId }).catch(() => {})
}

/** One protocol command in a tab (attaching first). */
export async function send(tabId, method, params = {}) {
  await attach(tabId)
  try {
    return await chrome.debugger.sendCommand({ tabId }, method, params)
  } catch (e) {
    throw new Error(`${method}: ${String(e?.message || e)}`)
  }
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

/** A real mouse click at a point of the page's view (CSS pixels): the pointer moves there, then presses and lets go. */
export async function realClick(tabId, x, y, { button = 'left', double = false } = {}) {
  const b = button === 'right' ? 'right' : button === 'middle' ? 'middle' : 'left'
  await send(tabId, 'Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' })
  for (let n = 1; n <= (double ? 2 : 1); n++) {
    await send(tabId, 'Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: b, buttons: 1, clickCount: n })
    await send(tabId, 'Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: b, buttons: 0, clickCount: n })
    if (n < 2 && double) await wait(40)
  }
}

/** JavaScript in the page's own world, with its security policy not in the way. `code` is the body of an async function, as for browser_eval. */
export async function evaluate(tabId, code) {
  const r = await send(tabId, 'Runtime.evaluate', {
    expression: `(async () => {\n${String(code)}\n})()`,
    awaitPromise: true,
    returnByValue: true,
    userGesture: true,
  })
  if (r.exceptionDetails) {
    const d = r.exceptionDetails
    throw new Error(String(d.exception?.description || d.exception?.value || d.text || 'the code failed').split('\n')[0])
  }
  const v = r.result?.value
  let text
  try {
    text = JSON.stringify(v === undefined ? null : v)
  } catch {
    text = String(v)
  }
  return { result: text.length > 20000 ? `${text.slice(0, 20000)}…` : text, type: typeof v, via: 'debugger' }
}

/** A picture of the page through the protocol: it works for a window that is behind others or on another desktop. */
export async function picture(tabId) {
  const r = await send(tabId, 'Page.captureScreenshot', { format: 'jpeg', quality: 70 })
  return `data:image/jpeg;base64,${r.data}`
}

// the next time the tab's debugger reports an event of this kind (the file picker opening), or nothing after ms
function nextEvent(tabId, method, ms) {
  return new Promise((resolve) => {
    const done = (v) => {
      chrome.debugger.onEvent.removeListener(on)
      clearTimeout(t)
      resolve(v)
    }
    const on = (src, m, params) => {
      if (src.tabId === tabId && m === method) done(params)
    }
    const t = setTimeout(() => done(null), ms)
    chrome.debugger.onEvent.addListener(on)
  })
}

/**
 * Put files (absolute paths on this computer) into a file input. `mark` names an attribute already set on the input (a direct upload); otherwise
 * `open` is called to do whatever opens the file picker (a real click on the button), and the picker's input receives the files instead of the picker showing.
 */
export async function setFiles(tabId, files, { mark, open } = {}) {
  await send(tabId, 'DOM.enable')
  if (mark) {
    const found = await send(tabId, 'Runtime.evaluate', { expression: `document.querySelector('[${mark}]')` })
    const objectId = found.result?.objectId
    if (!objectId) throw new Error('the file input is gone: read the page again')
    await send(tabId, 'DOM.setFileInputFiles', { files, objectId })
    return { files: files.length, via: 'input' }
  }
  await send(tabId, 'Page.enable')
  await send(tabId, 'Page.setInterceptFileChooserDialog', { enabled: true })
  // Many pages (LinkedIn among them) make a file input out of thin air and call .click() on it, so it is in no document and the picker event
  // names no node. While this runs, such a click is caught: the input is kept, and the files go straight into it.
  await send(tabId, 'Runtime.evaluate', {
    expression: `(() => {
      const P = HTMLInputElement.prototype
      if (!P.__zodClick) {
        P.__zodClick = P.click
        P.click = function () {
          if (this.type === 'file' && window.__zodCatch) { window.__zodLast = this; return }
          return P.__zodClick.apply(this, arguments)
        }
      }
      window.__zodCatch = true
      window.__zodLast = null
    })()`,
  })
  try {
    const opened = nextEvent(tabId, 'Page.fileChooserOpened', 5000)
    await open()
    // whichever comes first: the picker's own event, or the page's detached input
    const caught = (async () => {
      for (let i = 0; i < 50; i++) {
        const r = await send(tabId, 'Runtime.evaluate', { expression: 'window.__zodLast' })
        if (r.result?.objectId) return r.result.objectId
        await wait(100)
      }
      return null
    })()
    const first = await Promise.race([opened.then((e) => ({ e })), caught.then((o) => ({ o }))])
    const ev = first.e || (await Promise.race([opened, wait(300).then(() => null)]))
    if (ev?.backendNodeId) {
      await send(tabId, 'DOM.setFileInputFiles', {
        files: ev.mode === 'selectSingle' ? files.slice(0, 1) : files,
        backendNodeId: ev.backendNodeId,
      })
      return { files: files.length, via: 'file picker' }
    }
    const objectId = first.o || (await caught)
    if (!objectId) throw new Error('clicking it did not open a file picker')
    await send(tabId, 'DOM.setFileInputFiles', { files, objectId })
    return { files: files.length, via: 'the page\'s own file input' }
  } finally {
    await send(tabId, 'Runtime.evaluate', { expression: 'window.__zodCatch = false' }).catch(() => {})
    await send(tabId, 'Page.setInterceptFileChooserDialog', { enabled: false }).catch(() => {})
  }
}
