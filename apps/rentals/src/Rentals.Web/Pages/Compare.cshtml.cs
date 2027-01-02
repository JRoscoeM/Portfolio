using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Rentals.Core;
using Rentals.Web.Data;
using Rentals.Web.Maps;

namespace Rentals.Web.Pages;

/// <summary>The shortlist side by side, scored by weights the user sets.</summary>
public class CompareModel(RentalsDb db, Commutes commutes) : AppPage(db)
{
    public MoveData Data { get; private set; } = null!;
    public Scenario? Category { get; private set; }
    public IReadOnlyList<Scored> Board { get; private set; } = [];
    public IReadOnlyList<Remark> Summary { get; private set; } = [];
    public IReadOnlyDictionary<Criterion, int> Weights { get; private set; } = Core.Weights.Defaults;
    /// <summary>Shortlisted, but ruled out by the chosen category.</summary>
    public List<(Listing Listing, IReadOnlyList<string> Reasons)> Unfit { get; private set; } = [];
    public VoteBook Votes { get; private set; } = VoteBook.Empty;
    /// <summary>Weights the "this or that" picks suggest, when they differ from the sliders. Empty otherwise.</summary>
    public IReadOnlyDictionary<Criterion, int> Suggested { get; private set; } = new Dictionary<Criterion, int>();
    public int SuggestedFrom { get; private set; }
    /// <summary>How many options could still be picked between, to point the way when the shortlist is short.</summary>
    public int PickOptions { get; private set; }
    /// <summary>The chart uses minutes only when every listing on it has them.</summary>
    public bool ChartInMinutes => Board.Count > 0 && Board.All(s => s.Contender.Trips.FirstOrDefault()?.Commute.Minutes is not null);

    public async Task<IActionResult> OnGetAsync(int? category)
    {
        Data = await MoveDataAsync(commutes);
        Weights = Core.Weights.Read(Data.Move.Weights);
        var shortlist = Data.Listings.Where(l => Statuses.Shortlisted(l.Status)).OrderBy(l => l.Status).ThenBy(l => l.Id).ToList();
        Votes = await VotesAsync(shortlist.Select(l => l.Id));
        var picks = PickData.Build(Data, await Db.Picks.Where(p => p.UserId == MoveId).ToListAsync());
        PickOptions = picks.Options.Count;

        var contenders = new List<Contender>();
        if (category is int id)
        {
            Category = Data.Scenarios.FirstOrDefault(s => s.Id == id);
            if (Category is null) return NotFound();
            foreach (var listing in shortlist)
            {
                var result = Data.Judge(listing, Category);
                if (result.Verdict == Verdict.Excluded) Unfit.Add((listing, result.Reasons));
                else contenders.Add(Data.Contender(listing, Category, Votes.Total(listing.Id))
                    with { Preference = picks.Preference(new(listing.Id, Category.Id)) });
            }
        }
        else
            foreach (var listing in shortlist)
            {
                // The category your picks favor for it, if you've picked between its options; otherwise the
                // one it fits best, cheapest first.
                var scenario = picks.FavoredCategory(listing) ?? Data.BestFit(listing)?.Scenario;
                contenders.Add(Data.Contender(listing, scenario, Votes.Total(listing.Id))
                    with { Preference = picks.Preference(new(listing.Id, scenario?.Id)) });
            }

        Board = Scoreboard.Score(contenders, Weights);
        Summary = [.. Scoreboard.Summary(Board, Weights),
            .. (Category is null ? picks.SameHomeRemarks(Data.Scenarios).Take(1) : [])];
        if (picks.Learned is { Weights.Count: > 0 } learned && learned.Weights.Any(w => Weights[w.Key] != w.Value))
            (Suggested, SuggestedFrom) = (learned.Weights, learned.Picks);
        return Page();
    }

    /// <summary>Saves the sliders. The page's script sends these as you let go of a slider.</summary>
    public async Task<IActionResult> OnPostWeightsAsync(int? category)
    {
        var move = await TrackedMoveAsync();
        var weights = Core.Weights.Read(move.Weights);
        foreach (var criterion in Enum.GetValues<Criterion>())
            if (int.TryParse(Request.Form[$"w.{criterion}"], out var weight))
                weights[criterion] = weight;
        move.Weights = Core.Weights.Write(weights);
        await Db.SaveChangesAsync();
        return Request.Headers.ContainsKey("X-Weights") ? new NoContentResult() : RedirectToPage(new { category });
    }

    /// <summary>Sets the sliders to what the "this or that" picks suggest. The others are left as they are.</summary>
    public async Task<IActionResult> OnPostUseLearnedAsync(int? category)
    {
        var data = await MoveDataAsync(commutes, minutes: false);
        var picks = PickData.Build(data, await Db.Picks.Where(p => p.UserId == MoveId).ToListAsync());
        if (picks.Learned is { } learned)
        {
            var move = await TrackedMoveAsync();
            var weights = Core.Weights.Read(move.Weights);
            foreach (var (criterion, weight) in learned.Weights) weights[criterion] = weight;
            move.Weights = Core.Weights.Write(weights);
            await Db.SaveChangesAsync();
        }
        return RedirectToPage("/Compare", new { category });
    }

    /// <summary>"best" and "worst" for a row of values, when they differ.</summary>
    public static string[] Marks(IReadOnlyList<double?> values, bool lowerIsBetter)
    {
        var known = values.OfType<double>().ToList();
        if (known.Count < 2 || known.Min() == known.Max()) return values.Select(_ => "").ToArray();
        var (best, worst) = lowerIsBetter ? (known.Min(), known.Max()) : (known.Max(), known.Min());
        return values.Select(v => v == best ? "best" : v == worst && known.Count > 2 ? "worst" : "").ToArray();
    }
}
