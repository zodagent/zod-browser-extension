// The text the popup's "Copy setup for another agent" button puts on the clipboard: what another AI agent (Claude Code, Cursor, Claude Desktop, any
// MCP client) needs to use this browser, and how to work in it well. Plain text, no page, no chrome.* calls. The agent reaches this extension through
// the Zod daemon (daemon.js), which is the MCP server: the extension itself serves nothing.
import { commands } from './daemon.js'

/** @param {{ version?: string, os?: string }} [o] */
export function setupText({ version = '', os } = {}) {
  const c = commands(os)
  return `# Zod Browser: let an AI agent use this Chrome

The Zod Browser extension${version ? ` (version ${version})` : ''} lets an agent read and act in the person's real Chrome, logged in as them. An agent reaches it through the Zod daemon, a small program on this computer that is the MCP server (and also gives files, a terminal and web search). Nothing leaves this computer: the daemon listens on 127.0.0.1 only, and only this extension can pair with it. No account, token or key is needed.

## Connect (about a minute)

1. The daemon. Check with: zod-daemon status   (not found? install it, it also starts it and keeps it running at login)

       ${c.install}

   Installed but stopped:  ${c.start}

2. Tell the agent's MCP client about it, once.

   Claude Code:

       ${c.claudeCode}

   Any other MCP client (Cursor, Claude Desktop, ...): add a stdio MCP server. If the client does not find "zod-daemon" on its PATH, use the full path that \`${c.where}\` prints.

${c.mcpJson}

3. Start a new session of the agent. This extension joins the daemon by itself (its popup says "Connected").

## Check that it works

Call browser_status: it says whether Chrome is connected. If it is not: Chrome must be open, the extension's popup must show the daemon and have its switch "Let Zod use Chrome" on, and \`zod-daemon status\` must say the daemon runs. Reload the extension in chrome://extensions if it was just updated.

## How to work in the browser

- You have a browser window of your own, opened without taking the focus, and your own current tab. Other agents have theirs, so several agents work at the same time. Open a page with browser_open { url }: it returns the tab id and what the page looks like. The person's own tabs and focus are never touched. browser_open { foreground: true } opens it in the person's window, only when they want to watch.
- Look before you act: browser_snapshot lists the page's text and its numbered elements (refs). Then use browser_click { ref }, browser_fill, browser_type, browser_press, browser_select and browser_scroll. An action answers with what the page looks like afterwards. Use browser_wait_for for content that arrives late, and browser_screenshot to see the page.
- browser_tabs lists the tabs; the ones with yours: true are yours. browser_navigate goes to an address, back, forward or reload in a tab. "localhost:3000" and other local addresses open as http, anything else bare opens as https.
- You are signed in as the person. Ask them before anything that sends, pays, deletes or posts.
- browser_activate and the windows tools bring things to the front: use them only when the person asks.
`
}
