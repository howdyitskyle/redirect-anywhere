# Redirect Anywhere

A Chrome extension that automatically redirects any website to an alternative of your choice. Configure rules with a simple UI, toggle them individually or all at once.

[demo.webm](https://github.com/user-attachments/assets/5388898f-dccb-4c4f-a9f2-1431ca76e0c1)

## Install (Developer Mode)

1. Download or clone this repository
2. Open `chrome://extensions` in Chrome
3. Enable **Developer Mode** (toggle in top-right)
4. Click **Load unpacked** and select this directory
5. The extension icon appears in your toolbar — click it to add redirect rules

## Usage

- Enter a **source** domain and a **target** domain, then click **+ Add Redirect**
- Toggle individual rules or the master switch on/off
- **Export** saves your rules as a JSON file; **Import** loads rules back in (with a merge dialog for conflicts)

### Example Redirects

| Source | Target | What it does |
|---|---|---|
| `x.com` / `twitter.com` | `xcancel.com` | Browse Twitter via a [Nitter](https://nitter.net/about) instance — no tracking, no login wall |
| `youtube.com` | `yt.chocolatemoo53.com` | Watch YouTube via an [Invidious](https://invidious.io) instance — privacy-focused frontend |

Both Nitter and Invidious have many community instances — swap in whichever one works best for you. A list of active instances can be found at [nitter.net](https://nitter.net) and [invidious.io](https://invidious.io).

You can redirect any site to any other — these are just common starting points.

## How It Works

Uses Chrome's `declarativeNetRequest` API for efficient redirects, with a `webNavigation.onCommitted` fallback listener for cases where DNR rules don't catch the request. Both mechanisms stay in sync automatically.

## Permissions

| Permission | Why |
|---|---|
| `declarativeNetRequestWithHostAccess` | Apply redirect rules via DNR |
| `storage` | Persist rules and settings |
| `webNavigation` | Fallback redirect via navigation events |
| `<all_urls>` | Allow redirecting any domain |

## Development

No build step, no dependencies — plain JavaScript. Edit any file and reload the extension from `chrome://extensions`.

- Changes to `popup.html/js/css` take effect on next popup open
- Changes to `background.js` require clicking the service worker's **Restart** link

## Testing

```bash
npm test
```

Unit tests use Node's built-in test runner (zero dependencies). A vm-based helper extracts pure functions from the source files for testing.

## License

[MIT](LICENSE)
