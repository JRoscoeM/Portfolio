# Rental finder: plan

Working name "Rentals", served at `www.roscoemoedl.com/rentals/`. Written 2026-12-21. This file is
the context for implementing it; update it as decisions change.

## Status

Deployed on Vercel with Google sign-in and a Google Maps key (owner, January 2027). What the owner
has to set up is in [SETUP.md](SETUP.md).

**Before deploying the January 2027 changes, apply migrations `PhotosAndCommuteSetting`,
`ShortlistPlacesSharing` and `ThisOrThatPicks` to Neon** (SETUP.md part C, step 3); without them every page fails. The
second copies each move's work address into `Places` before dropping the old columns; it was tested
on a local Postgres 16 with data in it.

| Works | Not built or not verified |
|---|---|
| Deal breakers; categories (create, edit, copy with a roommate, delete) | Email alerts (waiting for sample emails) |
| Matching, pros and cons, category tiles | Save button on real listing sites and phones |
| Save button, practice page, paste box, undo, listing photos | Live Google Maps and Maps JavaScript calls from this machine (no internet) |
| Google sign-in and allow list; roommates invited by email (tested with stand-in users) | A real roommate sign-in through Google |
| Places (several, each with a travel mode and importance); distances and commute times | Map page with a real browser key (tested with a stand-in for Google's script) |
| Shortlist and Compare page (plan C): weights, scores, best-value chart, summary | |
| "This or that" (plan B): ranking, suggested weights, same-home evidence, all feeding Compare | |
| Progress (status, tour times, notes), tour checklist, full monthly and move-in cost | |

Run it from `apps/rentals`: `dotnet run --project src/Rentals.Web`, then open
<http://localhost:5100/rentals/>. With no connection string it uses a local SQLite file; new columns
are added to it on startup (`Data/LocalSchema.cs`). `dotnet test` runs the tests.

In the UI a `Scenario` is called a **category**.

## 1. What it does

One account plans one move.

- **Scenarios** ("hypothetical profiles"): named sets of constraints, such as "Near work, 1
  roommate" or "Downtown, living alone". Constraints: area, distance or commute to a saved place,
  price range, size, bedrooms, roommate count.
- **Deal breakers**: requirements a listing must meet, such as "allows dogs". They belong to the
  move and apply to every scenario.
- **Listings**: each links to its original post.
- **Comparison**: pros and cons among a scenario's matches, then among the best of each scenario.
- Everything is saved to the account.

## 2. Getting listings (read this first)

The request was to scrape Zillow, apartments.com and Facebook Marketplace. **Do not build scrapers,
and do not have the server fetch those sites.**

- Facebook's [automated data collection terms](https://www.facebook.com/legal/automated_data_collection_terms)
  forbid it without Meta's written permission.
- Zillow and Apartments.com answered 403 to automated requests. Getting around blocks is out of scope.
- Neither offers a self-serve API that returns rental listings (searched 2026-12-21).

Instead, listings arrive by these routes. Effort is per listing, after one-time setup.

| Route | User effort | Covers |
|---|---|---|
| **A. Forwarded alert emails** | None | Sites that email saved-search alerts (Zillow, Apartments.com) |
| **B. One-click capture** from the page being viewed | 1 click | Any site, including Facebook Marketplace |
| **C. Paste** a link or the listing's text | Paste, Save | Anything else |

A finds listings; B adds ones found while browsing and fills in details A missed. No route should
require filling in a form. Every field is editable afterwards, and missing ones stay "unknown".

### A. Forwarded alert emails (the replacement for scraping)

Any mail service that can forward automatically will do (Gmail, Outlook and iCloud among them);
forwarding one message by hand also works. The user saves a search on the listing site, using the site's own filters (area, price, beds,
pets), and turns on email alerts. A mail filter forwards those emails to a private address. The
app reads each one and adds the listings.

