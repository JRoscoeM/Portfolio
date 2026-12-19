# Daily Log

Habit and workout tracker. Plain HTML, CSS, and ES modules up front; Vercel functions and Neon behind it.
No framework, no build step. It's its own Vercel project, and the portfolio site forwards `/tracker/` and
`/api/tracker/` to it.

## Where stuff lives

| Path | What's in it |
| --- | --- |
| `tracker/index.html` | All the markup, including the dialogs |
| `tracker/js/main.js` | Entry point |
| `tracker/js/shell/` | Boot, sign-in, event wiring, view switching |
| `tracker/js/core/` | Shared state, data loading/saving, API calls, demo data |
| `tracker/js/lib/` | Date and formatting helpers |
| `tracker/js/habits/` | Habit rules, catalog, form, check-offs |
| `tracker/js/training/` | Routines, exercise library, live workout, timers |
| `tracker/js/views/` | Today and History |
| `tracker/css/` | One file per area. Load order matters, and `responsive.css` goes last |
| `api/tracker/` | API routes: sign-in and per-user data |
| `api/_lib/` | Shared server code, not deployed as routes |
| `db/migrations/` | SQL, run by hand in Neon |
| `tests/` | Node tests |
| `docs/` | [Backend setup and API](docs/TRACKER.md), [organizer plan](docs/DAILY_LOG_PLAN.md) |

## How it works

- All state sits in `app` (`tracker/js/core/store.js`). Change it, then call a render function. Nothing is reactive.
- Buttons say what they do with `data-action="..."`, and `tracker/js/shell/events.js` routes them. New button? Add a case there.
- There are two modes. `guest` saves to `localStorage`; `owner` calls `/api/tracker/*`. Anything that saves needs both.
- Rendering is template strings into `innerHTML`, so wrap user text in `escapeHtml`. Every time.

## Running it

`vercel dev` from `apps/tracker` serves the app and the API at `/tracker/`. Opening `index.html` as a file
won't work, since ES modules need a real server. Guest mode works without any environment variables.

```bash
npm install
npm test          # API and habit-scheduling tests
npm run check     # syntax check + tests
```

Environment variables are listed in [`.env.example`](.env.example).
