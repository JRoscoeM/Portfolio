using System.Net;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using Rentals.Core;

namespace Rentals.Tests;

public class RankingTests
{
    private static readonly OptionKey A = new(1, null), B = new(2, null), C = new(3, null), D = new(4, null);

    private static Pick Beat(OptionKey winner, OptionKey loser, bool tie = false) => new()
    {
        WinnerId = winner.ListingId, WinnerScenarioId = winner.ScenarioId,
        LoserId = loser.ListingId, LoserScenarioId = loser.ScenarioId, Tie = tie,
    };

    [Fact]
    public void Picks_put_options_in_order_and_leave_the_unpicked_in_the_middle()
    {
        var s = Ranking.Strengths([A, B, C, D], [Beat(A, B), Beat(A, B), Beat(B, C), Beat(B, C), Beat(A, C)]);
        Assert.True(s[A] > s[B] && s[B] > s[C]);
        Assert.True(s[C] < s[D] && s[D] < s[A]);
    }

    [Fact]
    public void Too_close_to_call_keeps_two_options_level()
    {
        var s = Ranking.Strengths([A, B], [Beat(A, B, tie: true), Beat(B, A, tie: true)]);
        Assert.Equal(s[A], s[B], 6);
        Assert.Equal(new PickRecord(1, 2), Ranking.Records([A, B], [Beat(A, B, tie: true), Beat(B, A, tie: true)])[A]);
    }

    [Fact]
    public void The_next_pair_includes_the_least_picked_and_avoids_the_last_pair()
    {
        var picks = new[] { Beat(A, B), Beat(A, B), Beat(B, A), Beat(C, A) };
        var strengths = Ranking.Strengths([A, B, C, D], picks);
        for (var seed = 0; seed < 20; seed++)
        {
            var (x, y) = Ranking.NextPair([A, B, C, D], picks, strengths, new Random(seed), (D, C))!.Value;
            Assert.True(x == D || y == D);  // D has never been picked between
            Assert.False((x, y) is var p && (p == (D, C) || p == (C, D)));
        }
        Assert.Null(Ranking.NextPair([A], [], new Dictionary<OptionKey, double>(), new Random(1)));
    }

    [Fact]
    public void A_home_meets_itself_only_on_the_turn_meant_for_it()
    {
        // Three homes, each alone (1) and shared (2).
        var options = Enumerable.Range(1, 3).SelectMany(l => new[] { new OptionKey(l, 1), new OptionKey(l, 2) }).ToList();
        var picks = new List<Pick>();
        var random = new Random(3);
        for (var made = 0; made < 60; made++)
        {
            var (a, b) = Ranking.NextPair(options, picks, Ranking.Strengths(options, picks), random, people: k => k.ScenarioId!.Value)!.Value;
            Assert.Equal(Ranking.SameHomeTurn(made), a.ListingId == b.ListingId);
            picks.Add(Beat(a, b));
        }
    }

    [Fact]
    public void Two_categories_for_the_same_number_of_people_never_pair_a_home_with_itself()
    {
        // Categories 1 and 2 are both for living alone, so a home under each is the same option.
        var options = Enumerable.Range(1, 3).SelectMany(l => new[] { new OptionKey(l, 1), new OptionKey(l, 2) }).ToList();
        var picks = new List<Pick>();
        var random = new Random(5);
        for (var made = 0; made < 30; made++)
        {
            var (a, b) = Ranking.NextPair(options, picks, Ranking.Strengths(options, picks), random, people: _ => 1)!.Value;
            Assert.NotEqual(a.ListingId, b.ListingId);
            picks.Add(Beat(a, b));
        }
    }

    [Fact]
    public void Options_are_parsed_back_from_the_page()
    {
        Assert.Equal(new OptionKey(12, 3), OptionKey.Parse(new OptionKey(12, 3).ToString()));
        Assert.Equal(new OptionKey(12, null), OptionKey.Parse(new OptionKey(12, null).ToString()));
        Assert.Null(OptionKey.Parse("12"));
        Assert.Null(OptionKey.Parse("x:1"));
    }
}

public class LearningTests
{
    /// <summary>
    /// Someone who mostly cares about cost, a little about space, and would pay about $300 a month
    /// to live alone (category 1) rather than with a roommate (category 2).
    /// </summary>
    private static (Dictionary<OptionKey, Scored> Scored, List<Pick> Picks) Simulate(int count)
    {
        var random = new Random(7);
        var options = new List<(OptionKey Key, Contender Contender, double Utility)>();
        for (var i = 0; i < 6; i++)
            foreach (var category in new[] { 1, 2 })
            {
                var (cost, size) = (900 + random.Next(900), 500 + random.Next(600));
                options.Add((new(i + 1, category), new Contender(new Listing { Id = i + 1, SquareFeet = size }, null, category, cost, cost + 500, [], 0),
                    -cost / 100.0 + size / 400.0 + (category == 1 ? 3 : 0)));
            }
        var scored = Scoreboard.Score(options.Select(o => o.Contender).ToList(), Weights.Defaults);
        var picks = new List<Pick>();
        while (picks.Count < count)
        {
            var (a, b) = (options[random.Next(options.Count)], options[random.Next(options.Count)]);
            // As the page mostly does: two homes in the same category.
            if (a.Key == b.Key || a.Key.ScenarioId != b.Key.ScenarioId) continue;
            var (w, l) = a.Utility >= b.Utility ? (a, b) : (b, a);
            picks.Add(new Pick { WinnerId = w.Key.ListingId, WinnerScenarioId = w.Key.ScenarioId, LoserId = l.Key.ListingId, LoserScenarioId = l.Key.ScenarioId });
        }
        return (options.Select((o, i) => (o.Key, scored[i])).ToDictionary(x => x.Key, x => x.Item2), picks);
    }

