# Daily Log: all-in-one organizer plan

**Status: built.** Where the build differs from the plan: notes carry a `version` number for conflict checks, shopping
items have `cleared_at` (which is what powers suggestions), and the recipe import passes `quantity` as one string.

Daily Log goes from "habits and workouts" to the one place for the day: tasks, shopping, notes, habits, training.
It's for daily personal use and it's a portfolio piece, so it has to be quick on a phone and look finished in guest mode.

Design choices are settled; see [Decisions](#decisions).

## Ground rules

- Same stack: plain ES modules, Vercel functions, Neon. No framework, no build step.
- Every feature works in both guest mode (`localStorage`) and signed-in mode (API).
- Each phase ships on its own, with tests, without breaking the one before it.
- Habits and training keep working the way they do now.

## Phase 0: groundwork

**Fix what the code review found**

1. Pressing minus on a habit with nothing logged today sends a `DELETE` that 404s. Skip saves that change nothing.
2. A new habit counts as missed on days before it existed, which drags down the 7-day rate. Respect `startDate`.
3. Fast taps on a stepper race each other. Queue saves per item and only reload after the last one.
4. Training totals only see the 12 most recent workouts. Return the last 30 days for the stats.
5. Volume is always labelled `lb`. Use the profile's unit.
6. An expired session leaves the app open and failing. A `401` goes back to sign-in.
7. A refresh loses the in-progress workout. Save it to `localStorage`.

**Make room in the API.** The tracker project has 7 serverless functions and Vercel's Hobby plan appears to
allow 12.
Replace the tracker's one-file-per-route layout with a single `api/tracker/[resource].js` router that calls handlers
in `api/_lib/routes/`. Public URLs, including the OAuth callback, stay the same
(keep the `/api/tracker/` forwarding in `apps/portfolio/vercel.json` working). Check it on a preview deploy.

**Guest data upgrades.** Bump the storage key to v2 and fill in any missing sections, so returning guests keep
their data and still see demo tasks, shopping, and notes.

**Limits.** Sign-up is open and these features store free text, so cap rows per user and field lengths, and
rate-limit writes.
Sign-up stays open.

## Phase 1: navigation

- Sidebar: Today, Journal, Shopping, Notes, Habits, Train, History.
- Phone bottom bar: Today, Journal, Shopping, Notes, More (Habits, Train, History).
- Hash routes (`#/journal`, `#/shopping/groceries`) so the back button and bookmarks work.
- A quick-add button on every screen: task, grocery item, or note in two taps.

## Phase 2: journal (bullet-journal tasks)

- Rapid log with three kinds: task `•`, event `○`, note `–`.
- Task states: open `•`, done `×`, migrated `>`, scheduled `<`, dropped (struck through). A `*` marks priority.
- **Daily log**: today's entries, with arrows to move between days.
- **Migration**: unfinished tasks from past days are offered for review: move to today, schedule, or drop.
  Migrating keeps the original marked `>` and links the copy to it.
- **Monthly log**: a calendar list of the month's events and tasks.
- **Future log**: entries parked in a later month, surfaced when that month starts.
- Keyboard first: Enter adds the next entry; a leading `o` or `-` sets the kind.

Table `tracker_tasks`: `kind`, `content`, `status`, `log_date` (null for a future-log entry), `log_month`,
`priority`, `position`, `migrated_from`, `completed_at`, `due_date`, `due_time`, `calendar_added_for`.

### Deadlines and calendars

A task can have a due date and an optional time. **Add to calendar** sends a one-off copy:

- Google Calendar: opens a prefilled event for you to save.
- Apple Calendar: downloads an `.ics` file to open.

Daily Log never reads or changes your calendar afterwards, and the app has to say so:

- Next to the button: "This adds a copy. Changes made here won't update your calendar."
- When an added task's due date or time changes: "Your calendar still shows the old date. Delete that event
  there, then add this one again." Adding again without deleting can leave two events.
- When an added task is completed, dropped, or deleted: "Daily Log can't remove the calendar event. Delete it
  in your calendar."

`calendar_added_for` remembers the date and time that were added, so the warning only shows when they differ.

## Phase 3: shopping

Three tabs sharing one table, `tracker_shopping_items`: `list`, `name`, `quantity`, `category`, `note`,
`source`, `position`, `checked_at`.

- **Groceries**: fast entry, grouped by aisle, tap to check off, "clear checked", recent items suggested.
- **Buy it**: things you've decided on. Name, note, check off when bought.
- **Think about it**: things you're unsure of. Same fields, plus how long each has been sitting there.
- Items move between lists without retyping.

### Cookbook to groceries

`/recipes/` is served from the same domain as the tracker, so this needs no new API between the apps and no shared login.

1. A recipe page in Group Cookbook gets an **Add to grocery list** button. It takes the ingredients as currently scaled.
2. It opens `/tracker/#/shopping/import?...` with the recipe name and ingredients in the URL fragment.
3. Daily Log shows a review list: untick what you already have, then save. Nothing is saved without that step.
4. Matching names with the same unit are combined. Other matches are listed separately rather than guessed at.
5. If you're signed out, the import is held in `sessionStorage` so it survives the sign-in redirect. Guests save to the demo list.

The fragment is untrusted input: cap its size and item count, and escape everything. This phase also touches
`apps/recipes` (template, `static/main.js`, a test), which deploys separately.

## Phase 4: notes

- List and editor side by side on desktop, one at a time on a phone.
- Title, Markdown body with preview, tags, pinning, search, archive.
- Autosave with a visible "Saved" state, and a warning rather than a silent overwrite if the note changed elsewhere.
- Markdown is rendered by a small escape-first renderer; raw HTML is never passed through, and links must be
  `http` or `https`.
- Note bodies load when opened, not at startup.

Table `tracker_notes`: `title`, `body`, `tags`, `pinned`, `archived_at`, `created_at`, `updated_at`.

## Phase 5: dashboard

Today's tasks lead:

```
+---------------------------+----------------+
| TODAY'S LOG      [+ add]  | Next workout   |
|  * finish lab             | Groceries (7)  |
|  o dentist 3pm            | Pinned notes   |
|  - call mom back          |                |
|  > 3 to migrate           | Week chart     |
+---------------------------+                |
| HABITS  [x] read [ ] run  |                |
+---------------------------+----------------+
```

- On a phone it stacks in one column: log, habits, then the side rail.
- Summary tiles become tasks done, habits complete, and workouts this week.
- Buy it and Think about it show as counts under Groceries.
- History gains tasks completed.

## Phase 6: portfolio polish

- Guest demo seeded so every screen has something believable on it.
- Export everything as JSON.
- README with screenshots and a short architecture write-up; update the home page card and tech list.
- Accessibility pass: keyboard use, focus order, labels, contrast.

## Delivery notes

- Paths here are relative to `apps/tracker`. The Cookbook button lives in `apps/recipes`.
- New SQL goes in `db/migrations/003_organizer.sql`, safe to rerun. **Run it in Neon before deploying.**
- New frontend folders: `js/journal/`, `js/shopping/`, `js/notes/`, plus a CSS file for each.
- Tests: API routes with the fake database, journal migration and grocery-merging rules as pure functions, and a
  browser pass through guest mode.
- Not doing: prices or product links, cooling-off reviews, offline support, reminders, calendar sync or feeds, shared lists.

## Decisions

| Question | Choice |
| --- | --- |
| Bullet journal | Full method: daily, monthly, and future logs, with migration |
| Shopping extras | Cookbook to groceries only |
| Cookbook flow | Button on the recipe page |
| Notes | Markdown, tags, pinning, search |
| Sign-up | Open, with limits |
| Dashboard | Today's tasks first |
| Calendars | One-off "Add to calendar"; no sync |
