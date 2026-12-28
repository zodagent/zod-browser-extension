# Zod Browser

The Chrome extension for [Zod](https://www.zodagent.com): the agent's hands in your own, logged-in Chrome (tabs, pages, forms, bookmarks, history, downloads), and a chat side panel.

It does one job: **act in Chrome when told to.** The rest lives in two other pieces, each with its own job:

| | Job |
|---|---|
| **This extension** | Hands inside Chrome. Finds a host on this computer by itself and takes commands from it. |
| **The [Zod daemon](https://github.com/zodagent/zod-daemon)** | One small program on this computer: the **MCP server** for Claude Code, Cursor and any other agent, plus files, a terminal and routines. |
| **The [Zod web app](https://zodagent.github.io/zod-pwa/)** | The chat and everything you see. Pairs once with the daemon. |

```
agent (Claude Code, Cursor, …) ──MCP──▶ zod-daemon ──WebSocket, 127.0.0.1──▶ this extension ──▶ your Chrome
```

## Set up (about two minutes)

1. **Load the extension.** Download the latest zip from [Releases](../../releases/latest) and unzip it (or use the `chrome` folder of this repository). Open `chrome://extensions`, switch on **Developer mode**, press **Load unpacked** and choose that folder.
   (`zod-daemon extension install` does the download for you and opens that page.)
2. **Install the daemon.** If none is running, the extension opens a setup page by itself with the one line to paste, and its popup shows the same. It connects the moment the daemon runs; nothing to press.

   ```bash
   curl -fsSL https://github.com/zodagent/zod-daemon/releases/latest/download/install.sh | sh
   ```

   Windows: `irm https://github.com/zodagent/zod-daemon/releases/latest/download/install.ps1 | iex`. It checks the download, starts the daemon now and at every login.
3. **Connect an agent.** Claude Code, once:

   ```bash
   claude mcp add --scope user zod-browser -- zod-daemon mcp
   ```

   Any other MCP client: a stdio server with command `zod-daemon` and argument `mcp` (use the full path from `which zod-daemon` if the client does not see your `PATH`).
   The popup's **Setup for any agent** button copies a ready text an agent can follow by itself.

4. **Chat in the side panel.** Open the side panel (toolbar icon, or `Alt+Z`): it shows the Zod web app and pairs it with the daemon by itself (daemon 0.8.2 or newer; Chrome asks once to allow local network access: allow it).

Check it: ask the agent to call `browser_status`, or run `zod-daemon status` (it says whether Chrome is connected).

## Why a daemon, not a script in this extension

Earlier versions shipped a standalone MCP script (`bridge/zod-browser-bridge.mjs`) that needed Bun and a path to it. It did a subset of what the daemon does and had to be kept in step with it, so it was removed in 1.18: the daemon is the one MCP server, and the extension no longer carries a server of any kind. Your own program can still be a host: the wire protocol is in [PROTOCOL.md](PROTOCOL.md).

## What agents get

26 browser tools (`browser_open`, `browser_snapshot`, `browser_click`, `browser_type`, `browser_fill`, `browser_screenshot`, `browser_tabs`, windows, tab groups, bookmarks, history, downloads, …), each action answering with what the page looks like afterwards. An agent works in a window of its own that never takes your focus; several agents work at once. Details and version notes: [chrome/README.md](chrome/README.md).

## Open source

MIT licensed. Issues and pull requests are welcome. Zod itself (the web app, the daemon) is not part of this repository.
