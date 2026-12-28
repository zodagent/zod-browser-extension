// ── The Zod daemon, as far as this extension needs to know it ───────────────────────────────────────────────────────────────────────────
// The extension has one job: be the agent's hands inside Chrome. Everything that lets an agent REACH those hands (an MCP server for Claude Code, Cursor
// and other clients, files, a terminal, routines, the pairing with the Zod web app) is the job of the Zod daemon, a small program on this computer
// (https://github.com/zodagent/zod-daemon). The extension finds it by itself (shared.js), and when it is missing this file holds the one thing the
// extension can do about that: say how to install it. A browser extension cannot run a program, so the person pastes one line; the popup and the
// setup page then notice the daemon the moment it runs and connect, with nothing more to press.
export const DAEMON_DOWNLOAD_URL = 'https://www.zodagent.com/resources/download'
export const WEB_APP_URL = 'https://zodagent.github.io/zod-pwa/'
const RELEASES = 'https://github.com/zodagent/zod-daemon/releases/latest/download'

/** 'windows', 'mac' or 'linux' (what the install line to show depends on). */
export function platform() {
  const p = String(globalThis.navigator?.userAgentData?.platform || globalThis.navigator?.platform || globalThis.navigator?.userAgent || '')
  if (/win/i.test(p)) return 'windows'
  if (/mac|iphone|ipad/i.test(p)) return 'mac'
  return 'linux'
}

/** The lines a person (or an agent acting for them) pastes. `os` is for tests; by default the computer this runs on. */
export function commands(os = platform()) {
  const win = os === 'windows'
  return {
    os,
    // downloads the daemon for this computer, checks its SHA-256, starts it at login and now, and prepares this extension's copy
    install: win ? `irm ${RELEASES}/install.ps1 | iex` : `curl -fsSL ${RELEASES}/install.sh | sh`,
    // for a daemon that is installed but not running
    start: 'zod-daemon start',
    // the web app, already paired with the daemon
    open: 'zod-daemon open',
    // an agent's way in: the daemon IS the MCP server
    claudeCode: 'claude mcp add --scope user zod-browser -- zod-daemon mcp',
    mcpJson: JSON.stringify({ mcpServers: { 'zod-browser': { command: 'zod-daemon', args: ['mcp'] } } }, null, 2),
    where: win ? 'where zod-daemon' : 'which zod-daemon',
  }
}