    [Fact]
    public void Nothing_is_suggested_from_a_handful_of_picks()
    {
        var (scored, picks) = Simulate(Learning.Enough - 1);
        Assert.Null(Learning.Learn(scored, picks));
    }

    [Fact]
    public void What_matters_most_comes_out_on_top()
    {
        var (scored, picks) = Simulate(30);
        var learned = Learning.Learn(scored, picks)!;
        Assert.Equal(10, learned.Weights[Criterion.Cost]);
        // Space matters, but clearly less; with 30 picks it may not be clear yet, and then it's said so.
        Assert.True(learned.Weights.GetValueOrDefault(Criterion.Space) < 10);
        Assert.True(learned.Weights.ContainsKey(Criterion.Space) || learned.Unclear.Contains(Criterion.Space));
        // Move-in cost moves with rent here, so it isn't given credit of its own.
        Assert.False(learned.Weights.ContainsKey(Criterion.MoveIn));
    }

    [Fact]
    public void What_the_picks_dont_show_isnt_suggested()
    {
        // Picks that follow cost alone: nothing else should be suggested as mattering.
        var (scored, picks) = Simulate(40);
        var byCost = picks.Select(p =>
        {
            var (w, l) = (p.Winner, p.Loser);
            return scored[w].Contender.PerPerson <= scored[l].Contender.PerPerson ? p
                : new Pick { WinnerId = l.ListingId, WinnerScenarioId = l.ScenarioId, LoserId = w.ListingId, LoserScenarioId = w.ScenarioId };
        }).ToList();
        var learned = Learning.Learn(scored, byCost)!;
        Assert.Equal(10, learned.Weights[Criterion.Cost]);
        Assert.All(learned.Weights.Where(x => x.Key != Criterion.Cost), x => Assert.True(x.Value <= 3, $"{x.Key} {x.Value}"));
    }

    [Fact]
    public void Picks_across_categories_are_not_used_for_weights()
    {
        // Sharing halves cost and space alike, so these picks can't say which of them mattered.
        var (scored, picks) = Simulate(30);
        var across = picks.Select(p => new Pick { WinnerId = p.WinnerId, WinnerScenarioId = 1, LoserId = p.LoserId, LoserScenarioId = 2 }).ToList();
        Assert.Null(Learning.Learn(scored, across));
    }

    [Fact]
    public void The_same_home_both_ways_shows_what_sharing_is_worth()
    {
        // Alone (1) costs the whole rent; shared (2) half of it.
        int? Cost(OptionKey k) => (500 + 500 * k.ListingId) / (k.ScenarioId == 2 ? 2 : 1);
        Pick Chose(int listing, int chosen) => new() { WinnerId = listing, WinnerScenarioId = chosen, LoserId = listing, LoserScenarioId = 3 - chosen };
        var found = SameHome.From([Chose(3, 1), Chose(2, 1), Chose(5, 2), Chose(4, 2), new Pick { WinnerId = 1, WinnerScenarioId = 1, LoserId = 2, LoserScenarioId = 2 }], Cost).Single();
        // Paid $1,000 more (home 3) and $750 (home 2) to live alone; declined at $1,500 (home 5) and $1,250 (home 4).
        Assert.Equal((1, 2, 2, 4, 1000, 1250), (found.Dearer, found.Cheaper, found.ChoseDearer, found.Times, found.MostPaid, found.Declined));
    }
}

/// <summary>"This or that" through the pages.</summary>
public sealed class PickPageTests : IDisposable
{
    private readonly string _database = Path.Combine(Path.GetTempPath(), $"rentals-{Guid.NewGuid():N}.db");
    private readonly WebApplicationFactory<Program> _app;

    public PickPageTests() => _app = TestApp.Create(_database);

    public void Dispose()
    {
        _app.Dispose();
        SqliteConnection.ClearAllPools();
        File.Delete(_database);
    }

    private static (string A, string B) Pair(string page) =>
        (System.Text.RegularExpressions.Regex.Match(page, "name=\"a\" value=\"([^\"]+)\"").Groups[1].Value,
         System.Text.RegularExpressions.Regex.Match(page, "name=\"b\" value=\"([^\"]+)\"").Groups[1].Value);

