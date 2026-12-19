# Daily Log frontend

Plain HTML, CSS, and ES modules. No framework, no build step: what's in this folder is what ships.
The server side is in [../docs/TRACKER.md](../docs/TRACKER.md).

## Where stuff lives

| Path | What's in it |
| --- | --- |
| `index.html` | All the markup, including the dialogs |
| `js/main.js` | Entry point |
| `js/shell/` | Boot, sign-in, event wiring, view switching |
| `js/core/` | Shared state, data loading/saving, API calls, demo data |
| `js/lib/` | Date and formatting helpers |
| `js/habits/` | Habit rules, catalog, form, check-offs |
| `js/training/` | Routines, exercise library, live workout, timers |
| `js/views/` | Today and History |
| `css/` | One file per area. Load order matters, and `responsive.css` goes last |

## How it works

- All state sits in `app` (`js/core/store.js`). Change it, then call a render function. Nothing is reactive.
- Buttons say what they do with `data-action="..."`, and `js/shell/events.js` routes them. New button? Add a case there.
- There are two modes. `guest` saves to `localStorage`; `owner` calls `/api/tracker/*`. Anything that saves needs both.
- Rendering is template strings into `innerHTML`, so wrap user text in `escapeHtml`. Every time.

## Running it

`vercel dev` from `apps/portfolio` serves the site and the API. Opening `index.html` as a file won't work,
since ES modules need a real server. Guest mode works without any environment variables.

`npm test` runs the API and habit-scheduling tests.
