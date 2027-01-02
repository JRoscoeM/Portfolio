namespace Rentals.Core;

/// <summary>What the shortlist is scored on.</summary>
public enum Criterion { Cost, MoveIn, Space, Commute, Parking, Laundry, Tour, Votes, Picks }

public static class Weights
{
    public static readonly IReadOnlyDictionary<Criterion, int> Defaults = new Dictionary<Criterion, int>
    {
        [Criterion.Cost] = 7, [Criterion.MoveIn] = 3, [Criterion.Space] = 5, [Criterion.Commute] = 5,
        [Criterion.Parking] = 3, [Criterion.Laundry] = 3, [Criterion.Tour] = 5, [Criterion.Votes] = 5, [Criterion.Picks] = 5,
    };

    public const int Most = 10;

    public static string Name(Criterion criterion) => criterion switch
    {
        Criterion.Cost => "Cost per person",
        Criterion.MoveIn => "Move-in cost",
        Criterion.Space => "Space per person",
        Criterion.Commute => "Commute",
        Criterion.Parking => "Parking",
        Criterion.Laundry => "In-unit laundry",
        Criterion.Tour => "Tour impressions",
        Criterion.Votes => "Roommate votes",
        _ => "This or that",
    };

    /// <summary>Reads "Cost:6;Space:7". Anything missing or unreadable keeps its default.</summary>
    public static Dictionary<Criterion, int> Read(string? text)
    {
        var weights = new Dictionary<Criterion, int>(Defaults);
        foreach (var pair in (text ?? "").Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            var parts = pair.Split(':');
            if (parts.Length == 2 && Enum.TryParse<Criterion>(parts[0], out var criterion) && Enum.IsDefined(criterion)
                && int.TryParse(parts[1], out var weight))
                weights[criterion] = Math.Clamp(weight, 0, Most);
        }
        return weights;
    }

    public static string Write(IReadOnlyDictionary<Criterion, int> weights) =>
        string.Join(';', Enum.GetValues<Criterion>().Select(c =>
            $"{c}:{Math.Clamp(weights.GetValueOrDefault(c, Defaults[c]), 0, Most)}"));
}

/// <summary>A shortlisted listing, costed for the category it's being considered in.</summary>
/// <param name="Category">The category it's costed for; null when it fits none.</param>
/// <param name="People">Everyone living there, the user included.</param>
/// <param name="Trips">To each place, the main one first.</param>
/// <param name="Votes">Thumbs up minus thumbs down.</param>
/// <param name="Preference">Its strength from "this or that" picks; null before it has been picked between.</param>
public record Contender(Listing Listing, string? Category, int People, int? PerPerson, int? MoveIn,
    IReadOnlyList<Trip> Trips, int Votes, double? Preference = null)
{
    public double? SpacePerPerson => Listing.SquareFeet is int size ? size / (double)People : null;
}

/// <param name="Parts">Each criterion from 0 (worst on the shortlist) to 1 (best); null when unknown.</param>
/// <param name="Score">0 to 100, unknowns counted as middling.</param>
/// <param name="BestCase">The score if every unknown turned out to be the best.</param>
/// <param name="Frontier">Nothing else on the shortlist is both cheaper and closer to the main place.</param>
public record Scored(Contender Contender, IReadOnlyDictionary<Criterion, double?> Parts, double Score, double BestCase, bool Frontier);

/// <summary>One line of the summary: the listing it's about, then what is said about it.</summary>
public record Remark(string Listing, string Text);

/// <summary>
/// Scores a shortlist. Each criterion is scaled within the shortlist, so the best of the group gets 1 and
/// the worst 0; the score is the weighted average. Everything is computed, as the pros and cons are.
/// </summary>
public static class Scoreboard
{
    public static IReadOnlyList<Scored> Score(IReadOnlyList<Contender> contenders, IReadOnlyDictionary<Criterion, int> weights)
    {
        var parts = new Dictionary<Criterion, double?[]>
        {
            [Criterion.Cost] = Scale(contenders.Select(c => (double?)c.PerPerson), lowerIsBetter: true),
            [Criterion.MoveIn] = Scale(contenders.Select(c => (double?)c.MoveIn), lowerIsBetter: true),
            [Criterion.Space] = Scale(contenders.Select(c => c.SpacePerPerson), lowerIsBetter: false),
            [Criterion.Commute] = Commutes(contenders),
            [Criterion.Parking] = contenders.Select(c => Has(c.Listing.Parking)).ToArray(),
            [Criterion.Laundry] = contenders.Select(c => Has(c.Listing.Laundry)).ToArray(),
            [Criterion.Tour] = contenders.Select(c => Tour.Score(c.Listing)).ToArray(),
            // With no votes yet, votes say nothing.
            [Criterion.Votes] = contenders.All(c => c.Votes == 0)
                ? new double?[contenders.Count]
                : Scale(contenders.Select(c => (double?)c.Votes), lowerIsBetter: false),
            [Criterion.Picks] = Scale(contenders.Select(c => c.Preference), lowerIsBetter: false),
        };

        // A criterion nobody knows anything about, or that doesn't matter, is left out entirely.
        var counted = parts.Where(p => weights.GetValueOrDefault(p.Key) > 0 && p.Value.Any(v => v is not null))
            .Select(p => p.Key).ToList();
        var total = counted.Sum(c => weights[c]);
        double Weighted(int i, double unknown) => total == 0 ? 0
            : 100 * counted.Sum(c => weights[c] * (parts[c][i] ?? unknown)) / total;

        var frontier = Frontier(contenders);
        return contenders.Select((contender, i) => new Scored(contender,
            parts.ToDictionary(p => p.Key, p => p.Value[i]),
            Weighted(i, 0.5), Weighted(i, 1), frontier[i])).ToList();
    }

