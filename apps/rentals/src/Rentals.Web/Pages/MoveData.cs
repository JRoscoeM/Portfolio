using Rentals.Core;

namespace Rentals.Web.Pages;

/// <summary>Everything about a move that the listing, compare, progress and map pages share.</summary>
/// <param name="Trips">Distances by listing id, the main place first.</param>
/// <param name="MapsUnavailable">Google couldn't be asked just now; the reason is in the log.</param>
/// <param name="ShowingMinutes">Travel times were asked for.</param>
public record MoveData(Move Move, IReadOnlyList<Place> Places, IReadOnlyList<Listing> Listings,
    IReadOnlyList<Scenario> Scenarios, IReadOnlyDictionary<int, List<Trip>> Trips, bool MapsUnavailable, bool ShowingMinutes)
{
    /// <summary>What distance limits are measured to.</summary>
    public string MainPlace => Places.FirstOrDefault(p => p.Label.Length > 0)?.Label ?? "work";

    public IReadOnlyList<Trip> TripsFor(Listing listing) => Trips.GetValueOrDefault(listing.Id) ?? [];

    public Result Judge(Listing listing, Scenario scenario) =>
        Matching.Judge(listing, Move, scenario, trips: TripsFor(listing), place: MainPlace);

    /// <summary>
    /// The category a listing is best considered in: one it fully fits before one that needs checking,
    /// then the cheapest per person. Null when it fits none.
    /// </summary>
    public (Scenario Scenario, Result Result)? BestFit(Listing listing) =>
        Scenarios.Select(s => (Scenario: s, Result: Judge(listing, s)))
            .Where(x => x.Result.Verdict != Verdict.Excluded)
            .OrderBy(x => x.Result.Verdict).ThenBy(x => x.Result.PerPerson ?? int.MaxValue)
            .Select(x => ((Scenario, Result)?)x).FirstOrDefault();

    /// <summary>Costed for a category, or for living alone when there's none.</summary>
    public Contender Contender(Listing listing, Scenario? scenario, int votes)
    {
        var roommates = scenario?.Roommates ?? 0;
        return new(listing, scenario?.Name, roommates + 1, Costs.PerPerson(listing, Move, roommates),
            Costs.MoveInPerPerson(listing, Move, roommates), TripsFor(listing), votes);
    }
}
