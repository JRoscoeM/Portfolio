# Rentals: what you need to set up

Do parts A and B to use Google sign-in and distances on your computer. Do C to E to put it online.
The app runs without any of this; each part switches something on.

Never paste a key or password into a file in this repository.

## Checklist

- [ ] A. Google sign-in
- [ ] B. Google Maps key, with limits
- [ ] C. Neon database
- [ ] D. Vercel project
- [ ] E. Connect it to the portfolio
- [ ] F. Map page (optional)
- [ ] G. Roommates (optional)

**Before deploying the January 2027 changes**, apply the three new migrations to Neon (part C, step 3):
`PhotosAndCommuteSetting`, `ShortlistPlacesSharing` and `ThisOrThatPicks`. Without them every page
fails. The second moves your work address into the new list of places; nothing else is changed or lost.

## Every secret and setting

| Name on your computer | Name in Vercel | Secret? | Where it comes from |
|---|---|---|---|
| `Authentication:Google:ClientId` | `Authentication__Google__ClientId` | No | A |
| `Authentication:Google:ClientSecret` | `Authentication__Google__ClientSecret` | **Yes** | A |
| `GoogleMaps:ApiKey` | `GoogleMaps__ApiKey` | **Yes** | B |
| `GoogleMaps:BrowserKey` | `GoogleMaps__BrowserKey` | No, but limit it (F) | F |
| `GoogleMaps:MapId` | `GoogleMaps__MapId` | No | F (optional) |
| `AllowedEmails` | `AllowedEmails` | Private | Your choice (see below) |
| not needed | `DATABASE_URL` | **Yes** | C (added by connecting the database) |
| not needed | `PublicOrigin` | No | `https://www.roscoemoedl.com` |
| not needed | `PORT` | No | `8080` |

On your computer, secrets go in .NET's "user secrets", a file in your home folder, outside the
repository. Run these from `apps/rentals`. List what is set with
`dotnet user-secrets list --project src/Rentals.Web` (it prints the values, so not while sharing
your screen). Restart the app after changing one.

**`AllowedEmails`:** Google Maps is billed to you, and without this anyone with a Google account can
sign in and use it. Set it to the addresses you want, separated by commas.

```bash
dotnet user-secrets set "AllowedEmails" "you@gmail.com" --project src/Rentals.Web
```

## A. Google sign-in

You can reuse the OAuth client the cookbook already uses.

