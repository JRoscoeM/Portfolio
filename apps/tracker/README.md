# Daily Log

One place for the day: a bullet-journal task log, shopping lists, long-term notes, habits, and workouts.
Plain HTML, CSS, and ES modules up front; Vercel functions and Neon Postgres behind it. No framework, no build step.

It's its own Vercel project, and the portfolio site forwards `/tracker/` and `/api/tracker/` to it.
Want to poke at it without signing in? Add `?demo` to the address.

![Today: the day's log, habits, next workout, and groceries](docs/screenshots/today.png)

| Notes | Journal on a phone |
| --- | --- |
| ![Markdown notes with tags and pinning](docs/screenshots/notes.png) | <img src="docs/screenshots/journal-phone.png" alt="Migration review on a phone" width="240" /> |

## What it does

- **Journal:** rapid logging (tasks, events, notes), daily, monthly, and future logs, and migration of unfinished tasks.
- **Deadlines:** due dates with a one-off copy to Google Calendar or an `.ics` file. It's not a sync, and the app says so.
- **Shopping:** groceries grouped by aisle, "buy it", and "think about it". Group Cookbook recipes can send ingredients over.
- **Notes:** Markdown with formatting buttons, tags, pinning, search, archive, autosave with conflict detection.
- **Habits and training:** a Sunday-to-Saturday week of every habit, flexible schedules and streaks, routines, a live workout with rest timers, and a calendar of past workouts.

## Architecture

```
browser (ES modules) ── /api/tracker/<resource> ──> api/tracker/[resource].js ──> api/_lib/routes/* ──> Neon
        │
        └── guest mode: the same screens, saved to localStorage
```

The parts worth a look:

- **One function, many routes.** `api/tracker/[resource].js` dispatches to plain handlers and applies write limits
  and row caps in one spot, which also keeps the project under Vercel's function limit.
- **Optimistic saves.** The screen updates first. `tracker/js/core/sync.js` runs saves to the same thing in order and
  reloads only when nothing is in flight, so a slow response can't undo a newer change.
- **Notes never silently overwrite.** Each save names the version it started from; a stale one gets a `409` and you choose.
- **Markdown is escape-first.** `tracker/js/notes/markdown.js` escapes everything before adding its own tags.
- **Rules without a DOM.** Habit schedules, migration, calendar files, grocery merging, and routing are pure modules,
  so Node can test them.

## Where stuff lives

| Path | What's in it |
| --- | --- |
| `tracker/index.html` | All the markup, including the dialogs |
| `tracker/js/main.js` | Entry point |
| `tracker/js/shell/` | Boot, sign-in, event wiring, routing, quick add |
| `tracker/js/core/` | Shared state, loading and saving, API calls, demo data |
| `tracker/js/lib/` | Date and formatting helpers |
| `tracker/js/journal/`, `shopping/`, `notes/` | The organizer: rules, actions, and screens |
| `tracker/js/habits/`, `training/` | Habits and workouts |
| `tracker/js/views/` | Today and History |
| `tracker/css/` | One file per area. Load order matters, and `responsive.css` goes last |
| `api/tracker/` | The single API route |
| `api/_lib/` | Server code, not deployed as routes |
| `db/migrations/` | SQL, run by hand in Neon |
| `tests/` | Node tests |
| `docs/` | [Backend setup and API](docs/TRACKER.md), [organizer plan](docs/DAILY_LOG_PLAN.md) |

## Working on it

- All state sits in `app` (`tracker/js/core/store.js`). Change it, then render. Nothing is reactive.
- Saving the organizer or a habit check-off? Change `app.state`, then call `commit()`.
- Buttons say what they do with `data-action="..."`, and `tracker/js/shell/events.js` routes them.
- There are two modes. `guest` saves to `localStorage`; `owner` calls `/api/tracker/*`. Anything that saves needs both.
- Rendering is template strings into `innerHTML`, so wrap user text in `escapeHtml`. Every time.

## Running it

`vercel dev` from `apps/tracker` serves the app and the API at `/tracker/`. Opening `index.html` as a file
won't work, since ES modules need a real server. Guest mode works without any environment variables.

```bash
npm install
npm test          # API, routing, and rules tests
npm run check     # syntax check + tests
```

Environment variables are listed in [`.env.example`](.env.example).
