# Zod Browser (Chrome extension)

**Made for Google Chrome only** (116 or newer; Chromium-based browsers that run Chrome extensions may work but are not supported). It uses Chrome's own features: the side panel, tab groups, bookmarks, history, downloads and recently-closed sessions.

A chat with Zod beside any page, and the agent's hands in your browser. It works through the **Zod daemon** on this computer (the MCP server and hub for agents; see the [top-level README](../README.md) for setup) or the older Zod desktop app, and talks only to them, on `127.0.0.1`.

**What you get**

- **The side panel is the Zod app itself.** It shows the app's own page (the one the desktop app also serves to this computer's browser) in the panel, so it is the same chat, model, vaults, routines and settings as the desktop window, and every app update reaches it with no extension update. The extension keeps only the browser control, the page tab and the toolbar popup. (Earlier versions drew a second, smaller chat of their own; the descriptions below that mention it are about the app's chat now.)
- **Side panel**: a chat with Zod made for the browser, beside any page (toolbar icon > *Open side panel*, `Alt+Z`, the tab on the page, or right-click > *Open Zod side panel*). It has Zod's full power: the app's model (changeable from the panel), tools, memory and approvals. It knows the page you are on (title, address, your selection; its text with *Read page*), takes attached files, a picture of the page and dictation, `@` for memories and `/` for skills, an *Ask first* switch and the model picker at the top (Ask first is shared with the app; using the panel switches Chrome control on, and the terminal and screen control stay in the desktop app), *Remember* and *Save this page to Zod memory* into the desktop app, and *Open this chat in the app*, recent chats, and Copy / Retry on answers. It shows what the agent is doing and asks Allow / Deny like the app; its chats are saved by the app, so they are in the desktop window too.
- **Context view**: a button at the top of the panel switches between the chat and its context: the model and provider, what Zod may use (Browser control and Ask before acting, switchable here), how full the context window is and by what, and the connected connectors. The cards fold, and the choice is remembered.
- **Web view on click**: the toolbar popup's *Open web view* opens the whole Zod app in a tab when you want it, and the panel's arrow opens the current chat there. Nothing opens by itself.
- **A Zod tab on every website**: a small tab on the right edge. It shows if Zod is connected, says in a line what the agent is doing in the page ("Clicking…"), and opens the side panel. Drag its grip to move it; hide it in the popup.
- **Control of Chrome**: the agent reads, clicks, types, scrolls, fills forms, runs scripts and takes pictures in your tabs, logged in as you, and manages Chrome itself: tabs (pin, mute, move, duplicate, discard, zoom), windows, tab groups, bookmarks, history, downloads and recently closed tabs (`browser_tab_actions`, `browser_windows`, `browser_tab_groups`, `browser_bookmarks`, `browser_history`, `browser_downloads`, `browser_recently_closed`). Looking (list, search) asks nothing; anything that changes something asks first. Each action asks first unless Zod's Auto is on. Browser pages (`chrome://…`, the Web Store) cannot be controlled.
- **In step with the desktop app**: the side panel chat runs on the app's agent, model, tools, memory and approvals, so nothing needs syncing. Chats from the panel are saved by the app and appear in its chat list, and *Remember* and *Save this page* go into the app's memory.
- **Install both ways**: the app hands out this extension (chat side panel > Environment > Browser > *Get the extension*, a zip of this folder); the extension offers the desktop app when Zod is not running.

**Setup** (one press in the app, one switch in the browser)

1. In Zod open a chat: side panel > Environment > **Browser**, switch it on and press **Add to Chrome** (or Edge, Brave, ... whichever Zod found on this computer). Zod writes the extension to a folder of its own, opens the browser at its extensions page, copies the folder's path and shows the folder. Nothing needs downloading or unzipping, and the extension comes with the app, so it is the same version as the app.
2. In the browser: switch on **Developer mode**, press **Load unpacked**, paste the path (Ctrl+V, or ⌘V) and choose the folder. Browsers allow nothing simpler for an extension that is not in their store.
3. That is all: the extension finds Zod on this computer (ports 8790 to 8799) and pairs by itself; Zod ticks it off, and the icon shows **ON**. If it cannot, click the icon > *Advanced* and paste the token shown in Zod.

Works in Chrome, Edge and Brave (they have the side panel the chat uses); other Chromium browsers load it too, but may lack the side panel. After an app update the folder is brought up to date; press the reload arrow on the extension's card.

Use the switch in the popup to pause the agent's control at any time; the side panel and the page tab keep working.

The agent then has `browser_tabs`, `browser_open`, `browser_navigate`, `browser_snapshot`, `browser_screenshot`, `browser_click`, `browser_type`, `browser_select`, `browser_press`, `browser_scroll`, `browser_wait`, `browser_find`, `browser_fill`, `browser_wait_for`, `browser_hover`, `browser_eval`, `browser_activate` and `browser_close_tab`.

## Version 1.18.1: no strip over the chat

- The thin strip above the side panel ("Zod daemon · 127.0.0.1:8780", *Pair again*) is gone: the panel is the web app, full height. How the daemon stands is now the web app's own connection icon in its header, before the bell (green: daemon and Chrome connected; amber: half-way; red: not running). Pressing it files the answer as a notification and, when the app is not paired, asks the panel to pair it again by itself (`zod-pair-again`); no banner is drawn over the screen. This needs the web app that has the icon (the `zod-pwa` repository); the panel works without it, only without the icon.

## Version 1.18: the daemon is the host; the extension offers to install it

The extension has one job (hands inside Chrome); reaching it is the daemon's job, and the chat is the web app's.

- **No more bridge in the extension.** `bridge/zod-browser-bridge.mjs` (a Bun script an agent had to be pointed at) is gone. The Zod daemon is the MCP server: `claude mcp add --scope user zod-browser -- zod-daemon mcp`. The wire protocol is written down in [PROTOCOL.md](../PROTOCOL.md), so other hosts are still possible.
- **Install the daemon from the extension.** With no daemon or app running, the popup and the side panel show the one-line install command for this computer (Linux, macOS or Windows), with Copy and a download link, and the first time the extension is installed it opens a setup page. They connect by themselves within seconds of the daemon starting; nothing to press.
- **Agent setup text rewritten** (popup: *Setup for any agent*; *Add to Claude Code* copies the one command).
- **The side panel is the Zod web app, paired with the daemon, with nothing to type.** With a daemon (no desktop app), the panel shows the web app (`?panel=1`) and asks the daemon for a one-time pairing code by itself (`POST /api/browser/pair-code`, which the daemon gives only to the extension it is connected to; daemon 0.8.2 or newer). A daemon that is too old gets the old two-step instead (`zod-daemon pair`, paste the code), with a note to update it. Chrome asks once to allow local network access for the web app: allow it. Chats in the panel live in the panel's own browser storage, so they are not the ones of a web-app tab.
- **A new popup.** One status line says whether it works; under it only what applies: not connected → the one install step; connected → the master switch (*Agents can use this Chrome*), *Connect an agent* (*Add to Claude Code*, *Other agents*), *Chat with Zod* (side panel, web app); everything else folds into *Settings* (screenshots of background windows, the Zod tab on pages, sharing the page with the side-panel chat, the profile name, updates, connection). Paused is its own clear state.
- **Updates are visible.** The daemon keeps a copy of this extension current from GitHub releases and tells the extension which version it has; Settings says how the two compare, and a banner with *Reload the extension now* appears when a newer one is waiting. Automatic updating works when Chrome loads the extension from the daemon's folder (`zod-daemon extension install`).
- **Sharing the page with the side-panel chat is a switch** (on, as before): the title, address, selection and text of the page you are on go to the chat in the panel only, and nowhere else until you send a message.
- The popup names the host: "Zod daemon" or "Zod app".
- **`browser_navigate` back and forward now work for agents.** `chrome.tabs.goBack` refuses pages that never had a real click or keypress (every page an agent drives), with "Cannot find a next page in history"; the page's own `history.back()` is now the fallback, and with no earlier page the answer says so.
- **`browser_navigate` waits for the new page.** It used to return while the old page still showed as loaded, so `after` could be empty or a half-loaded title; it now waits for the load to start and end.
- **Local addresses.** `localhost:3000` was treated as a scheme and failed; `localhost`, `127.0.0.1`, `[::1]` and `*.localhost` now open as `http`, other bare addresses as `https`.
- **A tab opened by a link** (`target=_blank`) is now the agent's own: marked `yours` in `browser_tabs`, and its window is given back with the agent's other pages after 20 idle minutes.

## Version 1.17: a space, typing into a canvas page, and pictures when Chrome is behind

- `browser_press` with `" "` or `Space` (and `Shift+ `, `+`, `Control++`) now presses the space bar; before, a bare space was trimmed away, so a sentence typed key by key became one word.
- `browser_type` with no `ref` types into whatever has the keyboard focus: a field takes it as usual, and a page drawn on a canvas (no field) gets the keys one by one (keydown, keypress, keyup). Without a ref it adds at the cursor; click the box first. `clear` left out now replaces, as the description always said.
- `browser_screenshot`: the page is photographed with `captureVisibleTab` only while its window is in front. For a window behind others, switch on **Pictures when Chrome is behind** in the popup (it uses the `debugger` permission, which the manifest holds: Chrome cannot make it optional, so the switch is a stored setting): the picture then comes from the debugging protocol (Chrome shows a "debugging" bar for a moment). Without it the answer says plainly what to do, after one short try instead of three long ones.

## Version 1.15: connect other agents with one click, and no more refused-token noise

*(The bridge described here was replaced by the Zod daemon in 1.18.)*

- **Copy setup for another agent** (a button in the popup): copies a ready text for Claude Code, Cursor, Claude Desktop or any MCP client: how to connect through the bridge (the bridge file now travels in this extension's folder, `bridge/zod-browser-bridge.mjs`), how to check it works, and how to work in the browser (own window, snapshot before acting, ask before sending or paying).
- A host that does not take the extension's token is no longer retried with a new socket every 5 seconds (each try was an error in the extension's log). The extension asks the host for its token twice, checks that the host takes it before opening a socket, and leaves a refusing host alone for 30 seconds; a changed address or token is tried at once.
- When an older extension says hello, the app writes its extension folder at that moment, so a copy loaded from the app's folder finds the new files when it is reloaded (the folder used to be written only when a page asked for the setup).

## Version 1.14: one window per chat, and the extension updates itself

- The Zod app now names each chat as its own agent, so every chat works in a window of its own (and no two chats take each other's tab).
- An agent that has not asked for anything for 20 minutes gives its window back (only when the window holds nothing but its own pages).
- When the app carries a newer version of this extension than the one running, the extension reloads itself once and picks it up (the app keeps the extension's folder current on every update). If it still reports an older version, the app says so once in the bell and tells you to press reload on Zod Browser at chrome://extensions.

## Version 1.13: agents work in the background, side by side

An agent no longer takes over the tab you are looking at, and several agents can work in the same browser at once.

- **Each agent has its own window.** The first `browser_open` of an agent makes a browser window for it, **without taking the focus**; its later pages are tabs in that window. Your window, and the tab showing in it, stay as they were.
- **Each agent has its own current tab.** Two agents (the Zod app, a Claude Code bridge, another bridge) never take each other's tab. `browser_tabs` marks the ones that are `yours` and the `current` one.
- **A picture takes no focus.** `browser_screenshot` of an agent's own tab shows it inside its own window and takes the picture; nothing of yours is brought forward. For a tab of yours that is not showing, the tab is shown for the picture and your tab is put back.
- **When you want it in front**: `browser_open { foreground: true }` opens the page in your window like a person would, and `browser_activate` brings a tab and its window to the front on purpose.
- A host can split one connection into several agents by adding an `agent` name to its commands; each name gets its own window and current tab.

Limits: the agent's window is a normal window, so the operating system may cover it, and a window that is minimized or fully covered can be drawn late or not at all (a picture of it can then fail); keep it visible or bring it up with `browser_activate`.

## Version 1.12: with Zod, without Zod, or both at once

*(Where this says bridge, read: the Zod daemon, since 1.18; it takes ports 8780-8789.)*

The extension now connects to **every** host it finds on this computer, all at the same time, and the popup lists them ("Connected to 3 hosts"):

- the **Zod app** (ports 8790-8799), as before;
- any number of **agent bridges** (ports 8780-8789): `extension/bridge/zod-browser-bridge.mjs`, a tiny MCP server that gives the same `browser_*` tools to Claude Code or any MCP client, with no Zod app, no account and no packages. Each agent session runs its own bridge and takes the next free port, so several sessions share the one browser.

Register the bridge with Claude Code once, and every Claude Code session then starts it itself and the extension joins it within seconds:

```bash
bun extension/bridge/zod-browser-bridge.mjs --install
```

Other MCP clients: run `bun /path/to/extension/bridge/zod-browser-bridge.mjs` as a stdio MCP server. Only this extension can pair with a bridge (it refuses web pages, and every socket needs a token made on each run); the popup switch pauses all hosts at once.

## Version 1.6

A **context view** in the side panel (the button at the top), with the same facts as the app's chat details. Reload the extension after updating.

## Version 1.5

The Zod app is no longer opened on every new tab (Chrome draws its own "Customize Chrome" bar there, and a second copy of the app beside the desktop one was not useful). New tabs are Chrome's own again. Reload the extension after updating.

## Version 1.4

Reload the extension: it asks for `bookmarks`, `history`, `downloads`, `tabGroups` and `sessions` so the agent can manage Chrome itself. The side panel is redesigned like the app's chat and composer: Zod's answers as plain text, one "Used N tools" card per answer, the app's Allow / Deny card, a rounded composer with a + menu, and a header with the model picker and Ask first.

## If the side panel does not open

The side panel needs Chrome 114 or newer, and the extension must be **reloaded** after an update (the reload arrow on its card in `chrome://extensions`) so Chrome grants it the new `sidePanel` permission. Until then the popup says so and opens Zod in a tab instead.

## Version 1.3: after updating, reload the extension

Press the reload arrow on the extension's card in `chrome://extensions`. What changed: side panel, new-tab app, the page tab with a live activity line, automatic discovery and pairing (nothing to paste), a download from the app, the right-click install, `Alt+Z`. New permissions: `sidePanel` and `contextMenus`; the page tab is a content script on every page (it only draws a small tab and reads nothing from the page).

## Version 1.2

- **Names, not guesses**: every element is listed with what a person would call it (its `<label>`, aria-label or the picture's text).
- **Typing the way a keyboard does**: real input events (React, Vue and editors see them); the field is read back; Enter sends a form once.
- **One coordinate space**: `at` in the snapshot and `x, y` in `browser_click` are the same; a point on a screenshot is clicked with `picture: true`.
- **Frames and new tabs**: same-origin frames are read and clicked like the page; a link that opens a new tab is followed.
- **What is on screen**: an action's `after` snapshot shows the text on screen; `browser_press` edits a field or sends a form; scrolling an app with its own panel scrolls that panel; `browser_wait_for` survives a page change.

## Version 1.1

- Every action answers with the page as it is now (`after`). New tools: `browser_find`, `browser_fill`, `browser_wait_for`, `browser_hover`, `browser_eval` (asks first), `browser_activate`. Clicks say when something covers the element; right and double click; key combinations; the snapshot reports state and reaches into open shadow DOM. What runs in the page is `page.js`; `tests/e2e/extension.e2e.test.js` runs it in a real Chrome.

## Version 1.16: several Chrome profiles, one agent

Each Chrome profile that has the extension connects on its own, and says who it is: an id it made for itself and the name you give it in the popup ("This Chrome
profile is called": Work, Personal, Shop…). An agent then works in all of them in the same moment:

- `browser_profiles` lists the connected profiles by name and number.
- Every browser tool takes an optional `browser` (the name, the start of the id, or the number). With one profile it is not needed.
- `browser_tabs` with no `browser` asks every profile at once and marks each tab with its profile; after that a `tabId` goes to the profile it belongs to.
- With several profiles and no `browser` or known tab, a command is refused with the list, so nothing is clicked in the wrong profile.
- Commands to different profiles run side by side, so one agent can read a page in Work while it fills a form in Personal.
