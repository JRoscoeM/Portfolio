using System.Net;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;

namespace Rentals.Tests;

/// <summary>The shortlist, progress, tours, places, map and sharing, through the pages.</summary>
public sealed class FeatureTests : IDisposable
{
    private readonly string _database = Path.Combine(Path.GetTempPath(), $"rentals-{Guid.NewGuid():N}.db");
    private readonly List<WebApplicationFactory<Program>> _apps = [];

    /// <summary>Someone using the app. Everyone shares one database, as on the real site.</summary>
    private HttpClient As(string user, string? email = null, params (string, string)[] settings)
    {
        var app = TestApp.Create(_database).WithWebHostBuilder(builder =>
        {
            builder.UseSetting("DevelopmentUser", user).UseSetting("DevelopmentName", user).UseSetting("DevelopmentEmail", email ?? "");
            foreach (var (key, value) in settings) builder.UseSetting(key, value);
        });
        _apps.Add(app);
        return app.CreateClient();
    }

    public void Dispose()
    {
        foreach (var app in _apps) app.Dispose();
        SqliteConnection.ClearAllPools();
        File.Delete(_database);
    }

    private static Task<HttpResponseMessage> Post(HttpClient client, string page, string url, params (string, string)[] fields) =>
        WebTests.Post(client, page, url, fields);

    private static async Task<string> Text(HttpClient client, string url) =>
        WebUtility.HtmlDecode(await client.GetStringAsync(url));

    private static async Task AddListing(HttpClient client, string text) =>
        await Post(client, "/rentals/Add", "/rentals/Add", ("text", text));

    [Fact]
    public async Task Shortlisted_listings_are_compared_and_the_weights_are_kept()
    {
        var me = As("owner");
        await AddListing(me, "Bungalow\n$2,000/mo 2 bed 1,100 sq ft\nWasher and dryer in unit");
        await AddListing(me, "Loft\n$1,600/mo 1 bed 700 sq ft");
        await AddListing(me, "Not chosen\n$900/mo studio");
        Assert.Contains("Nothing shortlisted yet", await me.GetStringAsync("/rentals/Compare"));

        foreach (var id in new[] { 1, 2 })
            await Post(me, "/rentals/Add", $"/rentals/Listing/{id}?handler=Status", ("status", "Shortlisted"), ("back", "/rentals/"));
        var page = await me.GetStringAsync("/rentals/Compare");
        Assert.Contains("Bungalow", page);
        Assert.DoesNotContain("Not chosen", page);
        Assert.Contains("leads at your weights", page);
        Assert.Contains("data-parts=", page);

        await Post(me, "/rentals/Compare", "/rentals/Compare?handler=Weights", ("w.Cost", "0"), ("w.Space", "10"));
        Assert.Contains("name=\"w.Cost\" data-criterion=\"Cost\" min=\"0\" max=\"10\" value=\"0\"", await me.GetStringAsync("/rentals/Compare"));
    }

    [Fact]
    public async Task Progress_moves_along_with_tours_and_the_checklist()
    {
        var me = As("owner");
        await AddListing(me, "Flat\n$1,500/mo 1 bed");
        await Post(me, "/rentals/Listing/1", "/rentals/Listing/1?handler=Progress", ("status", "Contacted"), ("tourAt", "2027-03-02T17:30"), ("notes", "Ask about parking"));
        // Booking a tour moves it along.
        Assert.Contains("status status-tourbooked", await me.GetStringAsync("/rentals/Listing/1"));
        var progress = await me.GetStringAsync("/rentals/Progress");
        Assert.Contains("Tue Mar 2, 5:30 PM", progress);
        Assert.Contains("Ask about parking", progress);

        await Post(me, "/rentals/Tour/1", "/rentals/Tour/1", ("rating[0]", "good"), ("rating[1]", "bad"),
            ("dogs", "Yes"), ("cats", "Unknown"), ("parking", "No"), ("laundry", "Unknown"), ("notes", "Loud street"));
        var listing = await me.GetStringAsync("/rentals/Listing/1");
        Assert.Contains("status-toured", listing);
        Assert.Contains("1 good", listing);
        Assert.Contains("✕ Cell signal", listing);
        Assert.Contains("no parking", listing);
    }

