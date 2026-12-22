import { setupText } from './agent-setup.js'
import { DESKTOP_URL, settings } from './shared.js'

const $ = (id) => document.getElementById(id)
$('get').href = DESKTOP_URL
let cfg = {}
const sw = (id, on) => $(id).classList.toggle('on', !!on)
async function show() {
  cfg = await settings()
  $('address').value = cfg.address
  $('token').value = cfg.token
  sw('sw', !cfg.paused)
  sw('tk', cfg.ticker !== false)
  sw('dbg', await chrome.permissions.contains({ permissions: ['debugger'] }).catch(() => false))
  const [s, f] = await Promise.all([
    chrome.runtime.sendMessage({ type: 'state' }).catch(() => null),
    chrome.runtime.sendMessage({ type: 'find' }).catch(() => null),
  ])
  const found = !!f?.ok
  const links = (s?.links || []).filter((l) => l.connected)
  const names = { zod: 'Zod app', bridge: 'Agent bridge' }
  const box = $('linksBox')
  box.hidden = !links.length
  // one line when closed ("Zod app ×7 · Agent bridge"), the addresses one per line when opened: no clock times, no repeated names
  const kinds = [...new Set(links.map((l) => l.kind))]
  $('hostsSum').textContent = kinds
    .map((k) => {
      const n = links.filter((l) => l.kind === k).length
      return `${names[k] || k}${n > 1 ? ` ×${n}` : ''}`
    })
    .join(' · ')
  $('hostList').replaceChildren(
    ...links.map((l) => {
      const row = document.createElement('div')
      row.className = 'hostrow'
      const who = document.createElement('b')
      who.textContent = names[l.kind] || l.kind
      const where = document.createElement('span')
      where.textContent = l.address.replace(/^https?:\/\//, '')
      row.append(who, where)
      return row
    }),
  )
  document.body.classList.toggle('off', !found && !links.length) // only "connect to the app first" until something is running
  document.documentElement.dataset.link = links.length ? 'on' : 'off' // the logo is the light: green connected, red not
  $('title').textContent = links.length ? 'Connected' : found ? 'Host found' : 'Zod'
  $('msg').textContent = links.length
    ? 'Zod and your agents can use this browser.'
    : found
      ? 'Connecting…'
      : 'Not connected. Open the Zod app, or run the bridge for Claude Code (see the extension README): this connects by itself.'
  $('get').style.display = found ? 'none' : ''
  if (f?.extensionVersion && f.extensionVersion !== chrome.runtime.getManifest().version)
    $('msg').textContent +=
      ' (The app has extension ' +
      f.extensionVersion +
      ': reload this extension in chrome://extensions after updating.)'
}
// the side panel opens only inside the click itself: nothing may be awaited before the call, so the window's id is read ahead
let winId = null
chrome.windows.getCurrent().then((w) => {
  winId = w.id
})
$('panel').onclick = () => {
  if (!chrome.sidePanel?.open) {
    // Chrome has not given this extension the side panel: it was not reloaded after the update, or Chrome is older than 114
    $('msg').textContent =
      'This Chrome has not given the extension its side panel. Reload the extension in chrome://extensions (and update Chrome if it is older than 114). Opening Zod in a tab instead.'
    chrome.runtime
      .sendMessage({ type: 'find' })
      .then((f) => chrome.tabs.create({ url: f?.ok ? `${f.address}/` : DESKTOP_URL }))
      .catch(() => {})
    return
  }
  if (winId == null) return
  chrome.sidePanel
    .open({ windowId: winId })
    .then(() => window.close())
    .catch((e) => {
      $('msg').textContent = `Chrome would not open the side panel: ${e?.message}`
    })
}
$('app').onclick = async () => {
  const f = await chrome.runtime.sendMessage({ type: 'find' }).catch(() => null)
  chrome.tabs.create({ url: f?.ok ? `${f.address}/` : DESKTOP_URL })
  window.close()
}
$('sw').onclick = async () => {
  await chrome.storage.local.set({ paused: !cfg.paused })
  setTimeout(show, 500)
}
$('tk').onclick = async () => {
  await chrome.storage.local.set({ ticker: cfg.ticker === false })
  void show()
}
// the permission to take a picture of a window that is behind (the debugging protocol): asked for here, in a click, because Chrome only asks then
$('dbg').onclick = async () => {
  const has = await chrome.permissions.contains({ permissions: ['debugger'] }).catch(() => false)
  if (has) await chrome.permissions.remove({ permissions: ['debugger'] }).catch(() => {})
  else await chrome.permissions.request({ permissions: ['debugger'] }).catch(() => false)
  void show()
}
$('copy').onclick = async () => {
  // what another agent needs to connect to this browser and work in it (agent-setup.js)
  try {
    await navigator.clipboard.writeText(setupText({ version: chrome.runtime.getManifest().version }))
    $('copy').textContent = 'Copied: paste it to your agent'
  } catch {
    $('copy').textContent = 'Could not copy'
  }
  setTimeout(() => {
    $('copy').textContent = 'Copy setup for another agent'
  }, 2500)
}
$('pair').onclick = async () => {
  $('msg').textContent = 'Looking for Zod…'
  await chrome.runtime.sendMessage({ type: 'pair', address: cfg.address }).catch(() => null)
  setTimeout(show, 900)
}
$('save').onclick = async () => {
  await chrome.storage.local.set({
    address: $('address').value.trim() || cfg.address,
    token: $('token').value.trim(),
    paused: false,
  })
  $('msg').textContent = 'Connecting…'
  setTimeout(show, 1200)
}
// the name of this Chrome profile, kept in this profile's own storage and told to every host
chrome.storage.local.get('profileLabel').then((v) => {
  $('profileLabel').value = v.profileLabel || ''
})
$('profileLabel').onchange = () =>
  chrome.storage.local.set({ profileLabel: $('profileLabel').value.trim().slice(0, 40) })
void show()
setInterval(show, 3000)

{
  const M = globalThis.__zodMark,
    path = document.querySelector('.zlogo path')
  if (path) {
    if (M)
      M.runMarkLoop(({ outerPts, innerPts }) => path.setAttribute('d', M.markPathD(outerPts, innerPts)), {
        reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
      })
    else path.setAttribute('d', 'M256 91 398.9 173.5 398.9 338.5 256 421 113.1 338.5 113.1 173.5Z')
  }
}
