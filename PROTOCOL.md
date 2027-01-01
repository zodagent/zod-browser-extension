# The extension's protocol

The extension only does what a host tells it to. A **host** is any program on this computer that speaks the protocol below; the normal one is the
[Zod daemon](https://github.com/zodagent/zod-daemon), which also turns it into an MCP server for agents. If you write your own host, this is everything
you need. Everything is on `127.0.0.1`; nothing is sent anywhere else.

## Finding a host

The extension looks, every 5 seconds, at ports **8780-8789** (the daemon) and **8790-8799** (the Zod desktop app), and connects to every host that answers:

```
GET http://127.0.0.1:<port>/api/browser/hello
→ { "ok": true, "app": "zod-bridge", "daemon": true, "version": "0.8.1", "enabled": true, "connected": false }
```

`app` is `"zod-bridge"` for the daemon (and any host that is not the desktop app) or `"zod"` for the desktop app. `daemon: true` marks the Zod daemon.

```
GET http://127.0.0.1:<port>/api/browser
→ { "ok": true, "token": "<pairing token>" }
```

The token is made by the host (the daemon keeps it in memory). A host must refuse a request whose `Origin` is a web page: only `chrome-extension://…` origins, or
no `Origin` at all (the extension's own service worker), may use these endpoints.

## The socket

```
ws://127.0.0.1:<port>/zod-browser?token=<token>        (wrong token: HTTP 401; not a WebSocket upgrade with a right token: HTTP 400)
```

Extension → host, once the socket opens (and again when the profile's name changes):

```json
{ "type": "hello", "name": "Chrome", "version": "1.18.0", "id": "<extension id>", "instance": "<id of this Chrome profile>", "label": "Work" }
```

Host → extension: `{ "type": "welcome", "server": "...", "extension": "1.18.0" }` (`extension`, optional, is the newest version the host carries; an older extension then reloads itself once).
Every 20 seconds the extension sends `{ "type": "ping" }`; answer `{ "type": "pong" }`.

## Commands

Host → extension: `{ "id": 7, "cmd": "click", "args": { "ref": 3 }, "agent": "optional name" }`. Extension → host, on the same socket:
`{ "id": 7, "ok": true, "result": { … } }` or `{ "id": 7, "ok": false, "error": "…" }`.

`agent` splits one connection into several agents: each name gets its own browser window and its own current tab. Several commands may be in flight at once.

| `cmd` | `args` | What it does |
|---|---|---|
| `tabs` | | List tabs (`yours`, `current` mark the agent's own) |
| `open` | `url`, `foreground?` | New tab in the agent's own window (no focus taken); result has `tabId` and `after` |
| `navigate` | `url?`, `action?` (`back`, `forward`, `reload`), `tabId?` | Go somewhere; waits for the page to load |
| `snapshot` | `tabId?`, `maxText?`, `maxElements?` | Page text and numbered elements (`ref`) |
| `find` | `query`, `limit?`, `tabId?` | Text on the page → a `ref` for what holds it |
| `waitfor` | `text?`, `textGone?`, `selector?`, `url?`, `seconds?`, `tabId?` | Wait for a condition (at most 20 s) |
| `click` | `ref?` or `x`,`y`, `picture?`, `button?`, `double?`, `force?`, `real?`, `tabId?` | Click. By `ref`, the click is a real (trusted) mouse event through the debugger when nothing covers the element (`real: false` keeps the page-level click); the answer says `real: true` (1.19) |
| `hover` | `ref`, `tabId?` | Pointer over an element |
| `type` | `ref?`, `text`, `clear?`, `submit?`, `tabId?` | Type like a keyboard. A `text` that is an absolute path (or several, one per line) typed into a file input uploads the file(s); `file:/abs/path` typed on a button that opens a file picker clicks it and supplies the file(s) (1.19, through the debugger) |
| `fill` | `fields: [{ ref, value }` or `{ ref, checked }]`, `tabId?` | Fill several fields |
| `select` | `ref`, `value`, `tabId?` | Choose a dropdown option |
| `press` | `key`, `tabId?` | Key or combination (`Enter`, `Control+a`, `Space`) |
| `scroll` | `direction` (`up`, `down`, `top`, `bottom`, `to`), `amount?`, `ref?`, `tabId?` | Scroll |
| `wait` | `seconds`, `tabId?` | Wait up to 10 s, then look |
| `eval` | `code`, `tabId?` | JavaScript in the page (body of an async function). A page whose Content Security Policy forbids eval is served through the debugger instead (`via: "debugger"`, 1.19) |
| `screenshot` | `tabId?` | `{ data (base64 JPEG), mimeType, viewport, … }`. A window that is behind others is captured through the debugger (1.19) |
| `activate` | `tabId` | Bring a tab to the front |
| `close` | `tabId` | Close a tab |
| `tabop` | `op` (`pin`, `unpin`, `mute`, `unmute`, `duplicate`, `reload`, `discard`, `move`, `zoom`), `tabId`, `index?`, `windowId?`, `zoom?` | One tab |
| `windows` | `op` (`list`, `create`, `focus`, `state`, `resize`, `close`), `windowId?`, `url?`, `state?`, `width?`, `height?`, `left?`, `top?` | Windows |
| `groups` | `op` (`list`, `add`, `update`, `ungroup`), `tabIds?`, `groupId?`, `title?`, `color?`, `collapsed?` | Tab groups |
| `bookmarks` | `op` (`search`, `recent`, `tree`, `add`, `update`, `remove`), `q?`, `id?`, `url?`, `title?`, `parentId?`, `depth?`, `limit?` | Bookmarks |
| `history` | `op` (`search`, `delete`), `q?`, `days?`, `limit?`, `url?` | History |
| `downloads` | `op` (`list`, `start`, `cancel`, `pause`, `resume`, `show`, `open`), `id?`, `url?`, `filename?`, `q?`, `limit?` | Downloads |
| `recent` | `op` (`list`, `restore`), `sessionId?`, `limit?` | Recently closed tabs and windows |
| `ultra_snapshot` | `tabId?`, `maxElements?`, `maxText?` | One atomic read: `elements` (numbered `index`, `node`, `role`, `label`, `value`, `checked`, `selected`, `expanded`, `operations`, `options`), `actions` (`click`, `fill`, `select`, `scroll_down`, `scroll_up`, `wait`, at most 250 element actions), visible `text` (at most 6000 chars), `marker`, `page_key`, `guards`, `w`, `h`, `scroll`. Node ids are stable across snapshots (`__zodFast`) and also work as `ref` in the ordinary commands. |
| `ultra_act` | `action`, `text?`, `marker?`, `guard?`, `pageKey?`, `tabId?` | Guarded execution of one observed action. Checks `marker` (or `[pageKey, guard]` for clicks/selects) before input, rejects hidden/disabled/covered nodes, uses a trusted debugger click, sets native selects, and answers with `{ executed, real?, ...result, after }`, where `after` is an `ultra_snapshot` taken after a bounded wait (2 animation frames / 50 ms, 200 ms for combobox suggestions). A stale check answers `stale: …`, so the host can re-read and retry. |

A bare address (`example.com/x`) opens as `https`; `localhost`, `127.0.0.1`, `[::1]` and `*.localhost` open as `http`. Every ordinary action answers with an `after` snapshot of the page; `ultra_act` returns the full structured `after` in the same reply. The `ultra_*` commands let a host run an indexed, screenshot-free agent loop with one browser call per decision: read once with `ultra_snapshot`, ask the model for an operation and an element index, execute with `ultra_act`, and use its `after` as the next observation.

## MCP

The extension itself serves no MCP. The Zod daemon does (`zod-daemon mcp`, stdio), with one tool per command above (`browser_tabs`, `browser_open`, …), and more for files, a terminal and the web.
