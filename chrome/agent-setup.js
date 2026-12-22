// The text the popup's "Copy setup for another agent" button puts on the clipboard: what another AI agent (Claude Code, Cursor, Claude Desktop, any
// MCP client) needs to connect to this browser through the extension, and how to work in it well. Plain text, no page, no chrome.* calls.

/** @param {{ version?: string }} [o] */
export function setupText({ version = '' } = {}) {
  return `# Zod Browser: let an AI agent use this Chrome

The Zod Browser extension${version ? ` (version ${version})` : ''} lets an agent read and act in the person's real Chrome, logged in as them. An agent connects through a small MCP server, the bridge, that runs next to the agent. Nothing leaves this computer: the bridge listens on 127.0.0.1 only, and only this extension can pair with it. No account, token or key is needed.

## Connect (about a minute)

You need: Chrome with this extension loaded, Bun (https://bun.sh), and the extension's switch "Let Zod use Chrome" on (it is on by default).

Claude Code, once:

    bun <BRIDGE> --install

Then start a new Claude Code session. Claude Code runs the bridge itself, and this extension joins it within seconds (its popup then says "Connected to 1 host").

Any other MCP client (Cursor, Claude Desktop, ...): add a stdio MCP server:

    { "mcpServers": { "zod-browser": { "command": "bun", "args": ["<BRIDGE>"] } } }

<BRIDGE> is the full path of the file zod-browser-bridge.mjs:
- in an installed Zod: the bridge/ folder inside this extension's folder (chrome://extensions > Zod Browser > Details shows where that is);
- in the Zod source code: extension/bridge/zod-browser-bridge.mjs.

## Check that it works

Call browser_status: it says whether the extension is connected. If it is not: Chrome must be open, the popup of this extension must list a host and have its switch on, and ports 8780-8789 must be free. Reload the extension in chrome://extensions if it was just updated.

## How to work in the browser

- You have a browser window of your own, opened without taking the focus, and your own current tab. Other agents have theirs, so several agents work at the same time. Open a page with browser_open { url }: it returns the tab id and what the page looks like. The person's own tabs and focus are never touched. browser_open { foreground: true } opens it in the person's window, only when they want to watch.
- Look before you act: browser_snapshot lists the page's text and its numbered elements (refs). Then use browser_click { ref }, browser_fill, browser_type, browser_press, browser_select and browser_scroll. An action answers with what the page looks like afterwards. Use browser_wait_for for content that arrives late, and browser_screenshot to see the page.
- browser_tabs lists the tabs; the ones with yours: true are yours. browser_navigate goes to an address, back, forward or reload in a tab.
- You are signed in as the person. Ask them before anything that sends, pays, deletes or posts.
- browser_activate and the windows tools bring things to the front: use them only when the person asks.
`
}