    [Fact]
    public async Task Places_can_be_added_and_removed()
    {
        var me = As("owner");
        await Post(me, "/rentals/Settings", "/rentals/Settings",
            ("places[0].Address", "1 Main St"), ("places[0].Mode", "Drive"), ("places[0].Importance", "8"),
            ("places[1].Label", "Gym"), ("places[1].Address", "9 Elm St"), ("places[1].Mode", "Walk"), ("places[1].Importance", "2"));
        var settings = await me.GetStringAsync("/rentals/Settings");
        Assert.Contains("value=\"Work\"", settings);  // a first place with no name is work
        Assert.Contains("value=\"Gym\"", settings);

        await Post(me, "/rentals/Settings", "/rentals/Settings",
            ("places[0].Id", "1"), ("places[0].Label", "Work"), ("places[0].Address", "1 Main St"), ("places[0].Mode", "Drive"), ("places[0].Importance", "8"),
            ("places[1].Id", "2"), ("places[1].Label", "Gym"), ("places[1].Address", "9 Elm St"), ("places[1].Mode", "Walk"), ("places[1].Importance", "2"), ("places[1].Remove", "true"));
        Assert.DoesNotContain("value=\"Gym\"", await me.GetStringAsync("/rentals/Settings"));
    }

    [Fact]
    public async Task An_invited_roommate_shares_the_move_and_votes()
    {
        var owner = As("owner", "owner@example.com");
        await AddListing(owner, "Shared flat\n$2,000/mo 2 bed");
        await Post(owner, "/rentals/Settings", "/rentals/Settings?handler=Invite", ("email", "Sam@Example.com"));
        Assert.Contains("sam@example.com", await owner.GetStringAsync("/rentals/Settings"));

        // Sam has nothing of their own, so signing in joins the move.
        var sam = As("sam", "sam@example.com");
        Assert.Contains("Shared flat", await sam.GetStringAsync("/rentals/"));
        Assert.Contains("You're sharing", await sam.GetStringAsync("/rentals/Settings"));
        await Post(sam, "/rentals/Listing/1", "/rentals/Listing/1?handler=Vote", ("value", "1"));
        Assert.Contains("sam 👍", await Text(owner, "/rentals/Listing/1"));

        // Only the owner invites; someone else sees nothing of it.
        Assert.Equal(HttpStatusCode.Forbidden, (await Post(sam, "/rentals/Settings", "/rentals/Settings?handler=Invite", ("email", "x@example.com"))).StatusCode);
        var stranger = As("stranger", "stranger@example.com");
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.GetAsync("/rentals/Listing/1")).StatusCode);
        Assert.DoesNotContain("Shared flat", await stranger.GetStringAsync("/rentals/"));

        // Removed, Sam is back on their own (empty) move, and their vote is gone.
        await Post(owner, "/rentals/Settings", "/rentals/Settings?handler=RemoveMember&id=2");
        Assert.DoesNotContain("Shared flat", await sam.GetStringAsync("/rentals/"));
        Assert.DoesNotContain("sam 👍", await Text(owner, "/rentals/Listing/1"));
    }

    [Fact]
    public async Task Someone_with_their_own_move_is_asked_before_joining()
    {
        var owner = As("owner", "owner@example.com");
        await AddListing(owner, "Owner's flat\n$2,000/mo");
        var sam = As("sam", "sam@example.com");
        await AddListing(sam, "Sam's own pick\n$1,000/mo");
        await Post(owner, "/rentals/Settings", "/rentals/Settings?handler=Invite", ("email", "sam@example.com"));

        var home = await Text(sam, "/rentals/");
        Assert.Contains("Sam's own pick", home);
        Assert.Contains("owner invited you to share their move", home);

        await Post(sam, "/rentals/", "/rentals/Settings?handler=Join");
        Assert.Contains("Owner's flat", await Text(sam, "/rentals/"));
        await Post(sam, "/rentals/Settings", "/rentals/Settings?handler=Leave");
        Assert.Contains("Sam's own pick", await Text(sam, "/rentals/"));
    }

    [Fact]
    public async Task Quick_actions_come_back_to_the_page_they_were_on()
    {
        var me = As("owner");
        await AddListing(me, "Flat\n$1,500/mo");
        await Post(me, "/rentals/Add", "/rentals/Listing/1?handler=Status", ("status", "Contacted"), ("back", "/rentals/"));
        var progress = await me.GetStringAsync("/rentals/Progress");
        var back = System.Text.RegularExpressions.Regex.Match(progress, "name=\"back\" value=\"([^\"]+)\"").Groups[1].Value;
        Assert.Equal("/rentals/Progress", back);
        var moved = await Post(me, "/rentals/Progress", "/rentals/Listing/1?handler=Status", ("status", "Applied"), ("back", back));
        Assert.Equal("/rentals/Progress", moved.RequestMessage!.RequestUri!.AbsolutePath);
    }

    [Fact]
    public async Task An_edit_that_fails_validation_is_not_saved()
    {
        var me = As("owner");
        await AddListing(me, "Original title\n$1,500/mo");
        await Post(me, "/rentals/Listing/1", "/rentals/Listing/1", ("Listing.Title", "Changed"), ("Listing.Rent", "lots"));
        Assert.Contains("Original title", await me.GetStringAsync("/rentals/"));
        Assert.DoesNotContain("Changed", await me.GetStringAsync("/rentals/"));
    }

    [Fact]
    public async Task An_owner_with_roommates_cannot_join_another_move()
    {
        var a = As("a", "a@example.com");
        await AddListing(a, "A's flat\n$1,500/mo");
        await Post(a, "/rentals/Settings", "/rentals/Settings?handler=Invite", ("email", "b@example.com"));
        var b = As("b", "b@example.com");
        Assert.Contains("A's flat", await Text(b, "/rentals/"));

        var c = As("c", "c@example.com");
        await Post(c, "/rentals/Settings", "/rentals/Settings?handler=Invite", ("email", "a@example.com"));
        var refused = await Post(a, "/rentals/Settings", "/rentals/Settings?handler=Join");
        Assert.Contains("Roommates have already joined your move", WebUtility.HtmlDecode(await refused.Content.ReadAsStringAsync()));
        Assert.Contains("A's flat", await Text(a, "/rentals/"));
        Assert.Contains("A's flat", await Text(b, "/rentals/"));
    }

    [Fact]
    public async Task Someone_with_only_settings_is_asked_before_joining()
    {
        var sam = As("sam", "sam@example.com");
        await Post(sam, "/rentals/Settings", "/rentals/Settings", ("places[0].Label", "Work"), ("places[0].Address", "1 Main St"), ("places[0].Mode", "Drive"), ("places[0].Importance", "5"));
        var owner = As("owner", "owner@example.com");
        await Post(owner, "/rentals/Settings", "/rentals/Settings?handler=Invite", ("email", "sam@example.com"));
        // Sam has places of their own, so is asked rather than moved.
        Assert.Contains("invited you to share their move", await Text(sam, "/rentals/"));
        Assert.Contains("value=\"1 Main St\"", await sam.GetStringAsync("/rentals/Settings"));
    }

    [Fact]
    public async Task Only_people_on_the_allow_list_can_invite()
    {
        var allowed = ("AllowedEmails", "owner@example.com");
        var owner = As("owner", "owner@example.com", allowed);
        await Post(owner, "/rentals/Settings", "/rentals/Settings?handler=Invite", ("email", "sam@example.com"));
        var sam = As("sam", "sam@example.com", allowed);
        await sam.GetStringAsync("/rentals/");  // joins
        await Post(sam, "/rentals/Settings", "/rentals/Settings?handler=Leave");
        var refused = await Post(sam, "/rentals/Settings", "/rentals/Settings?handler=Invite", ("email", "friend@example.com"));
        Assert.Contains("Only the people this site was set up for can invite others", await refused.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task The_map_appears_only_with_a_browser_key()
    {
        var without = As("owner");
        Assert.DoesNotContain("/rentals/Map", await without.GetStringAsync("/rentals/"));
        Assert.Equal(HttpStatusCode.NotFound, (await without.GetAsync("/rentals/Map")).StatusCode);
        Assert.DoesNotContain("Google Maps key", await without.GetStringAsync("/rentals/"));

        var with = As("owner", null, ("GoogleMaps:BrowserKey", "browser-key"));
        await Post(with, "/rentals/Add", "/rentals/Capture", ("payload",
            """{"url":"https://example.com/1","title":"Flat <script>","text":"$1,500/mo","data":["{\"geo\":{\"latitude\":40.7,\"longitude\":-111.9}}"]}"""));
        var map = await with.GetStringAsync("/rentals/Map");
        Assert.Contains("key=browser-key", map);
        Assert.Contains("Flat \\u003Cscript\\u003E", map);  // listing text can't close the data's script tag
        Assert.Contains("/rentals/Map", await with.GetStringAsync("/rentals/"));
    }
}

/// <summary>A local database from before places existed is brought up to date without losing the work address.</summary>
public sealed class LocalSchemaTests : IDisposable
{
    private readonly string _database = Path.Combine(Path.GetTempPath(), $"rentals-{Guid.NewGuid():N}.db");

    public void Dispose()
    {
        SqliteConnection.ClearAllPools();
        File.Delete(_database);
    }

    [Fact]
    public async Task The_work_address_becomes_the_first_place()
    {
        using (var old = new SqliteConnection($"Data Source={_database}"))
        {
            old.Open();
            using var create = old.CreateCommand();
            // The Moves table as the first version created it.
            create.CommandText = """
                CREATE TABLE "Moves" ("UserId" TEXT NOT NULL CONSTRAINT "PK_Moves" PRIMARY KEY, "NeedsDogs" INTEGER NOT NULL,
                  "NeedsCats" INTEGER NOT NULL, "NeedsParking" INTEGER NOT NULL, "NeedsLaundry" INTEGER NOT NULL,
                  "Utilities" INTEGER NOT NULL, "WorkAddress" TEXT NOT NULL, "WorkLatitude" REAL NULL, "WorkLongitude" REAL NULL,
                  "WorkLocatedUtc" TEXT NULL, "TravelMode" INTEGER NOT NULL);
                INSERT INTO "Moves" VALUES ('local-developer', 1, 0, 0, 0, 150, '50 S Main St', NULL, NULL, NULL, 1);
                """;
            create.ExecuteNonQuery();
        }
        using var app = TestApp.Create(_database);
        var client = app.CreateClient();
        var settings = await client.GetStringAsync("/rentals/Settings");
        Assert.Contains("value=\"50 S Main St\"", settings);
        Assert.Contains("<option value=\"Transit\" selected=\"selected\">", settings);
        // And the move can still be saved, without the old columns in the way.
        await WebTests.Post(client, "/rentals/Settings", "/rentals/Settings", ("utilities", "175"),
            ("places[0].Id", "1"), ("places[0].Label", "Work"), ("places[0].Address", "50 S Main St"), ("places[0].Mode", "Transit"), ("places[0].Importance", "5"));
        Assert.Contains("value=\"175\"", await client.GetStringAsync("/rentals/Settings"));
    }
}
