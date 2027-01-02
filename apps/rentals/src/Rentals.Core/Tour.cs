using System.Text.Json;

namespace Rentals.Core;

/// <summary>The checklist used while touring a home, and what was noted on each item.</summary>
public static class Tour
{
    public static readonly string[] DefaultItems =
    [
        "Water pressure and hot water",
        "Cell signal",
        "Noise from street and neighbors",
        "Natural light",
        "Heating and air conditioning",
        "Appliances work",
        "Storage and closets",
        "Smells, damp or pests",
        "Windows and locks",
        "Neighborhood at this hour",
    ];

    public static readonly string[] Ratings = ["good", "ok", "bad"];

    public static IReadOnlyList<string> Items(Move move)
    {
        var custom = move.Checklist.Split('\n', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries)
            .Select(item => item.Length > 80 ? item[..80] : item).Distinct().Take(30).ToList();
        return custom.Count > 0 ? custom : DefaultItems;
    }

    public static Dictionary<string, string> Answers(Listing listing)
    {
        if (string.IsNullOrWhiteSpace(listing.TourAnswers)) return [];
        try { return JsonSerializer.Deserialize<Dictionary<string, string>>(listing.TourAnswers) ?? []; }
        catch (JsonException) { return []; }
    }

    /// <summary>Keeps only known ratings for items on the list.</summary>
    public static string Save(IReadOnlyDictionary<string, string?> answers, IReadOnlyList<string> items) =>
        JsonSerializer.Serialize(items
            .Where(item => answers.TryGetValue(item, out var rating) && Ratings.Contains(rating))
            .ToDictionary(item => item, item => answers[item]!));

    /// <summary>0 (all bad) to 1 (all good) over the items answered; null before the tour.</summary>
    public static double? Score(Listing listing)
    {
        var values = Answers(listing).Values.Select(rating => rating switch { "good" => 1.0, "ok" => 0.5, "bad" => 0.0, _ => -1 })
            .Where(v => v >= 0).ToList();
        return values.Count == 0 ? null : values.Average();
    }
}
