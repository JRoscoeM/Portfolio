namespace Rentals.Core;

public record ProsAndCons(Result Result, IReadOnlyList<string> Pros, IReadOnlyList<string> Cons);

/// <summary>Pros and cons are computed: each listing against the median of the group it is in.</summary>
public static class Comparison
{
    public static IReadOnlyList<ProsAndCons> Compare(IReadOnlyList<Result> group, string place = "work")
    {
        var cost = Median(group.Select(r => (double?)r.PerPerson));
        var size = Median(group.Select(r => (double?)r.Listing.SquareFeet));
        var baths = Median(group.Select(r => r.Listing.Baths));

        var miles = Median(group.Select(r => r.Commute?.Miles));
        var minutes = Median(group.Select(r => (double?)r.Commute?.Minutes));

        return group.Select(result =>
        {
            var pros = new List<string>();
            var cons = new List<string>();
            var listing = result.Listing;

            // Differences under $25 or 5% aren't worth mentioning.
            if (result.PerPerson is int p && cost is double c && Math.Abs(p - c) >= 25)
                (p < c ? pros : cons).Add($"${Math.Abs(p - c):N0} {(p < c ? "less" : "more")} per person than typical");
            if (listing.SquareFeet is int s && size is double z && Math.Abs(s - z) / z >= 0.05)
                (s > z ? pros : cons).Add($"{Math.Abs(s - z) / z:P0} {(s > z ? "larger" : "smaller")} than typical");
            if (listing.Baths is double b && baths is double m && b != m)
                (b > m ? pros : cons).Add($"{(b > m ? "more" : "fewer")} bathrooms ({b:0.#})");
            // Time says more than distance, so distance is only compared without it.
            if (result.Commute?.Minutes is int t && minutes is double mt && Math.Abs(t - mt) >= 5)
                (t < mt ? pros : cons).Add($"{Math.Abs(t - mt):0} minutes {(t < mt ? "closer to" : "farther from")} {place}");
            else if (minutes is null && result.Commute?.Miles is double d && miles is double md && Math.Abs(d - md) >= 0.5)
                (d < md ? pros : cons).Add($"{Math.Abs(d - md):0.#} miles {(d < md ? "closer to" : "farther from")} {place}");
            // Features are compared too, but only where the group differs: "dogs: yes" on every card says nothing.
            foreach (var feature in Enum.GetValues<Feature>())
            {
                var name = Features.Name(feature);
                var answers = group.Select(r => r.Listing.Has(feature)).Where(a => a != Answer.Unknown).Distinct().Count();
                if (answers < 2) continue;
                if (listing.Has(feature) == Answer.Yes) pros.Add($"has {name}, unlike some");
                else if (listing.Has(feature) == Answer.No) cons.Add($"no {name}, unlike some");
            }
            return new ProsAndCons(result, pros, cons);
        }).ToList();
    }

    private static double? Median(IEnumerable<double?> values)
    {
        var sorted = values.OfType<double>().Order().ToList();
        // A median of one says nothing.
        return sorted.Count < 2 ? null : (sorted[(sorted.Count - 1) / 2] + sorted[sorted.Count / 2]) / 2;
    }
}
