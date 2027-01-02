using System.Security.Claims;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.Mvc.RazorPages;
using Microsoft.EntityFrameworkCore;
using Rentals.Core;
using Rentals.Web.Data;

namespace Rentals.Web.Pages;

/// <summary>
/// Every query goes through the move's id, so nobody sees a move they aren't part of. A roommate who
/// has been invited works on the owner's move.
/// </summary>
public abstract class AppPage(RentalsDb db) : PageModel
{
    protected RentalsDb Db => db;
    /// <summary>The signed-in person.</summary>
    protected string Me => User.FindFirstValue(ClaimTypes.NameIdentifier)!;
    /// <summary>The move they're working on: its owner's id. Set before any handler runs.</summary>
    protected string MoveId { get; private set; } = "";
    public bool IsOwner => MoveId == Me;
    /// <summary>This page's address, for quick actions to come back to. Includes "/rentals".</summary>
    public string Back => Request.PathBase + Request.Path + Request.QueryString;

    public override async Task OnPageHandlerExecutionAsync(PageHandlerExecutingContext context, PageHandlerExecutionDelegate next)
    {
        if (User.Identity?.IsAuthenticated == true) MoveId = await Accounts.MoveIdAsync(db, User);
        await next();
    }

    protected async Task<Move> MoveAsync() =>
        await db.Moves.FindAsync(MoveId) ?? new Move { UserId = MoveId };

    /// <summary>The move, added to the database if it's new, ready to change and save.</summary>
    protected async Task<Move> TrackedMoveAsync()
    {
        var move = await MoveAsync();
        if (db.Entry(move).State == EntityState.Detached) db.Moves.Add(move);
        return move;
    }

    protected Task<List<Listing>> ListingsAsync() =>
        db.Listings.Where(l => l.UserId == MoveId).OrderByDescending(l => l.Id).ToListAsync();

    protected Task<List<Scenario>> ScenariosAsync() =>
        db.Scenarios.Where(s => s.UserId == MoveId).OrderBy(s => s.Id).ToListAsync();

    /// <summary>The main place first.</summary>
    protected Task<List<Place>> PlacesAsync() =>
        db.Places.Where(p => p.UserId == MoveId).OrderBy(p => p.Position).ThenBy(p => p.Id).ToListAsync();

    protected async Task<Listing?> ListingAsync(int id) =>
        await db.Listings.FindAsync(id) is { } found && found.UserId == MoveId ? found : null;

    /// <summary>Everyone's votes on these listings, and who cast them.</summary>
    protected async Task<VoteBook> VotesAsync(IEnumerable<int> listingIds)
    {
        var ids = listingIds.ToList();
        var votes = await db.Votes.Where(v => ids.Contains(v.ListingId)).ToListAsync();
        var members = await db.Members.Where(m => m.MoveId == MoveId).ToListAsync();
        var names = members.Where(m => m.UserId is not null).ToDictionary(m => m.UserId!, m => m.Name);
        return new VoteBook(votes, names, Me, members.Any(m => !m.IsOwner && m.UserId is not null));
    }

    /// <summary>
    /// The move with distances worked out. Travel minutes cost money, so they're asked for only when
    /// they're turned on or a category has a longest commute. Listings passed on aren't looked up.
    /// </summary>
    /// <param name="minutes">False to skip travel times whatever the settings, for pages shown many times in a row.</param>
    protected async Task<MoveData> MoveDataAsync(Maps.Commutes commutes, bool minutes = true)
    {
        var move = await MoveAsync();
        var places = await PlacesAsync();
        var listings = await ListingsAsync();
        var scenarios = await ScenariosAsync();
        minutes = minutes && (move.CommuteTimes || scenarios.Any(s => s.MaxMinutes is not null));
        var (trips, unavailable) = await commutes.ForAsync(places, listings.Where(l => l.Status != Status.Passed).ToList(), minutes);
        return new(move, places, listings, scenarios, trips, unavailable, minutes);
    }

    /// <summary>Back to the page a quick action came from, if it's one of ours.</summary>
    protected Microsoft.AspNetCore.Mvc.IActionResult RedirectBack(string? back, Func<Microsoft.AspNetCore.Mvc.IActionResult> otherwise) =>
        Url.IsLocalUrl(back) ? LocalRedirect(back) : otherwise();

    protected async Task<Listing> SaveListingAsync(Captured captured)
    {
        var listing = ListingText.Read(captured);
        // Saving the same post again returns the one already there, keeping any edits.
        if (listing.Url is not null &&
            await db.Listings.FirstOrDefaultAsync(l => l.UserId == MoveId && l.Url == listing.Url) is { } existing)
            return existing;
        listing.UserId = MoveId;
        db.Listings.Add(listing);
        await db.SaveChangesAsync();
        return listing;
    }
}

/// <summary>Votes on listings, with names to show beside them.</summary>
/// <param name="Shared">A roommate has joined, so votes are worth showing.</param>
public record VoteBook(IReadOnlyList<Vote> Votes, IReadOnlyDictionary<string, string> Names, string Me, bool Shared)
{
    public int Total(int listingId) => Votes.Where(v => v.ListingId == listingId).Sum(v => v.Value);
    public int Mine(int listingId) => Votes.FirstOrDefault(v => v.ListingId == listingId && v.UserId == Me)?.Value ?? 0;

    public IEnumerable<(string Name, int Value)> For(int listingId) =>
        Votes.Where(v => v.ListingId == listingId)
            .Select(v => (v.UserId == Me ? "You" : Names.GetValueOrDefault(v.UserId, "A roommate"), v.Value));

    public static readonly VoteBook Empty = new([], new Dictionary<string, string>(), "", false);
}
