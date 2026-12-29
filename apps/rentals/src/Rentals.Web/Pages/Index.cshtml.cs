using Microsoft.AspNetCore.Mvc;
using Rentals.Core;
using Rentals.Web.Data;
using Rentals.Web.Maps;

namespace Rentals.Web.Pages;

public record ScenarioView(Scenario Scenario, IReadOnlyList<ProsAndCons> Matches, IReadOnlyList<Result> Excluded)
{
    /// <summary>One line of the category-against-category table.</summary>
    public int Confirmed => Matches.Count(m => m.Result.Verdict == Verdict.Match);
    public int? Cheapest => Matches.Min(m => m.Result.PerPerson);
    public int? Largest => Matches.Max(m => m.Result.Listing.SquareFeet);
    public double? Closest => Matches.Min(m => m.Result.Commute?.Miles);
    public int? Quickest => Matches.Min(m => m.Result.Commute?.Minutes);
}

public record Finalist(string Scenario, ProsAndCons Item);

public class IndexModel(RentalsDb db, Commutes commutes) : AppPage(db)
{
    public Move Move { get; private set; } = new();
    public List<Listing> Listings { get; private set; } = [];
    public List<ScenarioView> Scenarios { get; private set; } = [];
    public List<Finalist> Finalists { get; private set; } = [];

    public bool MapsConfigured => commutes.Configured;
    public bool ShowingMinutes { get; private set; }
    public string? MapsProblem { get; private set; }

    public async Task OnGetAsync(bool times = false)
    {
        Move = await MoveAsync();
        Listings = await ListingsAsync();
        var finalists = new List<(string Scenario, Result Result)>();
        var scenarios = await ScenariosAsync();
        // Routes cost money, so they're asked for only when a category needs them or you do.
        ShowingMinutes = times || scenarios.Any(s => s.MaxMinutes is not null);
        var (distances, problem) = await commutes.ForAsync(Move, Listings, ShowingMinutes);
        MapsProblem = problem;
        foreach (var scenario in scenarios)
        {
            var results = Listings.Select(l => Matching.Judge(l, Move, scenario, distances.GetValueOrDefault(l.Id))).ToList();
            var open = results.Where(r => r.Verdict != Verdict.Excluded).OrderBy(r => r.Verdict)
                .ThenBy(r => r.PerPerson ?? int.MaxValue).ToList();
            Scenarios.Add(new(scenario, Comparison.Compare(open),
                results.Where(r => r.Verdict == Verdict.Excluded).ToList()));
            finalists.AddRange(Comparison.Best(results).Select(r => (scenario.Name, r)));
        }
        if (Scenarios.Count > 1)
            Finalists = Comparison.Compare(finalists.Select(f => f.Result).ToList())
                .Select((item, i) => new Finalist(finalists[i].Scenario, item)).ToList();
    }

    public async Task<IActionResult> OnPostDealBreakersAsync(bool dogs, bool cats, bool parking, bool laundry,
        int utilities, string? workAddress, TravelMode travelMode)
    {
        var move = await MoveAsync();
        if (Db.Entry(move).State == Microsoft.EntityFrameworkCore.EntityState.Detached) Db.Moves.Add(move);
        (move.NeedsDogs, move.NeedsCats, move.NeedsParking, move.NeedsLaundry) = (dogs, cats, parking, laundry);
        move.Utilities = Math.Clamp(utilities, 0, 10_000);
        move.TravelMode = travelMode;
        var work = (workAddress ?? "").Trim();
        work = work[..Math.Min(work.Length, 300)];
        if (work != move.WorkAddress)
            (move.WorkAddress, move.WorkLatitude, move.WorkLongitude, move.WorkLocatedUtc) = (work, null, null, null);
        await Db.SaveChangesAsync();
        return RedirectToPage();
    }
}
