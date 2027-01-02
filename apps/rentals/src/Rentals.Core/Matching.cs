namespace Rentals.Core;

public enum Verdict { Match, NeedsChecking, Excluded }

/// <param name="Reasons">Why it was excluded, or what has to be checked.</param>
/// <param name="Commute">To the main place, which distance limits use.</param>
public record Result(Listing Listing, Verdict Verdict, int? PerPerson, IReadOnlyList<string> Reasons, Commute? Commute = null)
{
    /// <summary>To every place, the main one first.</summary>
    public IReadOnlyList<Trip> Trips { get; init; } = [];
}

public static class Matching
{
    public static int? PerPerson(Listing listing, Move move, Scenario scenario) =>
        Costs.PerPerson(listing, move, scenario.Roommates);

    /// <param name="trips">Distances to each place, the main one first. Limits use the first.</param>
    /// <param name="place">What the main place is called: "work".</param>
    public static Result Judge(Listing listing, Move move, Scenario scenario, Commute? commute = null,
        IReadOnlyList<Trip>? trips = null, string place = "work")
    {
        var failed = new List<string>();
        var unknown = new List<string>();
        var perPerson = PerPerson(listing, move, scenario);
        commute ??= trips?.FirstOrDefault()?.Commute;

        if (listing.Status == Status.Passed) failed.Add("you passed on it");

        foreach (var feature in move.DealBreakers())
        {
            var name = Features.Name(feature);
            if (listing.Has(feature) == Answer.No) failed.Add($"no {name}");
            else if (listing.Has(feature) == Answer.Unknown) unknown.Add(name);
        }

        if (scenario.MaxPerPerson is int max)
        {
            if (perPerson is null) unknown.Add("rent");
            else if (perPerson > max) failed.Add($"${perPerson:N0} per person is over ${max:N0}");
        }

        if (scenario.MinPerPerson is int min && perPerson < min)
            failed.Add($"${perPerson:N0} per person is under ${min:N0}");

        if (scenario.MaxMiles is double miles)
        {
            if (commute?.Miles is null) unknown.Add($"distance from {place}");
            else if (commute.Miles > miles) failed.Add($"{commute.Miles:0.#} miles from {place}");
        }

        if (scenario.MaxMinutes is int minutes)
        {
            if (commute?.Minutes is null) unknown.Add($"travel time to {place}");
            else if (commute.Minutes > minutes) failed.Add($"{commute.Minutes} minutes to {place}");
        }

        if (scenario.MinBaths is double fewest)
        {
            if (listing.Baths is null) unknown.Add("bathrooms");
            else if (listing.Baths < fewest) failed.Add($"fewer than {fewest:0.#} bathrooms");
        }

        // Everyone gets a bedroom unless the scenario asks for more.
        var beds = Math.Max(scenario.MinBeds ?? 0, scenario.Roommates > 0 ? scenario.Roommates + 1 : 0);
        if (beds > 0)
        {
            if (listing.Beds is null) unknown.Add("bedrooms");
            else if (listing.Beds < beds) failed.Add($"fewer than {beds:0.#} bedrooms");
        }

        if (scenario.MinSquareFeet is int size)
        {
            if (listing.SquareFeet is null) unknown.Add("size");
            else if (listing.SquareFeet < size) failed.Add($"under {size:N0} sq ft");
        }

        var areas = scenario.Areas.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        if (areas.Length > 0)
        {
            var where = $"{listing.Address} {listing.Title}";
            if (string.IsNullOrWhiteSpace(listing.Address)) unknown.Add("address");
            else if (!areas.Any(a => where.Contains(a, StringComparison.OrdinalIgnoreCase)))
                failed.Add("outside the chosen areas");
        }

        var verdict = failed.Count > 0 ? Verdict.Excluded : unknown.Count > 0 ? Verdict.NeedsChecking : Verdict.Match;
        return new(listing, verdict, perPerson, verdict == Verdict.Excluded ? failed : unknown, commute) { Trips = trips ?? [] };
    }
}
