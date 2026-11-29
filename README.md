# rast-package-template

A forkable starter for building packages for [RAST](https://github.com/Enricko/rast).
It ships:

- **Runtime package example (`package.json`)** — **Lua 5.4**, built as static
  binaries from the lua.org source release for `linux-x86_64` and
  `linux-aarch64`, ready for RAST's **Package Center → Install from GitHub**.
- **Web page app example (`examples/notes-app/`)** — a self-contained HTML/CSS/JS
  desktop app (`type: "app"`) wired into RAST's file bridge, per-account web
  storage, and AI Agent commands (including background server windows).
- The manifest JSON Schema (`schema/rast-package.schema.json`) and GitHub
  Actions workflows backed by the Rust `rast package` commands from the
  [RAST](https://github.com/Enricko/rast) release, so validation matches what
  RAST enforces with zero Python dependencies.

| Repository | Responsibility |
|---|---|
| [Enricko/rast](https://github.com/Enricko/rast) | Package Center, App Center, installer, validation, authorization, jobs |
| [Enricko/rast-packages](https://github.com/Enricko/rast-packages) | Official signed catalog (runtimes and desktop apps) |
| **Enricko/rast-package-template** (this) | Starter for runtime packages (Install from GitHub) and app packages (official catalog) |

## Runtime packages (Install from GitHub)

1. Push a tag `v<version>-<revision>` (for example `v5.4.9-1`).
2. [`release.yml`](.github/workflows/release.yml) builds on native x86_64 and
   aarch64 runners, runs the same version checks RAST runs, attests build
   provenance, writes `rast-package.json` and publishes a GitHub release with:
   * `lua-5.4.9-linux-x86_64.tar.gz`, `lua-5.4.9-linux-aarch64.tar.gz`
   * `rast-package.json` — the manifest, pinning each archive by URL, size and SHA-256
3. The workflow runs `rast package check-release`, the same cross-check RAST
   performs before showing a preview.

In RAST: **Package Center → Install from GitHub**, paste the repository or
release link, review the preview (publisher, repository, release, version,
targets, verification checks), approve the source, and install. RAST:

* resolves the link to **one release** (a repository link means its latest
  release) and reads `rast-package.json` from it;
* refuses artifacts that are not assets of that same release, whose size or
  SHA-256 differs from what GitHub reports for the asset, or that are hosted
  anywhere else (downloads may only redirect within GitHub's release hosts);
* pins the install to the inspected release and digests (the preview expires
  after 30 minutes);
* binds the repository to the publisher id on first approval — a later release
  that declares another publisher is refused;
* keeps official catalog ids reserved for the official catalog.

The package is validated by the same rules as official packages, then
downloaded, verified, extracted (no absolute paths, `..`, devices or links
leaving the package), checked, and installed side by side under
`/var/lib/rast/packages/runtimes/<id>/<version>/`.

### Fork and publish a runtime package

1. **Fork** this repository (or use it as a template).
2. Edit [`package.json`](package.json):
   * `manifest.id` — your package id (lowercase, digits, dashes; distinct from
     official catalog ids).
   * `manifest.publisher` — **your** id, name and URL. RAST binds your
     repository to this id the first time an administrator approves it.
   * `manifest.runtime.executables` and `checks` — relative paths inside the
     archive and commands whose output must contain `expect` (`{version}` is
     replaced with the version).
   * `source` — the upstream source URL and its SHA-256.
3. Adapt [`scripts/build.sh`](scripts/build.sh) to build your software into
   `<id>-<version>/bin/...` and write `dist/<id>-<version>-<target>.tar.gz`.
   Prefer static binaries; otherwise declare `requires.glibc` and host notes.
4. Check locally (download the Rust tool once from the
   [RAST release](https://github.com/Enricko/rast/releases)):
   ```sh
   mkdir -p bin
   curl -fsSL -o bin/rast https://github.com/Enricko/rast/releases/download/v0.9.20/rast-linux-x86_64
   chmod +x bin/rast
   bash scripts/build.sh linux-x86_64 dist
   ./bin/rast package smoke dist/<id>-<version>-linux-x86_64.tar.gz --package package.json
   ./bin/rast package manifest --tag v<version>-1 --repo <owner>/<repo> --dist dist --allow-missing --out dist/rast-package.json
   ./bin/rast package validate dist/rast-package.json --dist dist
   ```
5. Publish: `git tag v<version>-1 && git push origin v<version>-1`.
6. Import it in RAST with the release link.

To ship a rebuilt archive of the same upstream version, bump the revision
(`v5.4.9-2`). RAST offers a newer revision as a reinstall.

## App packages (`type: "app"`)

RAST supports desktop app packages (`type: "app"`) in two window shapes:

- **Web page window** (`app.window.entry` ending in `.html`, `sdk: 1`, no
  `styles`): a self-contained HTML/CSS/JS or WebAssembly app shown in a
  sandboxed iframe with an opaque origin.
- **Window SDK app** (`app.window.entry` ending in `.js`, `sdk: 1`, optional
  `styles` and optional `app.server`): a RAST desktop module built against
  Window SDK v1 (`globalThis.__RAST_SDK__`), optionally paired with a server
  executable speaking RAST's Host API.

> **Catalog requirement:** RAST installs `app` packages from the **signed
> official catalog** ([Enricko/rast-packages](https://github.com/Enricko/rast-packages)),
> while **Install from GitHub** installs `runtime` packages. To publish an app
> for RAST's App Center, cut a release tagged `<id>-v<version>` containing
> `<id>-<version>-linux-x86_64.tar.gz`, `<id>-<version>-linux-aarch64.tar.gz`,
> and `SHA256SUMS`, then add it to `catalog.config.json` in `Enricko/rast-packages`.

### Web page app example (`examples/notes-app/`)

[`examples/notes-app/`](examples/notes-app/) is a complete, minimal web page
app showing how a web app integrates with RAST and AI Agent:

- **RAST files (RAST 0.9.21+; 0.9.20 takes only a Craft app's `canvas[id]`):**
  RAST injects its bridge script into the sandboxed page and looks for
  `<main id="notes" data-rast-app="notes">` (or a `canvas[id]` element). When
  framed in RAST, the bridge sets `data-host="page"`.
  - RAST adds its scripts just before `</body>`: load the app's script with
    `defer` (or as `type="module"`) so it starts after them. A plain
    `<script>` above that point runs first: its `ready` event goes unheard,
    and RAST then shows the app without RAST files.
  - The app dispatches `<name>:ready`, `<name>:save` (`{ name, bytes: ArrayBuffer, id, saveAs }`),
    `<name>:dirty`, and `<name>:failed` on that element.
  - The app listens for `<name>:open` (`{ name, bytes }`) and `<name>:saved` (`{ id }`).
  - Declaring `app.window.opens` (for example `[".txt", ".md"]`) adds **Open in
    Notes Example** to File Station.
- **Desktop notifications & Notification Center (RAST 0.9.23+):** Every app —
  current and future — can post bottom-right popups that are persisted to the
  user's tray Notification Center (with unread badges, filters, and Do Not
  Disturb):
  - **Web page apps:** dispatch `<name>:notify` on the `[data-rast-app]` element
    with `{ title, body?, kind?: "info"|"success"|"warning"|"error", persist?, actionParams? }`,
    or call the injected helper `window.rastNotify({ title, body, kind })`.
    RAST automatically labels the notification with your app's name and opens
    your app when clicked in the Notification Center.
  - **Window SDK v1 apps:** call `ctx.notify({ title, body, kind, actionApp, actionParams, persist })`,
    or use `ctx.toast.info/success/warning/error(...)` — every app gets an
    app-scoped `ctx.toast` that automatically tags notifications with the app's
    identity and records them in Notification Center.
  - **App servers (Host API v5):** `POST /v1/notifications` over `host.sock` with
    `{ scope, kind, title, body?, actionApp?, actionParams? }` where `scope` is
    `{ to: "user", userId }`, `{ to: "users", userIds }`, `{ to: "admins" }`,
    `{ to: "userAndAdmins", userId }`, or `{ to: "all" }`.
- **Per-account storage (RAST 0.9.21+):** Standard `localStorage` and
  `indexedDB` calls inside the web app are transparently stored per account on
  the RAST server, following the user across browsers and into background server
  windows.
- **AI Agent & background server windows (AI Agent 1.10.0+):** Exposing
  `window.<name>.request(method, params)` lets AI Agent work in the app — even
  in a server-side background window after the user closes their browser tab.
  - Implement your app's own methods (`engine.commands`, `engine.execute`,
    `document.inspect`, etc.).
  - Reject unhandled `ui.*` methods with ``new Error(`unknown method ${method}`)``
    so AI Agent's server window automatically performs `ui.screenshot`,
    `ui.click`, `ui.text`, `ui.key`, `ui.scroll`, `ui.drag`, and `ui.inspect`
    directly through Chrome.
  - Apps that expose no command API still work with AI Agent in background
    windows via Chrome input, file-picker staging, and download capture.

Test the example app package locally with `rast`:

```sh
bash examples/notes-app/build.sh dist-app
./bin/rast package manifest --package examples/notes-app/package.json --tag v1.0.0-1 --repo <owner>/<repo> --dist dist-app --out dist-app/rast-package.json
./bin/rast package embed-icon examples/notes-app/icon.svg --manifest dist-app/rast-package.json
./bin/rast package validate dist-app/rast-package.json --dist dist-app
```

## Manifest

The format is documented by [`schema/rast-package.schema.json`](schema/rast-package.schema.json)
(JSON Schema 2020-12) and enforced by `rast package validate`, which uses
RAST's own manifest validator. Key fields:

| Field | Meaning |
|---|---|
| `schemaVersion`, `kind` | `1`, `"rast-package"` |
| `id`, `type` | package id; `runtime` or `app` (`service` is reserved for a later version) |
| `publisher` | `{id, name, url}` — who publishes; bound to the repository |
| `version`, `revision` | upstream version (also the install directory) and package revision |
| `channel` | optional update stream (default `major.minor`) |
| `minRastVersion` | oldest RAST that can install it |
| `icon` | optional embedded base64 SVG or PNG icon (at most 64 KiB, embedded with `rast package embed-icon`) |
| `runtime` | (`type: "runtime"`) `executables`, `checks`, optional `mirror`, `bundled`, `extensions`, `env`, `pathDirs` |
| `app` | (`type: "app"`) `id`, `window` (`entry`, `styles`, `sdk`, `singleton`, `adminOnly`, `defaultSize`, `minSize`, `opens`), optional `server` (`executable`, `hostApi`, `apiPrefix`, `eventPrefix`) |
| `artifacts[]` | per host target: `url`, `sha256`, `size`, `format` (`tar.gz`, `tar.xz`, `zip`, `phar`), `stripComponents`, optional `archives`/`phar`, `requires`, `provenance` |

## The Lua runtime example

Lua is built with `make posix MYLDFLAGS=-static` (no `dlopen`, no readline), so
the binaries need no host libraries. The source tarball is refused unless its
SHA-256 matches the value in `package.json`, taken from the
[lua.org download page](https://www.lua.org/ftp/).

## License

MIT (template and Notes Example). Lua is MIT licensed; its license is included
in each Lua archive.
