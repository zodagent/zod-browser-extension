# Zod Browser

The Chrome extension for [Zod](https://www.zodagent.com): a chat side panel beside any page, and the agent's hands in your browser (tabs, pages, forms, bookmarks, history, downloads), logged in as you.

It finds the Zod app (or the small bridge in `bridge/`) on this computer by itself and pairs with it.

## Install

1. Download the latest zip from [Releases](../../releases/latest) and unzip it.
2. Open `chrome://extensions`, switch on **Developer mode**, press **Load unpacked** and choose the unzipped `chrome` folder.
3. Open Zod. The extension pairs by itself and the icon shows **ON**.

## Use it from any MCP client

`bridge/zod-browser-bridge.mjs` is a tiny MCP server (stdio) that gives Claude Code, Cursor or Claude Desktop the same browser tools, with no Zod app running:

```bash
bun bridge/zod-browser-bridge.mjs --install
```

Details: [chrome/README.md](chrome/README.md).