    [Fact]
    public async Task Picking_ranks_the_options_and_feeds_the_side_by_side_view()
    {
        var client = _app.CreateClient();
        foreach (var (title, rent) in new[] { ("Cheap flat", 1000), ("Middle flat", 1500), ("Dear flat", 2000), ("Dearest flat", 2500) })
            await WebTests.Post(client, "/rentals/Add", "/rentals/Add", ("text", $"{title}\n${rent:N0}/mo 2 bed"));
        await WebTests.Post(client, "/rentals/Category", "/rentals/Category", ("Category.Name", "Alone"), ("Category.Roommates", "0"));
        await WebTests.Post(client, "/rentals/Category", "/rentals/Category", ("Category.Name", "Shared"), ("Category.Roommates", "1"));

        // Nothing shortlisted: side by side points the way.
        Assert.Contains("Pick between two at a time", await client.GetStringAsync("/rentals/Compare"));

        // Always pick the cheaper per person.
        for (var i = 0; i < 24; i++)
        {
            var page = await client.GetStringAsync("/rentals/Pick");
            var (a, b) = Pair(page);
            Assert.NotEqual(a, b);
            var cost = (string key) => Cost(key);
            await WebTests.Post(client, "/rentals/Pick", "/rentals/Pick", ("a", a), ("b", b), ("choice", cost(a) <= cost(b) ? "a" : "b"));
        }
        var ranked = await client.GetStringAsync("/rentals/Pick");
        Assert.Contains("Ranking so far", ranked);
        Assert.Contains("24 picks so far by you", ranked);
        Assert.Contains("Cost per person", ranked);  // what the picks say
        Assert.Contains("Use these weights in Side by side", ranked);

        // Undo takes back one.
        await WebTests.Post(client, "/rentals/Pick", "/rentals/Pick?handler=Undo");
        Assert.Contains("23 picks so far", await client.GetStringAsync("/rentals/Pick"));

        // The winners go on the shortlist, and side by side scores them with "this or that" too.
        await WebTests.Post(client, "/rentals/Pick", "/rentals/Pick?handler=ShortlistTop");
        var compare = await client.GetStringAsync("/rentals/Compare");
        Assert.Contains("Cheap flat", compare);
        Assert.Contains("data-criterion=\"Picks\"", compare);
        Assert.Contains("&quot;Picks&quot;:1", compare);  // the cheapest has won every time

        await WebTests.Post(client, "/rentals/Compare", "/rentals/Compare?handler=UseLearned");
        Assert.Contains("name=\"w.Cost\" data-criterion=\"Cost\" min=\"0\" max=\"10\" value=\"10\"", await client.GetStringAsync("/rentals/Compare"));
    }

    [Fact]
    public async Task One_home_two_ways_is_shown_as_one_card()
    {
        var client = _app.CreateClient();
        foreach (var title in new[] { "First flat", "Second flat", "Third flat" })
            await WebTests.Post(client, "/rentals/Add", "/rentals/Add", ("text", $"{title}\n$1,800/mo 2 bed"));
        await WebTests.Post(client, "/rentals/Category", "/rentals/Category", ("Category.Name", "Alone"), ("Category.Roommates", "0"));
        await WebTests.Post(client, "/rentals/Category", "/rentals/Category", ("Category.Name", "Shared"), ("Category.Roommates", "1"));
        for (var made = 0; made < 8; made++)
        {
            var page = await client.GetStringAsync("/rentals/Pick");
            var (a, b) = Pair(page);
            var sameHome = a.Split(':')[0] == b.Split(':')[0];
            Assert.Equal(Ranking.SameHomeTurn(made), sameHome);
            // Two cards for two homes; one card, with both ways in it, for one home.
            Assert.Equal(sameHome ? 1 : 2, System.Text.RegularExpressions.Regex.Matches(page, "<article class=\"pick-card").Count);
            await WebTests.Post(client, "/rentals/Pick", "/rentals/Pick", ("a", a), ("b", b), ("choice", "a"));
        }
        // The ranking names each home once.
        var ranking = (await client.GetStringAsync("/rentals/Pick")).Split("Ranking so far")[1];
        foreach (var title in new[] { "First flat", "Second flat", "Third flat" })
            Assert.True(System.Text.RegularExpressions.Regex.Matches(ranking, $">{title}<").Count <= 1, title);
    }

    /// <summary>Rent over people: "Shared" is category 2, with one roommate. Rents are listed by id.</summary>
    private static double Cost(string key)
    {
        var option = OptionKey.Parse(key)!.Value;
        var rent = 500 + 500 * option.ListingId;
        return rent / (option.ScenarioId == 2 ? 2.0 : 1.0);
    }

    [Fact]
    public async Task A_pick_about_someone_elses_listing_is_refused()
    {
        var client = _app.CreateClient();
        await WebTests.Post(client, "/rentals/Add", "/rentals/Add", ("text", "Mine\n$1,000/mo"));
        var response = await WebTests.Post(client, "/rentals/Add", "/rentals/Pick", ("a", "1:"), ("b", "999:"), ("choice", "a"));
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }
}
