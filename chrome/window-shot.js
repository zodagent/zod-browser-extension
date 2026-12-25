// ── The whole browser window, drawn the way a desktop screenshot shows the screen ────────────────────────────────────────────────
// A desktop screenshot is the screen with the window on it; captureVisibleTab gives only the page. This adds the browser's own frame
// (tab strip and toolbar) and a margin for the desktop, so a browser screenshot looks like a desktop screenshot in the chat.
// The page is drawn 1:1 inside the frame: nothing is cropped or stretched, and a point on the picture still maps to the page
// (take the frame off with offset, then divide by scale). When the window's size cannot be read, the plain page picture is returned.

const MARGIN = 24

/** Where the page sat inside the last picture of a tab (for browser_click { picture: true }); zero when none matches. */
let last = { tabId: null, offset: { x: 0, y: 0 } }
export const offsetFor = (tabId) => (last.tabId === tabId ? last.offset : { x: 0, y: 0 })
const DESKTOP = '#17181a'
const WINDOW = '#2b2d31'

/** Is the window the tab is in the one in front? A window behind others is not drawn, so Chrome may never answer captureVisibleTab for it. */
export async function isFront(tab) {
  try {
    return !!(await chrome.windows.get(tab.windowId)).focused
  } catch {
    return false
  }
}

/** The "debugger" permission (Chrome cannot make it optional) used only when the person turns "Pictures when Chrome is behind" on in the popup: it lets a picture be taken of a window that is not in front. */
export async function canDebug() {
  try {
    return !!chrome.debugger && !!(await chrome.storage.local.get({ debugPictures: false })).debugPictures
  } catch {
    return false
  }
}

/** The page as a picture through the debugging protocol (Page.captureScreenshot): it works for a window that is behind others or on another desktop. */
async function debuggerShot(tab) {
  const target = { tabId: tab.id }
  await chrome.debugger.attach(target, '1.3')
  try {
    const r = await chrome.debugger.sendCommand(target, 'Page.captureScreenshot', { format: 'jpeg', quality: 70 })
    return `data:image/jpeg;base64,${r.data}`
  } finally {
    await chrome.debugger.detach(target).catch(() => {})
  }
}

/** The page picture: captureVisibleTab only while its window is in front (otherwise it can hang); a window behind uses the debugging protocol when the person allowed it. */
async function pagePicture(tab) {
  if (!(await isFront(tab)) && (await canDebug())) return debuggerShot(tab)
  return chrome.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: 70 })
}

export async function windowShot(tab) {
  const page = await pagePicture(tab)
  const plain = { data: page, scale: 1, offset: { x: 0, y: 0 }, viewport: null }
  let dpr = null
  try {
    dpr = (
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => ({ dpr: devicePixelRatio, w: innerWidth, h: innerHeight }),
      })
    )[0]?.result
  } catch {
    /* a page that cannot be scripted (chrome:// and the like): the picture alone */
  }
  const viewport = dpr ? { width: dpr.w, height: dpr.h } : null
  try {
    if (!dpr) return plain
    const win = await chrome.windows.get(tab.windowId)
    const s = dpr.dpr || 1
    if (!win?.width || !win?.height) return { ...plain, scale: s, viewport }
    last = { tabId: tab.id, offset: { x: 0, y: 0 } }
    const pw = Math.round(dpr.w * s),
      ph = Math.round(dpr.h * s),
      ww = Math.round(win.width * s),
      wh = Math.round(win.height * s)
    const px = Math.max(0, Math.round((ww - pw) / 2)),
      py = Math.max(0, wh - ph - px),
      m = Math.round(MARGIN * s)
    if (ww < 40 || wh < 40 || pw > ww || ph > wh) return plain
    const bmp = await createImageBitmap(await (await fetch(page)).blob())
    const cv = new OffscreenCanvas(ww + m * 2, wh + m * 2)
    const g = cv.getContext('2d')
    g.fillStyle = DESKTOP
    g.fillRect(0, 0, cv.width, cv.height)
    g.fillStyle = WINDOW
    g.fillRect(m, m, ww, wh)
    g.drawImage(bmp, 0, 0, bmp.width, bmp.height, m + px, m + py, pw, ph)
    bmp.close()
    const blob = await cv.convertToBlob({ type: 'image/jpeg', quality: 80 })
    const data = await new Promise((res, rej) => {
      const fr = new FileReader()
      fr.onload = () => res(String(fr.result))
      fr.onerror = () => rej(fr.error)
      fr.readAsDataURL(blob)
    })
    last = { tabId: tab.id, offset: { x: m + px, y: m + py } }
    return { data, scale: s, offset: last.offset, viewport }
  } catch {
    return plain
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
/**
 * The picture of a tab that shows in its window, tried again a few times (a page still being drawn, a canvas app, can fail or hang). A window
 * that is not in front is not drawn, and Chrome may then never answer: with the debugger permission the picture comes from the debugging
 * protocol; without it one short try is made, and the error says plainly what to do instead of timing out three times.
 */
export async function shootTab(tab) {
  const behind = !(await isFront(tab)) && !(await canDebug())
  const tries = behind ? 1 : 3
  for (let i = 0; ; i++) {
    await sleep(250 + i * 400)
    try {
      return await Promise.race([
        windowShot(tab),
        sleep(behind ? 4000 : 8000).then(() => Promise.reject(new Error('the picture took too long'))),
      ])
    } catch (e) {
      if (i < tries - 1) continue
      const why = String(e?.message || e)
      throw new Error(
        behind
          ? `Chrome is not the front window, so it did not draw the page (${why}). Bring the window to the front (browser_activate), or switch on "Pictures when Chrome is behind" in the Zod popup (the extension's icon) and try again.`
          : why,
      )
    }
  }
}
