using Rentals.Core;

namespace Rentals.Web.Pages;

/// <summary>A listing as it would be lived in under one category, or alone when there are no categories.</summary>
/// <param name="Result">How it fares in that category; its trips carry minutes where they were asked for.</param>
/// <param name="Contender">Costed for that category, with straight-line distances only, so that learning
/// always compares like with like whether or not travel times were asked for.</param>
public record OptionView(OptionKey Key, Listing Listing, Scenario? Scenario, Result Result, Contender Contender);

/// <summary>
/// Everything "this or that" knows: the options, the picks between them, the ranking, and what the picks
/// say about weights and categories. The compare page uses it too.
/// </summary>
public class PickData
{
    public IReadOnlyList<OptionView> Options { get; }
    public IReadOnlyDictionary<OptionKey, OptionView> ByKey { get; }
    /// <summary>Picks between options that still exist.</summary>
    public IReadOnlyList<Pick> Picks { get; }
    public IReadOnlyDictionary<OptionKey, double> Strengths { get; }
    public IReadOnlyDictionary<OptionKey, PickRecord> Records { get; }
    public Learned? Learned { get; }
    public bool HasCategories { get; }

    private PickData(MoveData data, IReadOnlyList<Pick> picks)
    {
        HasCategories = data.Scenarios.Count > 0;
        var options = new List<OptionView>();
        foreach (var listing in data.Listings.Where(l => l.Status != Status.Passed))
        {
            var trips = data.TripsFor(listing);
            var miles = trips.Select(t => t with { Commute = t.Commute with { Minutes = null } }).ToList();
            if (!HasCategories)
            {
                var alone = new Scenario { Name = "" };
                var result = Matching.Judge(listing, data.Move, alone, trips: trips, place: data.MainPlace);
                options.Add(new(new(listing.Id, null), listing, null, result,
                    data.Contender(listing, null, 0) with { Trips = miles }));
                continue;
            }
            foreach (var scenario in data.Scenarios)
            {
                var result = data.Judge(listing, scenario);
                if (result.Verdict == Verdict.Excluded) continue;
                options.Add(new(new(listing.Id, scenario.Id), listing, scenario, result,
                    data.Contender(listing, scenario, 0) with { Trips = miles }));
            }
        }
        Options = options;
        ByKey = options.ToDictionary(o => o.Key);
        var keys = options.Select(o => o.Key).ToList();
        Picks = picks.Where(p => ByKey.ContainsKey(p.Winner) && ByKey.ContainsKey(p.Loser) && p.Winner != p.Loser).ToList();
        Strengths = Ranking.Strengths(keys, Picks);
        Records = Ranking.Records(keys, Picks);
        // Scored together, so each criterion is scaled over every option; the weights don't matter here.
        var scored = Scoreboard.Score(options.Select(o => o.Contender).ToList(), Weights.Defaults);
        Learned = Learning.Learn(options.Select((o, i) => (o.Key, scored[i])).ToDictionary(x => x.Key, x => x.Item2), Picks);
    }

    public static PickData Build(MoveData data, IReadOnlyList<Pick> picks) => new(data, picks);

    /// <summary>How many people would live there for this option.</summary>
    public int People(OptionKey key) => ByKey[key].Contender.People;

    /// <summary>Its strength from picks, or null before it has been picked between.</summary>
    public double? Preference(OptionKey key) => Records.TryGetValue(key, out var r) && r.Played > 0 ? Strengths[key] : null;

    /// <summary>Best first, among options that have been picked between.</summary>
    public IEnumerable<OptionView> Ranked(int? category = null) =>
        Options.Where(o => Records[o.Key].Played > 0 && (category is null || o.Key.ScenarioId == category))
            .OrderByDescending(o => Strengths[o.Key]);

    /// <summary>Each home once, best first, as the way of living there that did best.</summary>
    public IEnumerable<OptionView> RankedHomes(int? category = null) => Ranked(category).DistinctBy(o => o.Listing.Id);

    /// <summary>The category its picks favor for a listing, or null if none of its options has been picked between.</summary>
    public Scenario? FavoredCategory(Listing listing) =>
        Options.Where(o => o.Listing.Id == listing.Id && o.Scenario is not null && Records[o.Key].Played > 0)
            .MaxBy(o => Strengths[o.Key])?.Scenario;

    /// <summary>
    /// Listings to pass on: every option of theirs has been picked between enough and never won.
    /// Only ones not taken further than the shortlist.
    /// </summary>
    public IEnumerable<Listing> NeverWins() => Options.GroupBy(o => o.Listing.Id)
        .Where(g => g.All(o => Records[o.Key].Played >= Ranking.Settled - 1 && Records[o.Key].Won == 0))
        .Select(g => g.First().Listing)
        .Where(l => l.Status is Status.New or Status.Shortlisted);

    /// <summary>
    /// What choosing between the same home lived two ways says, as sentences: the category chosen
    /// (to show in bold) and the rest. Straight from the picks, with no model.
    /// </summary>
    public IReadOnlyList<Remark> SameHomeRemarks(IReadOnlyList<Scenario> scenarios)
    {
        string Name(int id) => scenarios.FirstOrDefault(s => s.Id == id)?.Name ?? "another category";
        var remarks = new List<Remark>();
        foreach (var found in SameHome.From(Picks, key => ByKey.TryGetValue(key, out var o) ? o.Contender.PerPerson : null))
        {
            var (dearer, cheaper) = (Name(found.Dearer), Name(found.Cheaper));
            var times = found.Times == 1 ? "once" : found.ChoseDearer == found.Times || found.ChoseDearer == 0 ? $"all {found.Times} times" : $"{found.ChoseDearer} of {found.Times} times";
            remarks.Add(found.ChoseDearer == found.Times
                ? new(dearer, $": for the same home you chose it over {cheaper} {times}, even at ${found.MostPaid:N0} a month more each.")
                : found.ChoseDearer == 0
                ? new(cheaper, $": for the same home you chose it over {dearer} {times}, when {dearer} cost ${found.Declined:N0} or more a month extra each.")
                : new(dearer, $": for the same home you chose it over {cheaper} {times}, paying up to ${found.MostPaid:N0} a month more each, but not ${found.Declined:N0}."));
        }
        return remarks;
    }
}
