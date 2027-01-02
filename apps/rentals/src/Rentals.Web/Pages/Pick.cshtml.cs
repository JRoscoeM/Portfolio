using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Rentals.Core;
using Rentals.Web.Data;
using Rentals.Web.Maps;

namespace Rentals.Web.Pages;

/// <summary>
/// "This or that": two options side by side, pick one. The picks rank the options for narrowing down,
/// and say what matters, which the compare page offers as weights.
/// </summary>
public class PickModel(RentalsDb db, Commutes commutes) : AppPage(db)
{
    /// <summary>How many a "shortlist the top" press adds.</summary>
    public const int Top = 5;

    public MoveData Data { get; private set; } = null!;
    public PickData Picks { get; private set; } = null!;
    public Scenario? Category { get; private set; }
    public OptionView? A { get; private set; }
    public OptionView? B { get; private set; }
    /// <summary>Distances for the two shown, with travel minutes when they're turned on.</summary>
    public IReadOnlyDictionary<int, List<Trip>> PairTrips { get; private set; } = new Dictionary<int, List<Trip>>();
    public Pick? MyLast { get; private set; }
    /// <summary>Who has picked, by name, you first.</summary>
    public IReadOnlyList<string> Choosers { get; private set; } = [];
    public int Options => Picks.Options.Count(o => Category is null || o.Key.ScenarioId == Category.Id);

    /// <summary>" by you and Sam", or nothing before anyone has picked.</summary>
    public string ByWhom => Choosers.Count switch
    {
        0 => "",
        1 => $" by {Choosers[0]}",
        _ => $" by {string.Join(", ", Choosers.SkipLast(1))} and {Choosers[^1]}",
    };

    /// <summary>How far along the picking is.</summary>
    public string Progress(int unsettled)
    {
        var made = Picks.Picks.Count;
        var sofar = made == 0 ? "Your first pick." : $"{made} {(made == 1 ? "pick" : "picks")} so far{ByWhom}.";
        var settling = unsettled == 0 ? "The ranking has settled; more picks sharpen it."
            : unsettled == 1 ? "1 option needs a few more picks before the ranking settles."
            : $"{unsettled} options need a few more picks before the ranking settles.";
        return $"{sofar} {settling}";
    }

    public async Task<IActionResult> OnGetAsync(int? category, string? after)
    {
        // This page is shown once per pick, so travel times are asked for only for the two shown.
        Data = await MoveDataAsync(commutes, minutes: false);
        if (category is int id && (Category = Data.Scenarios.FirstOrDefault(s => s.Id == id)) is null) return NotFound();
        var picks = await Db.Picks.Where(p => p.UserId == MoveId).OrderBy(p => p.Id).ToListAsync();
        Picks = PickData.Build(Data, picks);
        MyLast = Picks.Picks.Where(p => p.ChooserId == Me).MaxBy(p => p.Id);

        var members = await Db.Members.Where(m => m.MoveId == MoveId && m.UserId != null).ToListAsync();
        Choosers = Picks.Picks.Select(p => p.ChooserId).Distinct().OrderBy(c => c != Me)
            .Select(c => c == Me ? "you" : members.FirstOrDefault(m => m.UserId == c)?.Name ?? "a roommate").ToList();

        var keys = Picks.Options.Where(o => Category is null || o.Key.ScenarioId == Category.Id).Select(o => o.Key).ToList();
        var avoid = after?.Split('|') is [var x, var y] && OptionKey.Parse(x) is OptionKey ax && OptionKey.Parse(y) is OptionKey ay
            ? (ax, ay) : ((OptionKey, OptionKey)?)null;
        if (Ranking.NextPair(keys, Picks.Picks, Picks.Strengths, Random.Shared, avoid, Picks.People) is var (a, b))
        {
            (A, B) = (Picks.ByKey[a], Picks.ByKey[b]);
            var move = Data.Move;
            var minutes = move.CommuteTimes || Data.Scenarios.Any(s => s.MaxMinutes is not null);
            var listings = new[] { A.Listing, B.Listing }.DistinctBy(l => l.Id).ToList();
            (PairTrips, _) = await commutes.ForAsync(Data.Places, listings, minutes);
        }
        return Page();
    }

    /// <param name="choice">"a" or "b" for the one preferred, "tie" when too close to call, "skip" to see another pair.</param>
    public async Task<IActionResult> OnPostAsync(string? a, string? b, string? choice, int? category)
    {
        if (OptionKey.Parse(a) is not OptionKey first || OptionKey.Parse(b) is not OptionKey second || first == second)
            return BadRequest();
        if (!await BelongsAsync(first) || !await BelongsAsync(second)) return NotFound();
        if (choice is "a" or "b" or "tie")
        {
            var (winner, loser) = choice == "b" ? (second, first) : (first, second);
            Db.Picks.Add(new Pick
            {
                UserId = MoveId, ChooserId = Me, Tie = choice == "tie",
                WinnerId = winner.ListingId, WinnerScenarioId = winner.ScenarioId,
                LoserId = loser.ListingId, LoserScenarioId = loser.ScenarioId,
            });
            await Db.SaveChangesAsync();
        }
        return RedirectToPage(new { category, after = $"{first}|{second}" });
    }

    /// <summary>Takes back your own last pick.</summary>
    public async Task<IActionResult> OnPostUndoAsync(int? category)
    {
        if (await Db.Picks.Where(p => p.UserId == MoveId && p.ChooserId == Me).OrderByDescending(p => p.Id).FirstOrDefaultAsync() is { } last)
        {
            Db.Picks.Remove(last);
            await Db.SaveChangesAsync();
        }
        return RedirectToPage(new { category });
    }

    /// <summary>Shortlists the listings behind the best-ranked options. Nothing further along is moved back.</summary>
    public async Task<IActionResult> OnPostShortlistTopAsync(int? category)
    {
        var data = await MoveDataAsync(commutes, minutes: false);
        var picks = PickData.Build(data, await Db.Picks.Where(p => p.UserId == MoveId).ToListAsync());
        foreach (var listing in picks.Ranked(category).Select(o => o.Listing).DistinctBy(l => l.Id).Take(Top)
                     .Where(l => l.Status == Status.New))
            ListingModel.SetStatus(listing, Status.Shortlisted);
        await Db.SaveChangesAsync();
        return RedirectToPage(new { category });
    }

    /// <summary>Passes on listings that never win. They can be brought back from the listing's page.</summary>
    public async Task<IActionResult> OnPostPassAsync(int? category)
    {
        var data = await MoveDataAsync(commutes, minutes: false);
        var picks = PickData.Build(data, await Db.Picks.Where(p => p.UserId == MoveId).ToListAsync());
        foreach (var listing in picks.NeverWins()) ListingModel.SetStatus(listing, Status.Passed);
        await Db.SaveChangesAsync();
        return RedirectToPage(new { category });
    }

    private async Task<bool> BelongsAsync(OptionKey key) =>
        await Db.Listings.AnyAsync(l => l.Id == key.ListingId && l.UserId == MoveId)
        && (key.ScenarioId is not int s || await Db.Scenarios.AnyAsync(x => x.Id == s && x.UserId == MoveId));
}
