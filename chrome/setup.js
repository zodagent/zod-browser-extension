// The setup page (setup.html): opened once, by background.js, when the extension is installed and no Zod daemon is found. It shows the one line that
// installs the daemon, then follows the extension's own connection state and ticks the step off the moment the daemon joins: nothing to press.
import { setupText } from './agent-setup.js'
import { DAEMON_DOWNLOAD_URL, WEB_APP_URL, commands } from './daemon.js'

const $ = (id) => document.getElementById(id)
const cmd = commands()
$('install').textContent = cmd.install
$('cc').textContent = cmd.claudeCode
$('dl').href = DAEMON_DOWNLOAD_URL
$('webapp').href = WEB_APP_URL

function copy(btn, text) {
  const label = btn.textContent
  navigator.clipboard.writeText(text).then(
    () => (btn.textContent = 'Copied'),
    () => (btn.textContent = 'Could not copy'),
  )
  setTimeout(() => (btn.textContent = label), 2000)
}
$('copyInstall').onclick = (e) => copy(e.target, cmd.install)
$('copyCc').onclick = (e) => copy(e.target, cmd.claudeCode)
$('copyUpd').onclick = (e) => copy(e.target, 'zod-daemon extension install')
$('copyAny').onclick = (e) => copy(e.target, setupText({ version: chrome.runtime.getManifest().version }))

async function look() {
  const s = await chrome.runtime.sendMessage({ type: 'state' }).catch(() => null)
  const on = (s?.count || 0) > 0
  $('status').classList.toggle('on', on)
  $('s1').classList.toggle('done', on)
  $('statusTxt').textContent = on ? 'Connected: the daemon and this Chrome found each other.' : 'Waiting for the daemon…'
}
void look()
setInterval(look, 2000)
