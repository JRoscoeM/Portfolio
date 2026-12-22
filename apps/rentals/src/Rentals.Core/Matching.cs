namespace Rentals.Core;

public enum Verdict { Match, NeedsChecking, Excluded }

/// <param name="Reasons">Why it was excluded, or what has to be checked.</param>
public record Result(Listing Listing, Verdict Verdict, int? PerPerson, IReadOnlyList<string> Reasons, Commute? Commute = null);

public static class Matching
{
    public static int? PerPerson(Listing listing, Move move, Scenario scenario) =>
        listing.Rent is int rent
            ? (int)Math.Ceiling((rent + move.Utilities) / (double)(scenario.Roommates + 1))
            : null;

    public static Result Judge(Listing listing, Move move, Scenario scenario, Commute? commute = null)
    {
        var failed = new List<string>();
        var unknown = new List<string>();
        var perPerson = PerPerson(listing, move, scenario);

        foreach (var feature in move.DealBreakers())
        {
            var name = feature.ToString().ToLowerInvariant();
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
            if (commute?.Miles is null) unknown.Add("distance from work");
            else if (commute.Miles > miles) failed.Add($"{commute.Miles:0.#} miles from work");
        }

        if (scenario.MaxMinutes is int minutes)
        {
            if (commute?.Minutes is null) unknown.Add("commute time");
            else if (commute.Minutes > minutes) failed.Add($"{commute.Minutes} minute commute");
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

        return failed.Count > 0 ? new(listing, Verdict.Excluded, perPerson, failed, commute)
            : unknown.Count > 0 ? new(listing, Verdict.NeedsChecking, perPerson, unknown, commute)
            : new(listing, Verdict.Match, perPerson, [], commute);
    }
}