1. Open [Google Cloud Console, Clients](https://console.developers.google.com/auth/clients) and pick
   the project the cookbook uses.
2. Open that client (or create one of type **Web application**).
3. Under **Authorized redirect URIs**, add both, exactly as written:
   - `http://localhost:5100/rentals/signin-google`
   - `https://www.roscoemoedl.com/rentals/signin-google`
4. If the app's publishing status is **Testing**, add each person who will sign in as a test user.
5. Store the client's ID and secret:

   ```bash
   dotnet user-secrets set "Authentication:Google:ClientId" "PASTE" --project src/Rentals.Web
   dotnet user-secrets set "Authentication:Google:ClientSecret" "PASTE" --project src/Rentals.Web
   ```

6. Restart. You should be sent to a sign-in page. On your computer, what you saved before signing in
   moves to the first account that signs in.

Open the app as `localhost`, not `127.0.0.1`, or Google will refuse the address.

## B. Google Maps

Used to turn addresses into coordinates (Geocoding API) and to get commute times (Routes API).

1. In [Google Cloud Console](https://console.cloud.google.com/), use the same project or a new one.
2. Turn on **billing** for it. This is required even within the free amounts.
3. Under **APIs & Services > Library**, enable **Geocoding API** and **Routes API**.
4. Under **APIs & Services > Credentials**, create an **API key**. Restrict it:
   - **API restrictions:** only those two APIs.
   - **Application restrictions:** none. An IP restriction needs a fixed address, which this Vercel
     setup doesn't have. That makes the key's secrecy and the limits below important.
5. **Set daily limits** under [Maps quotas](https://console.cloud.google.com/project/_/google/maps-apis/quotas).
   A budget alert warns you but does **not** stop charges; a quota does.

   | API | Free each month | A daily limit that stays inside it |
   |---|---|---|
   | Geocoding | 10,000 requests | 300 requests |
   | Routes, compute route matrix (Essentials) | 10,000 elements | 300 elements |

   **Picking the row:** choose the API in the dropdown, then change only the row that says **per day**
   and counts the unit above. For Routes that is the **compute route matrix elements** row, not
   "compute routes" and not requests. For Geocoding, use the plain geocoding (v3) row, not the v4
   method rows. Leave the per-minute rows alone. Tick the row, press **Edit**, enter 300 and submit.
   If there is no per-day row, set the per-minute one low instead (no lower than 100 for matrix
   elements, the most the app sends at once). That slows runaway use but does not cap the month, so
   `AllowedEmails` and the budget alert matter more.

   **If every row says "Adjustable: No":** check **Billing** for a Free Trial banner. Trial accounts
   [can't submit quota changes](https://docs.cloud.google.com/docs/quotas/view-manage); set the
   limit after upgrading to a paid account. Without a trial, check that you are the project's Owner.

   Also create a budget alert under **Billing > Budgets & alerts**. Check current
   [prices](https://developers.google.com/maps/billing-and-pricing/pricing).
6. Store the key:

   ```bash
   dotnet user-secrets set "GoogleMaps:ApiKey" "PASTE" --project src/Rentals.Web
   ```

7. Restart, add your places (work first) in **Settings** and press Save. Listings with an address
   show miles to each place; the **Commute times** switch adds minutes.

How the app spends: one geocoding request per new address (repeated after 30 days, the longest
Google lets coordinates be kept), and one route element per listing **per place** on each visit
while commute times are on. A category with a "longest commute" asks for them on every visit too.
Listings you've passed on aren't looked up. If Google refuses a request, the page says only that
distances are unavailable; the reason (such as an API that isn't enabled) is in the app's log, in
Vercel under **Logs**.

## C. Neon database

1. In Vercel, open **Storage > Create Storage > Neon**. Make a new database (don't share another
   app's), on the free plan, in **Washington, D.C. (iad1) / US East**, named `rentals-neon-db`.
2. You can connect it to the rentals project now if it exists, or after part D. Connecting adds
   `DATABASE_URL` (pooled, used by the app) and `DATABASE_URL_UNPOOLED` (direct) to the project.
   Keep the variable names as they are, with no prefix.
3. Create the tables. Copy the value of `DATABASE_URL_UNPOOLED` from the database's page, then:

   ```bash
   read -rs DATABASE_URL_UNPOOLED   # paste it, press Enter
   export DATABASE_URL_UNPOOLED
   dotnet tool restore
   dotnet ef database update --project src/Rentals.Web
   unset DATABASE_URL_UNPOOLED
   ```

Do step 3 again before deploying any change that adds a migration.

## D. Vercel project

1. Commit and push. **This also redeploys the portfolio, cookbook and Daily Log** with the new
   colors.
2. In Vercel: **Add New > Project**, choose this repository, set **Root Directory** to
   `apps/rentals`. Vercel should find `Dockerfile.vercel`. Container support is in beta
   ([guide](https://vercel.com/kb/guide/dot-net-asp-net-on-vercel-with-docker)).
3. Under **Settings > Environment Variables**, add every row in the "Name in Vercel" column above,
   except `DATABASE_URL`, which connecting the database (part C) adds for you.
4. Deploy, and note the project's address, such as `https://rentals-abc.vercel.app`.

The container has not been built yet, so expect the first deploy to need a fix. Send me the build
log if it fails.

## E. Connect it to the portfolio

In `apps/portfolio/vercel.json`, add to `redirects`:

```json
{ "source": "/rentals", "destination": "/rentals/", "permanent": false }
```

and to `rewrites`, with your address from D:

```json
{ "source": "/rentals/:path(.*)", "destination": "https://YOUR-PROJECT.vercel.app/rentals/:path" }
```

Push, open `https://www.roscoemoedl.com/rentals/`, and sign in. Then add the save button again from
that site's **Save button** page: the one made on your computer points at `localhost`.

## F. Map page (optional)

The map page shows listings and your places on a Google map. Google's terms allow its coordinates to
be shown only on a Google map, so this uses Google's own map in the browser. The page and its link
stay hidden until a browser key is set.

A browser key is visible to anyone who opens the page, so it is a **separate key** from part B, locked
to this site.

1. In [Google Cloud Console](https://console.cloud.google.com/), same project as part B, enable
   **Maps JavaScript API** under **APIs & Services > Library**.
2. Under **Credentials**, create another **API key** and restrict it:
   - **Application restrictions:** Websites. Add `https://www.roscoemoedl.com/rentals/*` and
     `http://localhost:5100/*`.
   - **API restrictions:** only Maps JavaScript API.
3. Set a daily limit on **Dynamic Maps** loads in
   [Maps quotas](https://console.cloud.google.com/project/_/google/maps-apis/quotas), for example 300
   a day. Each visit to the map page is one load.
4. Optional but recommended: under **Map management**, create a **Map ID** (type JavaScript, vector).
   Without one the page uses Google's demonstration map style, meant for trying things out.
5. Store them:

   ```bash
   dotnet user-secrets set "GoogleMaps:BrowserKey" "PASTE" --project src/Rentals.Web
   dotnet user-secrets set "GoogleMaps:MapId" "PASTE" --project src/Rentals.Web
   ```

   In Vercel add `GoogleMaps__BrowserKey` and `GoogleMaps__MapId`, then redeploy.

## G. Roommates (optional)

In **Settings > Sharing with roommates**, invite a roommate by the email address of their Google
account. They sign in at the same address and see your move: listings, categories, notes and
progress. Everyone can vote on listings.

- Someone you invite can sign in even when they aren't in `AllowedEmails`. Their visits use your
  Google Maps quota, like yours do.
- If the Google sign-in app's publishing status is **Testing** (part A, step 4), add them as a test
  user too, or Google will refuse them before they reach this app.
- Someone who has already saved listings of their own is asked before joining, and can leave again;
  their own listings are kept.