- Receiving: [Resend](https://resend.com/docs/dashboard/receiving/introduction) gives a free
  `<anything>@<id>.resend.app` address, so no DNS change is needed (the domain's DNS is at GoDaddy
  and has no mail records). One random local part per user.
- Resend's webhook carries metadata only; fetch the body with
  [its receiving API](https://resend.com/docs/dashboard/receiving/get-email-content). The free plan
  is reported as 100 emails a day and 3,000 a month, **shared by all users of the app**.
- Gmail setup: add the address as a forwarding address, then a filter "from the listing site →
  forward". Gmail [sends a confirmation link](https://support.google.com/mail/answer/10957) to the
  new address, so **the app's setup page must show that link** to the user.
- Verify the webhook's signature. Treat the email as untrusted input: extract fields, never render
  its HTML. Keep the parsed listing and the link, not the message.
- Keep the alert's link as the original post. It may be a tracking link; do not fetch it.
- A listing from a search filtered to "dogs allowed" is recorded as "dogs: per search filter" when
  the user says their searches use that filter, and is still shown as unconfirmed.

**Unverified, and it decides how good this route is:** what each alert email actually contains
(price, beds, address, link per listing) and how often it is sent. Before writing the parser, get a
few real alert emails from each site and save them as test fixtures with personal details removed.
Facebook Marketplace saved-search alerts may be app notifications only, so plan on route B for it.

### B. One-click capture

A button the user presses on a listing they are already looking at. It reads that page in their own
browser (structured data, title, photo, visible price, beds and address, the URL) and opens the app
with those filled in and saved, with an Undo. The server never contacts the listing site.

It must work across browsers and devices, not only Safari on an iPhone.

| Device | How | Tested |
|---|---|---|
| Desktop Chrome, Edge, Firefox, Safari | Bookmarklet on the bookmarks bar | Chromium and Firefox, on a mock listing |
| Phone or tablet, any browser with bookmarks | The same bookmarklet saved as a bookmark | No |
| iPhone share sheet (optional) | A Shortcut using [Run JavaScript on Webpage](https://support.apple.com/guide/shortcuts/use-the-run-javascript-on-webpage-action-apdb71a01d93/ios) (needs "Allow Running Scripts") | No |
| Android share menu (optional) | The installed web app as a [share target](https://developer.chrome.com/docs/capabilities/web-apis/web-share-target); gets the link and title only | No |
| Anything else | Route C: copy the whole page and paste it | Parser tests |

If bookmarklets prove awkward on phones or are blocked by a site, build one browser extension
(WebExtension) for Chrome, Edge and Firefox. Capture currently takes two presses (the button, then
Save): saving with no confirmation would let any web page add listings to a signed-in account.

- Pass the data in the URL fragment to `/rentals/capture`, whose script then posts it from the
  app's own origin. A direct cross-site POST would not carry the sign-in cookie, and listing sites
  may block requests made from their pages.
- Zillow's terms are reported to prohibit automated queries. Capture makes no requests to the site
  and runs only on a click, but those terms have not been read directly; the owner should read them.

### C. Paste

One box that accepts a link or copied listing text, and extracts what it can (price, beds, baths,
square feet, address, pet wording). Try fetching a pasted link only for sites other than the ones
above, using the safe fetcher pattern in `apps/recipes/dishbook/recipe_import.py`.

## 3. Stack

| Piece | Choice |
|---|---|
| Language and web | C#, ASP.NET Core **.NET 11**, Razor Pages, a little plain JavaScript |
| Data | EF Core 11 with `Npgsql.EntityFrameworkCore.PostgreSQL` 11.0.0 |
| Database | Neon Postgres (AWS us-east, near Vercel's default `iad1`) |
| Sign-in | Google only, `Microsoft.AspNetCore.Authentication.Google` |
| Tests | xUnit |
| Hosting | Its own Vercel project running a container, proxied by the portfolio |

.NET 11 is what is installed. It is a standard-term release, supported until November 2028, the
same end date as .NET 10. Neon's guide still shows version 10; the calls are the same.

## 4. Installed on this machine (checked 2026-12-21)

| Tool | State |
|---|---|
| .NET SDK 11.0.101, ASP.NET Core runtime 11.0.1 | Installed (`/usr/lib/dotnet`), no extra workloads |
| VS Code 1.150 with C#, C# Dev Kit, .NET runtime extensions | Installed |
| git, Python 3.14 | Installed |
| `dotnet-ef` | Not installed; added per project below |
| HTTPS dev certificate | Created, may need `dotnet dev-certs https --trust` |
| Docker or Podman | Not installed. Optional: only to test the container locally (`sudo apt install podman`) |
| psql, Node, Vercel CLI, GitHub CLI | Not installed. None is required |

Accounts needed: Neon (new database), Vercel (new project), Google Cloud (add a redirect URI to the
existing OAuth client), Resend (free, for milestone 4).

## 5. Quickstart

The ideas, coming from Django:

| Django | ASP.NET Core |
|---|---|
| `manage.py`, `pip` | `dotnet` CLI, NuGet packages |
| project / app | solution (`.slnx`) / projects (`.csproj`) |
| `urls.py` + view + template | a Razor Page: `Pages/X.cshtml` (markup) + `X.cshtml.cs` (handlers `OnGet`, `OnPost`); the path is the URL |
| model / ORM | entity class / EF Core `DbContext` |
| `makemigrations`, `migrate` | `dotnet ef migrations add`, `dotnet ef database update` |
| `settings.py`, `.env` | `appsettings.json`, environment variables, user secrets |
| middleware, `@login_required` | middleware in `Program.cs`, `[Authorize]` |

`Program.cs` is the entry point: register services (`builder.Services.Add...`), then the request
pipeline (`app.Use...`). Services arrive through constructor parameters (dependency injection).

### Create the solution (run in `apps/rentals`; tried successfully in a scratch folder)

```bash
dotnet new sln -n Rentals
dotnet new webapp -n Rentals.Web -o src/Rentals.Web
dotnet new classlib -n Rentals.Core -o src/Rentals.Core
dotnet new xunit -n Rentals.Tests -o tests/Rentals.Tests
dotnet sln add src/Rentals.Web src/Rentals.Core tests/Rentals.Tests
dotnet add src/Rentals.Web reference src/Rentals.Core
dotnet add tests/Rentals.Tests reference src/Rentals.Core src/Rentals.Web
dotnet add src/Rentals.Web package Npgsql.EntityFrameworkCore.PostgreSQL
dotnet add src/Rentals.Web package Microsoft.EntityFrameworkCore.Design
dotnet add src/Rentals.Web package Microsoft.AspNetCore.Authentication.Google
dotnet add src/Rentals.Web package Microsoft.AspNetCore.DataProtection.EntityFrameworkCore
dotnet new tool-manifest && dotnet tool install dotnet-ef
```

Then delete the `.gitkeep` files.

### Daily commands

```bash
dotnet watch --project src/Rentals.Web          # run, reloading on change
dotnet test
dotnet ef migrations add Name --project src/Rentals.Web
dotnet ef database update --project src/Rentals.Web
```

### Secrets (never in `appsettings.json`)

```bash
cd src/Rentals.Web && dotnet user-secrets init
dotnet user-secrets set "ConnectionStrings:Rentals" "Host=...;Database=...;Username=...;Password=...;SSL Mode=VerifyFull;Channel Binding=Require"
dotnet user-secrets set "Authentication:Google:ClientId" "..."
dotnet user-secrets set "Authentication:Google:ClientSecret" "..."
```

In Vercel the same keys are environment variables with `__` in place of `:`
(`ConnectionStrings__Rentals`).

### Neon

- Npgsql needs the `Host=...;Username=...` form above, not Neon's `postgresql://` URL.
- The app uses the **pooled** host (`-pooler` in the name). Run migrations against the **direct**
  host. ([Neon's guide](https://neon.com/docs/guides/dotnet-entity-framework))
- Run migrations by hand before deploying, as with the cookbook. Use a separate Neon branch or
  database for development.

## 6. Layout

```
apps/rentals/
  PLAN.md
  Rentals.slnx, dotnet-tools.json
  Dockerfile.vercel, .dockerignore
  src/Rentals.Core/     no web or database code: listing parsers, matching, costs, comparison
  src/Rentals.Web/      Pages/, Data/ (DbContext, Migrations/), Intake/ (webhook, capture), wwwroot/
  tests/Rentals.Tests/  mostly Core; a few page tests
```

The rules live in `Rentals.Core` so they can be tested without a server or database.

## Colors

All projects take their colors from `apps/theme/theme.css` (dark, the portfolio's `#0f172a`
background, a muted teal). Edit that file, then run `python3 apps/theme/sync.py`; the copies in
each project are generated, and a test fails if one is stale. Use the `--color-*` names, never a
literal color.

## 7. Data model (first draft)

| Entity | Main fields |
|---|---|
| `Move` (one per account) | deal breakers, utilities estimate, commute times on or off, scoreboard weights, tour checklist |
| `Place` | label ("Work"), address, travel mode, importance, position (the first is the main place), coordinates |
| `Scenario` (a category) | name, roommates, min/max cost **per person**, min beds, baths, sq ft, areas, max miles or minutes to the main place |
| `Listing` | URL, photo URL, address, coordinates, rent, monthly fees, parking fee, pet rent, utilities included, deposit, application fee, available date, lease, beds, baths, sq ft, tri-state features, status, tour time, notes, tour answers |
| `Member` | move (its owner's id), email, name, linked account (null until they first sign in), owner or not |
| `Vote` | listing, person, +1 or -1 |

Every row belongs to a move through its owner's account id (`UserId`, or `MoveId` on `Member`).
`AppPage` works out which move the signed-in person is on, their own or one they were invited to,
before any handler runs, and every query filters by it.

A listing is stored once per move and matched to scenarios by the rules, not copied. The same
listing can arrive twice (an alert, then a capture): merge by URL or address and unit, and let the
fuller, newer details win without overwriting the user's edits.

## 8. Matching and comparison rules

- **Deal breakers first**: fail means excluded (show how many, and why); unknown means "needs
  checking".
- **Roommates**: per-person cost = (rent + fees + utilities estimate) / (roommates + 1), and
  bedrooms must be at least roommates + 1 unless the user says rooms are shared. Scenarios can be
  duplicated to compare "with 1" against "with 2".
- **Distance**: Google Maps (`Web/Maps/`). Miles are straight-line from coordinates; commute minutes
  come from the Routes API, only when a category needs them or the user turns them on in Settings.
  Listing addresses are looked up with a bias toward work, so one without a city lands in the right
  town. Transit is asked about the next weekday at 8:30 where work is, not "now".
- **Photos**: the save button keeps the page's `og:image` link. The user's browser loads it from the
  listing site (no referrer); the server never fetches it.
- **Google's [caching rules](https://developers.google.com/maps/documentation/geocoding/policies)**:
  coordinates from Google may be kept 30 days (`LocatedUtc` records when); route results are not
  stored. Show "Google Maps" beside anything that came from it.
- **Pros and cons are computed**, not written by an AI: compare each listing with the median of its
  group ("$180 less per person", "12% smaller", "2 miles farther from work", "no parking"). The
  overall view takes the top few of each scenario and compares them the same way.
- **Full cost**: rent + monthly fees + parking fee (when parking is a deal breaker) + pet rent (when
  the move has a dog or cat) + utilities (unless included), split between the people living there.
  Moving in: each person's share of the first month and the deposit, plus their own application fee.
- **Scoreboard** (`Rentals.Core/Scoreboard.cs`, the Compare page): each criterion is scaled within
  the shortlist from 0 (worst) to 1 (best); the score is the weighted average, with unknowns counted
  as 0.5, and the "best case" with unknowns at 1 says what to find out. Commutes are scaled per place
  and combined by each place's importance. "Best value" marks listings that nothing else on the
  shortlist beats on both cost and distance to the main place. `wwwroot/compare.js` repeats only
  the weighted average, so the scores follow the sliders; the summary comes from the server.
- **This or that** (`Rentals.Core/Picks.cs`, the Compare page's first tab): the things compared are
  *options*, a listing as lived in one category, so "alone at $2,000" meets "with a roommate at
  $1,000". Picks give:
  - A **ranking** (Bradley–Terry, each option starting with one imaginary win and loss), used for
    "shortlist the top 5", "pass on the ones that never win", the "This or that" criterion on the
    scoreboard, and which category a listing is compared under on Side by side.
  - **Suggested weights**, learned only from picks between homes for the *same number of people*.
    Otherwise sharing divides cost and space alike, so no model can tell which mattered (they
    correlate about −0.99). Categories with the same roommate count cost the same each, so what
    matters is the number of people, not the category.
    The fit is a non-negative L1 logistic regression, which credits the fewest criteria that explain
    the picks; a weight is suggested only if it stays clearly positive when homes are resampled
    (a bootstrap over homes, since with few homes their quirks look like preferences). The rest are
    shown as "no clear sign yet" and left alone. Nothing is applied without pressing "Use them".
  - **What a category is worth**, from the same home shown both ways, read straight off the picks:
    "you chose Alone all 3 times, even at $925 a month more each". No model: an earlier version
    estimated a dollar value from category terms and got the sign wrong on simulated data.
  - Pairs alternate: two between homes for the same number of people, one between different numbers.
    Every sixth asks about one home for two different numbers of people, shown as one card with both
    ways in it. Otherwise a home is never paired with itself, and the same home under two categories
    for the same number of people is never shown as two options. The ranking names each home once.
    Travel minutes are asked for only for the two shown, since the page loads once per pick.

## 9. Hosting

The portfolio proxies to separate Vercel projects; this becomes a third. Vercel has no native .NET
runtime but runs containers
([guide](https://vercel.com/kb/guide/dot-net-asp-net-on-vercel-with-docker)). **The container
runtime is in beta**, so check the guide again before deploying.

1. New Vercel project from this repository, root directory `apps/rentals`.
2. `Dockerfile.vercel` there:

   ```dockerfile
   FROM mcr.microsoft.com/dotnet/sdk:11.0 AS build
   WORKDIR /src
   COPY . .
   RUN dotnet publish src/Rentals.Web -c Release -o /app /p:UseAppHost=false

   FROM mcr.microsoft.com/dotnet/aspnet:11.0-resolute-chiseled-extra
   WORKDIR /app
   COPY --from=build /app .
   ENV PORT=8080
   ENTRYPOINT ["dotnet", "Rentals.Web.dll"]
   ```

   Both image tags exist; the file has not been built. In `Program.cs`, listen on
   `http://0.0.0.0:{PORT}`, and set `PORT=8080` in Vercel too.
3. In `apps/portfolio/vercel.json`, add a `/rentals` to `/rentals/` redirect and rewrite
   `/rentals/:path(.*)` to `https://<project>.vercel.app/rentals/:path`, and in the app call
   `app.UsePathBase("/rentals")`.
4. Add a project card to `apps/portfolio/index.html`.

Things that will break if missed:

- **Data protection keys must be stored in the database** (`PersistKeysToDbContext`). The container's
  disk is temporary, so otherwise every restart signs everyone out and rejects open forms.
- **Public origin**: behind the proxy the app sees the `vercel.app` host. Set the scheme and host
  from a `PUBLIC_ORIGIN` setting, and register `https://www.roscoemoedl.com/rentals/signin-google`
  (and the localhost equivalent) with Google.
- **No background timers**: idle containers are stopped. Refresh searches when the user asks, or
  with Vercel Cron.
- Hobby limits read from Vercel's docs: 2 GB memory, 300 s per request, 4.5 MB request and response
  bodies.

## 10. Milestones

Each ends with tests passing.

1. **Skeleton, deployed early**: solution, a home page under `/rentals/`, Neon connection, Google
   sign-in, stored keys, container live behind the portfolio. This proves the riskiest part first.
2. **Scenarios, listings and capture**: move, saved places, deal breakers, scenarios, paste box,
   bookmarklet and iPhone Shortcut, matching with "needs checking". Useful from this point on.
3. **Comparison**: per-scenario pros and cons, finalists, overall view, roommate costs.
4. **Email alerts**: inbound address, webhook, one parser per site built from real sample emails,
   setup page showing Gmail's confirmation link, merging duplicates.
5. **Later**: commute times, map view, Android share target, sharing a move with roommates.

The owner can do this at any time, and milestone 4 needs it: save a rental search on Zillow and on
Apartments.com with email alerts on, and keep the first few emails.

## 11. Decisions for the owner

| Question | Assumed until told otherwise |
|---|---|
| OK to replace scraping with forwarded alerts, one-click capture and paste? | Yes |
| Which mail services and devices? | Any; capture and forwarding must not depend on one |
| Spend money? | No: free plans only |
| Name and URL | "Rentals", `/rentals/` |
| Open to any Google account? | Yes, like the cookbook |
| Can roommates share one move? | Not in the first version |
