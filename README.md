<div align="center">

# Zod Browser

**Give any AI agent hands in your own, logged-in Chrome.**<br>
Open source Chrome extension: browser automation for Claude Code, Cursor and any MCP client, plus a Zod chat in the side panel. It works in a window of its own and never takes over your tabs.

[![MIT license](docs/badges/license.svg)](LICENSE)
[![Chrome 116 or newer](docs/badges/chrome.svg)](#requirements)
[![Version 1.18.1](docs/badges/version.svg)](https://github.com/zodagent/zod-browser-extension/releases/latest)
&nbsp;[⭐ Star on GitHub](https://github.com/zodagent/zod-browser-extension/stargazers)

### [**⬇ Download**](https://github.com/zodagent/zod-browser-extension/releases/latest) &nbsp;·&nbsp; [Website](https://www.zodagent.com/product/extension) &nbsp;·&nbsp; [Docs](https://www.zodagent.com/resources/docs) &nbsp;·&nbsp; [The daemon](https://github.com/zodagent/zod-daemon) &nbsp;·&nbsp; [The web app](https://zodagent.github.io/zod-pwa/)

<img src="docs/images/hero.webp" alt="An agent filling in a booking form in its own Chrome window, with the Zod tab on the page saying 'filling in a form' and the extension's popup beside it" width="860">

</div>

Zod Browser lets an AI agent use **your** Chrome, the one you are already signed in to, instead of a blank automated browser that has to log in again and gets blocked as a bot. It reads pages, clicks, types, fills forms, takes pictures, and manages tabs, windows, groups, bookmarks, history and downloads. It does one job: **act in Chrome when told to.** Everything that reaches it (an MCP server for your agents, files, a terminal, routines) belongs to a small program called the [Zod daemon](https://github.com/zodagent/zod-daemon), and the chat belongs to the [Zod web app](https://zodagent.github.io/zod-pwa/).

<p align="center"><img src="docs/images/agent-at-work.webp" alt="The Zod tab on the right edge of a page reads: Zod, filling in a form…" width="860"><br><sub>A real run: the agent filled this form through <code>browser_fill</code>. The tab on the right edge says what it is doing, in a line.</sub></p>

## Why it is different

- **Your Chrome, already logged in.** No cookies to export, no second profile, no login scripts. The agent sees what you see: your mail, your dashboards, the sites that block headless browsers.
- **It never takes your tabs.** Each agent works in a **window of its own**, opened without taking the focus. Your window, and the tab showing in it, stay exactly as they were. Several agents work at once, each with its own window and its own current tab.
- **Every action answers with what the page looks like afterwards,** so an agent can check its own work instead of guessing: each click, type or navigation returns a fresh numbered snapshot.
- **One small job, three small pieces.** This extension is the hands. The daemon is the MCP server. The web app is the chat. Each can be replaced; the wire protocol between the first two is [written down](PROTOCOL.md), so you can write your own host.
- **You can see it and stop it.** A small Zod tab on every website says in a line what the agent is doing ("Clicking…", "filling in a form…"), and one switch in the toolbar popup pauses all agent control at once.
- **Nothing leaves your computer through it.** The extension talks only to `127.0.0.1`. It has no server, no account and no analytics.

## See it

<table>
<tr>
<td width="50%"><img src="docs/images/popup-connected.webp" alt="The popup, connected to the Zod daemon, with the master switch on"><br><b>One screen, one switch.</b> The popup says whether it works, lets you pause every agent with a switch, and copies the one command that connects Claude Code.</td>
<td width="50%"><img src="docs/images/popup-install.webp" alt="The popup when no daemon runs, showing the one-line install command"><br><b>No daemon yet? One line.</b> The popup shows the install command for your computer and connects the moment the daemon runs. Nothing to press.</td>
</tr>
<tr>
<td><img src="docs/images/popup-settings.webp" alt="The popup's settings: screenshots of background windows, the Zod tab on pages, sharing the page with the chat, the profile name, updates"><br><b>A few honest switches.</b> Pictures of background windows, the Zod tab on pages, sharing the page with the chat, a name for this Chrome profile, and how updates work.</td>
<td><img src="docs/images/setup-page.webp" alt="The setup page that opens the first time the extension is installed"><br><b>A setup page that ticks itself off.</b> Opened once, on install: install the daemon, connect an agent. It follows the connection and marks each step done by itself.</td>
</tr>
</table>

## How it fits together

```mermaid
flowchart LR
  agent["Your agent<br/>Claude Code, Cursor, Claude Desktop, any MCP client"] -- "MCP (stdio or HTTP)" --> daemon["Zod daemon<br/>(Go, MIT)<br/>MCP server + files + terminal + routines"]
  app["Zod web app<br/>(chat)"] <-- "paired once" --> daemon
  daemon -- "WebSocket, 127.0.0.1 only" --> ext["Zod Browser<br/>(this extension)"]
  ext --> chrome(("Your Chrome<br/>tabs, pages, forms,<br/>bookmarks, history, downloads"))
  panel["Side panel<br/>(the web app, in Chrome)"] -.-> ext
```

| Part | Job | Repository |
|---|---|---|
| **This extension** | Hands inside Chrome. Finds a host on this computer by itself and takes commands from it. | this repository (MIT) |
| **The Zod daemon** | One small program on this computer: the **MCP server** for Claude Code, Cursor and any other agent, plus files, a terminal and routines. | [zod-daemon](https://github.com/zodagent/zod-daemon) (MIT) |
| **The Zod web app** | The chat and everything you see. Pairs once with the daemon, and is what the side panel shows. | [zod-pwa](https://github.com/zodagent/zod-pwa) |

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

### Requirements

- **Google Chrome 116 or newer.** It uses Chrome's own features: the side panel, tab groups, bookmarks, history, downloads and recently-closed sessions. Other Chromium browsers that run Chrome extensions may work, but are not supported.
- **The Zod daemon** on the same computer (Linux, macOS or Windows).
- Chrome does not let any program switch an unpacked extension on for you, so *Developer mode* and *Load unpacked* are yours to press, once. After that the daemon keeps the extension folder current.

## What agents get

**26 browser tools.** Each one answers with what the page looks like afterwards.

| Group | Tools | What an agent can do |
|---|---|---|
| **Look** | `browser_status`, `browser_tabs`, `browser_snapshot`, `browser_find`, `browser_screenshot`, `browser_wait`, `browser_wait_for` | List tabs, read a page as text plus a numbered list of what can be clicked or typed into, find text, take a picture, wait for something to appear |
| **Go** | `browser_open`, `browser_navigate`, `browser_activate`, `browser_close_tab` | Open a page in the agent's own window, go back, forward or reload, bring a tab to the front on purpose, close a tab |
| **Act** | `browser_click`, `browser_hover`, `browser_type`, `browser_fill`, `browser_select`, `browser_press`, `browser_scroll`, `browser_eval` | Click, hover, type like a keyboard, fill several fields at once, choose a dropdown option, press keys (`Enter`, `Control+a`, `Space`), scroll, run JavaScript in the page |
| **Manage Chrome** | `browser_tab_actions`, `browser_windows`, `browser_tab_groups`, `browser_bookmarks`, `browser_history`, `browser_downloads`, `browser_recently_closed` | Pin, mute, move, duplicate, discard and zoom tabs; windows; tab groups; bookmarks; history; downloads; reopen what you closed |

A real answer, trimmed: after `browser_open`, the agent gets the page's numbered elements and acts on them by number.

```json
{
  "elements": [
    { "ref": 1, "tag": "input",    "label": "Name" },
    { "ref": 2, "tag": "input",    "label": "Email" },
    { "ref": 3, "tag": "select",   "label": "Time 18:00 18:30 19:00 19:30 20:00" },
    { "ref": 6, "tag": "button",   "label": "Request this table" }
  ]
}
```

```
browser_fill { "fields": [ { "ref": 1, "value": "Ada Lovelace" }, { "ref": 2, "value": "ada@example.com" }, { "ref": 3, "value": "19:30" } ] }
```

The protocol each tool maps to, with every argument, is in [PROTOCOL.md](PROTOCOL.md). Browser pages (`chrome://…`, the Web Store) cannot be controlled, as Chrome itself forbids it.

## It asks first, and it stays out of your way

<p align="center"><img src="docs/images/agent-before.webp" alt="A booking form before the agent acts" width="420"> &nbsp; <img src="docs/images/agent-at-work.webp" alt="The same form while the agent fills it, with the Zod tab saying so" width="420"><br><sub>Before and during, from a real run in a throwaway Chrome profile: the agent's page, in a window of its own.</sub></p>

- **A window of its own.** The first `browser_open` of an agent makes a browser window for it **without taking the focus**; its later pages are tabs in that window. An agent that has not asked for anything for 20 minutes gives its window back (only when the window holds nothing but its own pages).
- **Pictures take no focus.** `browser_screenshot` of an agent's own tab shows it inside its own window and takes the picture; nothing of yours is brought forward. For a window that is behind others, the extension uses Chrome's debugger (it shows a "debugging" bar for a moment). This is **on by default**; to stop it, switch off *Screenshots of background windows* in the popup, and a picture then needs the window in front.
- **Several agents at once.** A host can split one connection into several agents by naming them; each name gets its own window and its own current tab. `browser_tabs` marks the ones that are `yours` and the `current` one.
- **When you want it in front.** `browser_open { foreground: true }` opens the page in your window like a person would, and `browser_activate` brings a tab and its window to the front on purpose.
- **A pause button.** The switch in the popup stops all agent control, and the side panel keeps working. The daemon has a second one: `zod-daemon pause`.
- **Asking before changing things** is the agent's job and the web app's: in Zod, looking (list, search, read) asks nothing and anything that changes something asks first unless you switched Auto on. An MCP client you connect yourself applies its own approval rules, so keep Claude Code's or Cursor's tool approvals on for a browser you care about.

## The side panel

The side panel is the **Zod web app itself**, narrow (`?panel=1`), so it is always the same Zod: the same chat, model, settings and approvals, and every web app update reaches it with no extension update. Open it from the toolbar icon, the Zod tab on a page, right-click → *Open Zod side panel*, or `Alt+Z`.

- With a daemon, the panel asks it for a one-time pairing code **by itself** (`POST /api/browser/pair-code`, which the daemon hands only to the extension it is connected to; daemon 0.8.2 or newer), so nothing is typed. A daemon that is too old gets the old two-step instead (`zod-daemon pair`, paste the code), with a note to update.
- **Sharing the page with the chat is a switch** (on by default): the title, address, selection and text of the page you are on go to the chat in the panel only, and nowhere else until you send a message.
- How the daemon stands is the web app's own connection icon in its header: green (daemon and Chrome connected), amber (half-way), red (not running).
- Chats in the panel live in the panel's own browser storage, so they are not the chats of a web-app tab.

## Permissions: what each one is for

Chrome shows a long list when you load the extension. It is long because the extension does the whole of Chrome's job for an agent. Nothing here is used to read anything for anyone but the agent you connected, on this computer.

| Permission | Why it is needed |
|---|---|
| `tabs`, `tabGroups`, `sessions` | List, open, move, pin, mute and group tabs; reopen recently closed ones |
| `scripting`, `activeTab`, host access to all sites | Read a page, click, type and fill in it: the page's own script is put into the tab once per page |
| `bookmarks`, `history`, `downloads` | The `browser_bookmarks`, `browser_history` and `browser_downloads` tools |
| `sidePanel` | The Zod chat beside the page |
| `contextMenus` | *Open Zod side panel* on right-click |
| `storage` | Remember the popup's switches, the profile name and where the side panel was left |
| `alarms` | Give an idle agent's window back after 20 minutes |
| `debugger` | **Only** for *Screenshots of background windows* (on by default since 1.19.3; the popup switch turns it off): the picture then comes from Chrome's debugging protocol. Chrome cannot make this permission optional, so it sits in the manifest; the switch in the popup is what decides whether it is used |

## Privacy and security

- **Everything is on `127.0.0.1`.** The extension looks only at ports 8780 to 8789 (the daemon) and 8790 to 8799 (the older Zod desktop app, whose repository is archived) on this computer, never at the internet.
- **A host takes commands only with a token.** The extension asks the host for a pairing token and checks that it is accepted before opening a socket. A host must refuse any request whose `Origin` is a web page: only `chrome-extension://…` origins, or none, may use the endpoints. See [PROTOCOL.md](PROTOCOL.md).
- **No analytics, no account, no remote server.** The only thing that leaves your computer is what a page itself loads, and what the model you chose is sent by your agent, not by this extension.
- **You choose which hosts to trust.** A program on this computer that speaks the protocol can drive your Chrome: that is the point. Run only hosts you installed, keep the popup switch off when you do not use agents, and on a shared computer switch off the daemon's self-pairing with `zod-daemon access pairing off`.
- Found a vulnerability? Report it as described on [zodagent.com/legal/security](https://www.zodagent.com/legal/security), not in a public issue.

## Troubleshooting

| You see | Do this |
|---|---|
| The popup says **Not connected: the Zod daemon is not running** | Install it with the line in the popup, or start it: `zod-daemon start`. The popup connects within seconds. |
| `zod-daemon status` says **Chrome: not connected** | The extension is not loaded, or Developer mode is off. Open `chrome://extensions`, check that Zod Browser is on, press its reload arrow. |
| The agent says **the daemon is paused** | `zod-daemon resume`. (The popup's own switch is separate: it pauses only this Chrome.) |
| A banner says **Reload the extension now** | The daemon downloaded a newer extension. Press the button. Automatic reloading works when Chrome loads the extension from the daemon's folder (`zod-daemon extension install`). |
| The side panel is blank or asks to pair | Chrome asks once to allow *local network access* for the web app: allow it. Then update the daemon to 0.8.2 or newer (`zod-daemon update`). |
| A screenshot of a background window fails | Check that *Screenshots of background windows* is on in the popup (it is by default), or ask for the picture with the window in front. |
| An agent cannot click on `chrome://…` | Chrome forbids controlling its own pages and the Web Store. |

## FAQ

**Is this a Playwright or Puppeteer replacement?** For work in your own logged-in Chrome, yes. They launch a separate, automated browser; this drives the one you use. It is not made for large-scale scraping or for running tests in CI.

**Does it work with Claude Code, Cursor and Claude Desktop?** Yes, through the daemon's MCP server. For Claude Code: `claude mcp add --scope user zod-browser -- zod-daemon mcp`. For the others, a stdio server with the command `zod-daemon` and the argument `mcp`.

**Why a daemon, and not an MCP script inside the extension?** Earlier versions shipped a standalone script (`bridge/zod-browser-bridge.mjs`) that needed Bun and a path to it. It did a subset of what the daemon does and had to be kept in step with it, so it was removed in 1.18. The daemon is the one MCP server, and the extension carries a server of no kind.

**Can I write my own host?** Yes. [PROTOCOL.md](PROTOCOL.md) is the whole interface: how to be found, the socket, and every command with its arguments.

**Does it work in Edge, Brave or Firefox?** It is made for Google Chrome. Other Chromium browsers that run Chrome extensions may work and are not supported. Firefox is not supported.

**Can it control several Chrome profiles?** Yes. Name each profile in the popup (*Work*, *Personal*); agents use the name to tell them apart.

**Does it send my browsing anywhere?** No. See [Privacy and security](#privacy-and-security).

## Develop

```bash
git clone https://github.com/zodagent/zod-browser-extension
```

Open `chrome://extensions`, switch on *Developer mode*, *Load unpacked*, choose the `chrome` folder. There is no build step: it is plain JavaScript modules, loaded as they are.

| File in `chrome/` | What it does |
|---|---|
| `background.js` | The service worker: keeps the WebSocket to a host open and runs each command in your tabs |
| `page.js`, `page-keys.js` | What runs **inside** the page: snapshots, clicking, typing, filling, scrolling, the keyboard |
| `hosts.js`, `daemon.js`, `shared.js` | Finding every host on this computer, the pairing token, and what the extension needs to know of the daemon |
| `popup.html/js` | The toolbar popup |
| `setup.html/js` | The page that opens once on install |
| `sidepanel.html/js/css` | The side panel: the Zod web app in a frame, paired by itself |
| `ticker.js`, `logo.js` | The Zod tab on every page, and the moving logo |
| `window-shot.js` | A picture of the whole browser window, drawn the way a desktop screenshot shows it |
| `agent-setup.js` | The text the popup copies for another agent |

To publish a release (maintainers): `./release.sh` reads the version from `chrome/manifest.json`, builds the zip the daemon installs, pushes `main` and creates the GitHub release. `./release.sh --dry-run` shows what it would do. An installed daemon then downloads the new version by itself.

Per-version notes, from 1.13 on, are in [chrome/README.md](chrome/README.md).

## Contribute

MIT licensed. Issues and pull requests are welcome, and the best pull request **removes** something. Keep the extension to its one job: acting in Chrome. Anything that reaches it, or anything you see, belongs to the [daemon](https://github.com/zodagent/zod-daemon) or the [web app](https://github.com/zodagent/zod-pwa).

If this is useful to you, a ⭐ helps other people find it.

[![Star History Chart](https://api.star-history.com/svg?repos=zodagent/zod-browser-extension&type=Date)](https://star-history.com/#zodagent/zod-browser-extension&Date)

## License

MIT, as the rest of Zod's open source parts. See [LICENSE](LICENSE). Zod itself (the web app, the daemon) is not part of this repository.
