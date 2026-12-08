# Blind Spot Target Calculator (BSM)

**Version in this repo:** the same code that is live today (built `index.html` SHA-256 starts with `062856a0e3be258a`).

The Blind Spot Target Calculator is OnsitePASS's browser tool for blind spot monitor (BSM) radar target setup. It turns an OE "angle + distance" target spec into two tape measurements: **X** straight back (or forward) along the centerline, and **Y** straight out to the target. It has VIN decoding, saved vehicles, a different left/right mode and a one-page print layout sheet.

It is **one single HTML file**. It runs offline in your browser (only VIN decoding uses the internet). Nothing you enter is uploaded anywhere. It starts blank and has no vehicle data built in.

- **Live app:** https://onsitepass-tools.netlify.app/bsm/
- **Preview of this repo (main branch):** https://onsitepass.github.io/bsm-target-calculator/
- **Preview of any other branch:** `https://onsitepass.github.io/bsm-target-calculator/branches/<branch-name>/` (a `/` in a branch name becomes `-`)
- **How to use the tool:** [docs/USER-GUIDE.md](docs/USER-GUIDE.md)

The source is split into small files in `src/`. `build.py` glues them together into one `index.html`.

## What you need

- **Python 3.8 or newer**. No extra packages: `build.py` only uses what comes with Python.
- **VS Code** (free) from https://code.visualstudio.com
- A web browser (Chrome, Edge, Safari or Firefox)
- Optional, only to run the tests: Node.js 18+ and Google Chrome.

Check Python: open a terminal and type `python3 --version` (Mac/Linux) or `py --version` (Windows).

## Clone and open in VS Code

1. In VS Code press `Cmd+Shift+P` (Mac) or `Ctrl+Shift+P` (Windows), type **Git: Clone**, press Enter.
2. Paste `https://github.com/OnsitePASS/bsm-target-calculator.git` and pick a folder on your computer.
3. When VS Code asks **Open cloned repository?**, click **Open**.

## GitHub Desktop

1. In GitHub Desktop choose **File > Clone repository...**, then the **GitHub.com** tab.
2. Pick **OnsitePASS/bsm-target-calculator** and click **Clone**.
3. Click **Open in Visual Studio Code** (or press `Cmd+Shift+A` on Mac / `Ctrl+Shift+A` on Windows). If you do not see the button, go to GitHub Desktop **Settings > Integrations** and pick Visual Studio Code.
4. To try a different version, use the **Current Branch** menu at the top of GitHub Desktop. VS Code shows that branch's files right away.
5. After you change something: in GitHub Desktop type a short summary, click **Commit**, then **Push origin**. The preview link updates a few minutes later.

## Build

In VS Code:

1. Press `Cmd+Shift+B` (Mac) or `Ctrl+Shift+B` (Windows/Linux). It runs the task **Build BSM**.
2. Wait for "wrote ... index.html ... bytes" in the terminal at the bottom.
3. To open the result: `Cmd+Shift+P` / `Ctrl+Shift+P`, type **Tasks: Run Task**, pick **Open built page** (or **Build and open** to do both).

Without VS Code, open a terminal **inside the repo folder** and run:

- Mac / Linux: `python3 build.py`
- Windows: `py build.py`

**Where the output goes:** `index.html` in the repo folder (the same folder as `build.py`), plus the three icon files copied from `icons/`. They are not saved to GitHub (`index.html` and `*.png` are in `.gitignore`); GitHub builds its own copy for the preview. Double-click `index.html` to run the tool.

To write the build somewhere else: set `BUILD_OUT`, for example `BUILD_OUT=/tmp/bsm/index.html python3 build.py`.

Expected result today: 119,511 bytes, SHA-256 starts with `062856a0e3be258a`, byte-for-byte the same as the live page.

Note: the page links its icons at `/bsm/...` (the address on the live site), so the browser-tab icon does not show on the GitHub preview. Everything else works.

## How the GitHub preview works

`.github/workflows/pages.yml` runs `build.py` on every push. It builds `main` and every other branch, puts them in one site, and publishes it to GitHub Pages. Main is at the top address; each branch is under `/branches/<name>/`. The live Netlify site is never touched by this repo.

One-time setup (only the repo owner can do it): **Settings > Pages > Build and deployment > Source: GitHub Actions**.

## What is in the repo

| Path | What it is |
|---|---|
| `build.py` | Builds `index.html` from the pieces |
| `src/app.html` | Page shell |
| `src/app.css`, `src/app.js` | Styles and the app |
| `src/solver.js` | Triangle math |
| `src/vin.js` | VIN check and decode (same rules as the OnsitePASS SMS) |
| `src/vehicles.json` | Built-in vehicles (empty on purpose) |
| `src/car.webp.b64` | Top-view car picture used in the drawing (a .webp kept as base64 text) |
| `icons/` | Browser-tab and home-screen icons (PNG files kept as base64 text, `*.png.b64`; `build.py` turns them back into PNGs) |
| `test/` | `node test/solver.test.js`, `node test/vin.test.js`, `node test/ui-check.mjs` (needs Chrome, run `build.py` first) |
| `docs/USER-GUIDE.md` | How to use the tool |

## About the tests

`test/solver.test.js` and `test/ui-check.mjs` read a reference vehicle from `test/fixtures/camry-2025-hv.json`. That file holds values from a paid service-information article, so it is **not** in this public repo, and those two tests stop at that line on another computer. `test/vin.test.js` runs anywhere.

## Not in this repo (on purpose)

Built `index.html`, zips, screenshots, service-information screenshots and values, and anything secret-looking.
