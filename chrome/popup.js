// ── The toolbar popup ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// One status line says whether it works. Under it only what applies: nothing runs → the one step to install the daemon; running → the master switch,
// how to connect an agent, the chat; everything else folds into Settings. States: off (nothing found), connecting, on, paused.
import { setupText } from './agent-setup.js'
import { DAEMON_DOWNLOAD_URL, WEB_APP_URL, commands } from './daemon.js'
import { newer, settings } from './shared.js'

const $ = (id) => document.getElementById(id)
const cmd = commands()
const version = chrome.runtime.getManifest().version
$('ver').textContent = `v${version}`
$('dl').href = DAEMON_DOWNLOAD_URL
$('installCmd').textContent = cmd.install

/** Put text on the clipboard and say so on the button for a moment. */
async function copyTo(id, text, done, back) {
  try {
    await navigator.clipboard.writeText(text)
    $(id).textContent = done
  } catch {
    $(id).textContent = 'Could not copy'
  }
  setTimeout(() => ($(id).textContent = back), 2200)
}
// where "web app" goes: the desktop app's own address when that runs, otherwise the Zod web app
const appUrl = (f) => (f?.ok && f.app === 'zod' ? `${f.address}/` : WEB_APP_URL)
const NAMES = { daemon: 'the Zod daemon', bridge: 'the Zod daemon', zod: 'the Zod app' }
const sw = (id, on) => $(id).classList.toggle('on', !!on)

let cfg = {}
async function show() {
  cfg = await settings()
  $('address').value ||= cfg.address
  $('token').value ||= cfg.token
  sw('sw', !cfg.paused)
  sw('tk', cfg.ticker !== false)
  sw('dbg', cfg.debugPictures === true)
  sw('share', cfg.sharePage !== false)
  const [s, f] = await Promise.all([
    chrome.runtime.sendMessage({ type: 'state' }).catch(() => null),
    chrome.runtime.sendMessage({ type: 'find' }).catch(() => null),
  ])
  const links = (s?.links || []).filter((l) => l.connected)
  const found = !!f?.ok
  const state = cfg.paused ? 'paused' : links.length ? 'on' : found ? 'connecting' : 'off'
  document.body.dataset.state = state
  for (const el of document.querySelectorAll('[data-show]')) el.hidden = !el.dataset.show.split(',').includes(state)

  const hosts = [...new Set(links.map((l) => NAMES[l.kind] || 'Zod'))]
  $('status').textContent =
    state === 'on'
      ? `Connected to ${hosts.join(' and ')}`
      : state === 'paused'
        ? 'Paused: agents cannot use this Chrome'
        : state === 'connecting'
          ? 'Found Zod, connecting…'
          : 'Not connected: the Zod daemon is not running'
  $('mainTitle').textContent = cfg.paused ? 'Agents are paused' : 'Agents can use this Chrome'
  $('mainSub').textContent = cfg.paused
    ? 'Switch on to let them work again.'
    : 'They work in a window of their own and never take over your tabs. Switch off to pause.'

  // the host list, and what the daemon says about its copy of this extension
  $('hostList').replaceChildren(
    ...(links.length
      ? links.map((l) => {
          const row = document.createElement('div')
          row.className = 'hostrow'
          const who = document.createElement('b')
          who.textContent = NAMES[l.kind] ? NAMES[l.kind].replace(/^the /, '') : 'Zod'
          const where = document.createElement('span')
          where.textContent = l.address.replace(/^https?:\/\//, '')
          row.append(who, where)
          return row
        })
      : [Object.assign(document.createElement('small'), { textContent: 'No host connected.' })]),
  )
  const offered = links.map((l) => l.offered).filter(Boolean).sort((a, b) => (newer(a, b) ? -1 : 1))[0]
  $('updInfo').textContent = !offered
    ? `This is version ${version}.`
    : newer(offered, version)
      ? `This is version ${version}; the daemon has ${offered} ready.`
      : newer(version, offered)
        ? `This is version ${version}. The daemon's copy is ${offered} (older, so nothing to update).`
        : `This is version ${version}, the newest the daemon has.`
  // a newer version is waiting: the extension reloads itself once when told; if it is still older, say how to finish
  const stale = !!offered && newer(offered, version)
  $('update').hidden = !stale
  if (stale) {
    $('updateTitle').textContent = `Version ${offered} is ready`
    $('updateMsg').textContent = `This is ${version}. Reloading picks up the new files. If it stays on ${version}, Chrome loaded the extension from a folder the daemon does not update: run zod-daemon extension install and load that folder.`
  }
}

// the side panel opens only inside the click itself: nothing may be awaited before the call, so the window's id is read ahead
let winId = null
chrome.windows.getCurrent().then((w) => {
  winId = w.id
})
$('panel').onclick = () => {
  if (!chrome.sidePanel?.open) {
    $('status').textContent =
      'This Chrome has not given the extension its side panel: reload the extension in chrome://extensions (Chrome 114 or newer). Opening the web app instead.'
    chrome.runtime.sendMessage({ type: 'find' }).then((f) => chrome.tabs.create({ url: appUrl(f) })).catch(() => {})
    return
  }
  if (winId == null) return
  chrome.sidePanel
    .open({ windowId: winId })
    .then(() => window.close())
    .catch((e) => {
      $('status').textContent = `Chrome would not open the side panel: ${e?.message}`
    })
}
$('app').onclick = async () => {
  const f = await chrome.runtime.sendMessage({ type: 'find' }).catch(() => null)
  chrome.tabs.create({ url: appUrl(f) })
  window.close()
}
$('sw').onclick = async () => {
  await chrome.storage.local.set({ paused: !cfg.paused })
  setTimeout(show, 400)
}
$('tk').onclick = async () => {
  await chrome.storage.local.set({ ticker: cfg.ticker === false })
  void show()
}
// whether to use the debugging protocol for a picture of a window that is behind (the "debugger" permission is granted at install: Chrome cannot make it optional)
$('dbg').onclick = async () => {
  await chrome.storage.local.set({ debugPictures: cfg.debugPictures !== true })
  void show()
}
$('share').onclick = async () => {
  await chrome.storage.local.set({ sharePage: cfg.sharePage === false })
  void show()
}
$('copy').onclick = () => copyTo('copyTxt', setupText({ version }), 'Copied: paste it to your agent', 'Other agents…')
$('copyCc').onclick = () => copyTo('copyCcTxt', cmd.claudeCode, 'Copied: paste in a terminal', 'Add to Claude Code')
$('copyInstall').onclick = () => copyTo('copyInstallTxt', cmd.install, 'Copied: paste in a terminal', 'Copy the line')
$('copyStart').onclick = () => copyTo('copyStart', cmd.start, 'Copied', 'Copy')
$('copyUpd').onclick = () => copyTo('copyUpd', 'zod-daemon extension install', 'Copied', 'Copy')
$('reload').onclick = () => chrome.runtime.reload()
$('pair').onclick = async () => {
  $('status').textContent = 'Looking for Zod…'
  await chrome.runtime.sendMessage({ type: 'pair', address: cfg.address }).catch(() => null)
  setTimeout(show, 900)
}
$('adv').onclick = (e) => {
  e.preventDefault()
  $('advBox').hidden = !$('advBox').hidden
}
$('save').onclick = async () => {
  await chrome.storage.local.set({
    address: $('address').value.trim() || cfg.address,
    token: $('token').value.trim(),
    paused: false,
  })
  $('status').textContent = 'Connecting…'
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
