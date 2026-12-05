# ClientLens

Zero-dependency landing page and dual-axis browser telemetry kit for detecting:

1. **Automated Bots, Agents & Cloud / Headless Browsers** (`navigator.webdriver`, Playwright/Puppeteer/Selenium/CDC globals, stealth `webdriver` property overrides, patched native APIs, software WebGL renderers like SwiftShader/llvmpipe, OS/GPU/touch mismatches, headless viewport geometry, container timezone mismatches, agent-interaction kinematics — synthetic `isTrusted=false` events, orphan clicks, programmatic scrolls, exact-center & <5ms zero-hold touch taps with normal-WebView false-positive protection — plus server `Sec-CH-UA` and cloud CIDR checks).
2. **Embedded Client Browsers & WebViews** (Branded In-App Browsers like Instagram/Facebook/Threads/TikTok/WeChat/LINE, Android WebView via `; wv)` / `X-Requested-With` / capability probes, iOS `WKWebView` with PWA standalone guard and Safari-UA capability checks, Android Chrome Custom Tabs via `android-app://` referrer, honest heuristic detection for classic & iOS 26/27 full-bleed `SFSafariViewController`, and Desktop WebViews such as Electron/WebView2/Tauri/CEF/macOS WKWebView).

## Deploy to GitHub Pages (`nnxblue-dev/nnxblue-dev.github.io`)

### Option A — Push the pre-initialized Git repository
This folder is already initialized on branch `main` with `origin` pointing to `https://github.com/nnxblue-dev/nnxblue-dev.github.io.git`.

```bash
git push -u origin main
```

Then in GitHub (**Settings → Pages**):
- Choose **Source: GitHub Actions** (uses `.github/workflows/deploy-pages.yml`, runs `npm test` on every push, and deploys only the static site bundle), **or**
- Choose **Deploy from a branch → `main` / `(root)`** (both work out of the box because `.nojekyll` and `index.html` sit at the repository root).

Your live site will be available at `https://nnxblue-dev.github.io/`.

### Option B — Upload from the ZIP package
Extract `nnxblue-dev-github-io-clientlens.zip` and commit or upload the contents (including `.nojekyll` and `.github/workflows/deploy-pages.yml`) to the root of `nnxblue-dev/nnxblue-dev.github.io`.

### Optional Server Header Inspection on GitHub Pages
GitHub Pages hosts static files only, so [app.js](./app.js) skips `/api/inspect` automatically on `*.github.io` domains to prevent console 404 errors while running all client-side & behavioral probes.

If you deploy [server.mjs](./server.mjs) (or an edge function) elsewhere for `X-Requested-With`, `Sec-CH-UA`, and cloud ASN checks, set its CORS-enabled URL in [index.html](./index.html):

```html
<meta name="clientlens-inspect-url" content="https://inspect.yourdomain.com/api/inspect" />
```

## Local Development & Tests

```bash
# Run unit and HTTP integration tests
npm test

# Start the Node inspection + static server locally
npm start
```

## Production Notes

- **Cloud / Datacenter IP Lookup**: [server.mjs](./server.mjs) includes a small curated sample CIDR list (`AWS`, `Google Cloud`, `Azure`, `DigitalOcean`, `Hetzner`) for demonstration. In production, replace `isCloudDatacenterIp()` with a full ASN lookup (such as MaxMind GeoLite2 ASN or edge metadata like Cloudflare `request.cf.asn`) plus TLS/JA4 fingerprinting for residential-proxy bots.
- **iOS `SFSafariViewController`**: Apple intentionally isolates `SFSafariViewController` from host apps and exposes no deterministic flag to sites. Treat `safari_view_controller` verdicts as soft heuristics and offer a subtle secondary "Open in Safari" option rather than hard blocking.