    /// <summary>A few plain sentences about the result.</summary>
    public static IReadOnlyList<Remark> Summary(IReadOnlyList<Scored> scored, IReadOnlyDictionary<Criterion, int> weights)
    {
        if (scored.Count < 2) return [];
        var remarks = new List<Remark>();
        var ranked = scored.OrderByDescending(s => s.Score).ToList();
        var leader = ranked[0];
        var name = (Scored s) => s.Contender.Listing.Title;

        if (Math.Round(ranked[1].Score) == Math.Round(leader.Score))
            remarks.Add(new(name(leader), $" and {name(ranked[1])} are tied at your weights."));
        else
        {
            var strengths = leader.Parts.Where(p => p.Value == 1 && weights.GetValueOrDefault(p.Key) > 0
                    && scored.Any(s => s.Parts[p.Key] is double other && other < 1))
                .OrderByDescending(p => weights[p.Key]).Take(2).Select(p => Strength(p.Key)).ToList();
            remarks.Add(new(name(leader), strengths.Count == 0 ? " leads at your weights."
                : $" leads at your weights, with {string.Join(" and ", strengths)}."));
        }

        foreach (var contender in ranked.Skip(1).Where(s => s.BestCase > leader.Score + 0.5).Take(2))
        {
            // Votes and picks aren't facts about the home to find out.
            var unknown = contender.Parts.Where(p => p.Value is null && weights.GetValueOrDefault(p.Key) > 0
                    && p.Key is not (Criterion.Votes or Criterion.Picks) && scored.Any(s => s.Parts[p.Key] is not null))
                .Select(p => Unknown(p.Key)).ToList();
            if (unknown.Count > 0)
                remarks.Add(new(name(contender), $" could take the lead. Find out its {string.Join(", ", unknown)} before deciding."));
        }

        var cheapest = scored.Where(s => s.Contender.PerPerson is not null).MinBy(s => s.Contender.PerPerson);
        if (cheapest is not null && cheapest != leader && leader.Contender.PerPerson is int leading
            && leading - cheapest.Contender.PerPerson!.Value >= 25)
            remarks.Add(new(name(cheapest), $" is the cheapest: ${leading - cheapest.Contender.PerPerson.Value:N0} a month less per person than {name(leader)}."));
        return remarks;
    }

    private static string Strength(Criterion criterion) => criterion switch
    {
        Criterion.Cost => "the lowest cost per person",
        Criterion.MoveIn => "the least to move in",
        Criterion.Space => "the most space per person",
        Criterion.Commute => "the shortest commutes",
        Criterion.Parking => "parking",
        Criterion.Laundry => "in-unit laundry",
        Criterion.Tour => "the best tour",
        Criterion.Votes => "the most roommate votes",
        _ => "the most wins in this or that",
    };

    private static string Unknown(Criterion criterion) => criterion switch
    {
        Criterion.Cost => "rent",
        Criterion.MoveIn => "move-in costs",
        Criterion.Space => "size",
        Criterion.Commute => "location",
        Criterion.Parking => "parking",
        Criterion.Laundry => "laundry",
        Criterion.Tour => "tour impressions",
        _ => "votes",
    };

    private static double? Has(Answer answer) => answer switch { Answer.Yes => 1, Answer.No => 0, _ => null };

    private static double?[] Scale(IEnumerable<double?> values, bool lowerIsBetter)
    {
        var list = values.ToArray();
        var known = list.OfType<double>().ToList();
        if (known.Count == 0) return list;
        var (low, high) = (known.Min(), known.Max());
        return list.Select(v => v is not double x ? (double?)null
            : high == low ? 1
            : lowerIsBetter ? (high - x) / (high - low) : (x - low) / (high - low)).ToArray();
    }

    /// <summary>
    /// Each place is scaled on its own (in minutes where known, otherwise miles), then combined by how
    /// much each place matters.
    /// </summary>
    private static double?[] Commutes(IReadOnlyList<Contender> contenders)
    {
        var places = contenders.SelectMany(c => c.Trips.Select(t => t.Place)).DistinctBy(p => p.Id).ToList();
        var byPlace = places.Select(place =>
        {
            var trips = contenders.Select(c => c.Trips.FirstOrDefault(t => t.Place.Id == place.Id)?.Commute).ToList();
            var useMinutes = trips.Any(t => t?.Minutes is not null);
            return (Weight: Math.Max(place.Importance, 0),
                Parts: Scale(trips.Select(t => useMinutes ? (double?)t?.Minutes : t?.Miles), lowerIsBetter: true));
        }).ToList();
        return contenders.Select((_, i) =>
        {
            var known = byPlace.Where(p => p.Parts[i] is not null).ToList();
            if (known.Count == 0) return null;
            var weight = known.Sum(p => p.Weight);
            return weight == 0 ? known.Average(p => p.Parts[i]) : known.Sum(p => p.Weight * p.Parts[i]) / weight;
        }).ToArray();
    }

    /// <summary>The listings that nothing else beats on both cost per person and distance to the main place.</summary>
    private static bool[] Frontier(IReadOnlyList<Contender> contenders)
    {
        var useMinutes = contenders.All(c => c.Trips.FirstOrDefault()?.Commute.Minutes is not null);
        var points = contenders.Select(c => (Cost: (double?)c.PerPerson,
            Far: useMinutes ? c.Trips.FirstOrDefault()?.Commute.Minutes : c.Trips.FirstOrDefault()?.Commute.Miles)).ToList();
        return points.Select((p, i) => p.Cost is double cost && p.Far is double far && !points.Where((_, j) => j != i).Any(q =>
            q.Cost is double c && q.Far is double f && c <= cost && f <= far && (c < cost || f < far))).ToArray();
    }
}
