using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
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

/// <summary>A listing card, with what it needs to show votes and quick actions.</summary>
public record CardView(ProsAndCons Item, VoteBook Votes, string Back);

public class IndexModel(RentalsDb db, Commutes commutes) : AppPage(db)
{
    public MoveData Data { get; private set; } = null!;
    public List<ScenarioView> Scenarios { get; private set; } = [];
    public VoteBook Votes { get; private set; } = VoteBook.Empty;
    public Member? Invitation { get; private set; }
    public int PicksMade { get; private set; }
    public string PicksNote => PicksMade switch
    {
        0 => "Quick choices that rank everything and show what matters to you.",
        1 => "1 pick so far. Keep going, or shortlist the winners.",
        _ => $"{PicksMade} picks so far. Keep going, or shortlist the winners.",
    };
    public string? InvitedBy { get; private set; }

    public Move Move => Data.Move;
    public IReadOnlyList<Listing> Listings => Data.Listings;
    public bool MapsConfigured => commutes.Configured;

    /// <summary>Tours from earlier today on, soonest first.</summary>
    public IEnumerable<Listing> ComingUp => Listings
        .Where(l => l.TourAt >= DateTime.UtcNow.AddHours(-14).Date && l.Status != Status.Passed)
        .OrderBy(l => l.TourAt);

    public async Task OnGetAsync()
    {
        Data = await MoveDataAsync(commutes);
        Votes = await VotesAsync(Listings.Select(l => l.Id));
        PicksMade = await Db.Picks.CountAsync(p => p.UserId == MoveId);
        foreach (var scenario in Data.Scenarios)
        {
            var results = Listings.Select(l => Data.Judge(l, scenario)).ToList();
            var open = results.Where(r => r.Verdict != Verdict.Excluded).OrderBy(r => r.Verdict)
                .ThenBy(r => r.PerPerson ?? int.MaxValue).ToList();
            Scenarios.Add(new(scenario, Comparison.Compare(open, Data.MainPlace),
                results.Where(r => r.Verdict == Verdict.Excluded && r.Listing.Status != Status.Passed).ToList()));
        }
        if (IsOwner && await Accounts.Invitation(Db, User) is { } invitation)
        {
            Invitation = invitation;
            InvitedBy = await Db.Members.Where(m => m.MoveId == invitation.MoveId && m.IsOwner)
                .Select(m => m.Name).FirstOrDefaultAsync();
        }
    }

    /// <summary>The switch beside the listings. The same setting is on the Settings page.</summary>
    public async Task<IActionResult> OnPostCommuteTimesAsync(bool on)
    {
        var move = await TrackedMoveAsync();
        move.CommuteTimes = on;
        await Db.SaveChangesAsync();
        return RedirectToPage();
    }
}
