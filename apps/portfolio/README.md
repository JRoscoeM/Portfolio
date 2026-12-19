# Portfolio Website

The Vercel-hosted portfolio site. It's all static files: no build step and no server code of its own.

| Path | What it is |
| --- | --- |
| `index.html`, `static/` | Home page, its script, styles, and profile images |
| `A7.html`, `A7.js`, `A7.wasm`, `qtloader.js` | Sprite Editor WebAssembly build (served at `/A7.html`); built from `archive/sprite-editor` |
| `vercel.json` | Headers for the WebAssembly build, and the proxies for the other two apps |

`/tracker/` and `/api/tracker/` are served by `apps/tracker`; `/recipes/` is served by `apps/recipes`.
Each is its own Vercel project.

Page and asset paths here are public URLs, so moving them changes the live site.
