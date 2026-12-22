using System.Security.Claims;
using Microsoft.AspNetCore.Mvc.RazorPages;
using Microsoft.EntityFrameworkCore;
using Rentals.Core;
using Rentals.Web.Data;

namespace Rentals.Web.Pages;

/// <summary>Every query goes through the signed-in user's id, so nobody sees another's move.</summary>
public abstract class AppPage(RentalsDb db) : PageModel
{
    protected RentalsDb Db => db;
    protected string UserId => User.FindFirstValue(ClaimTypes.NameIdentifier)!;

    protected async Task<Move> MoveAsync() =>
        await db.Moves.FindAsync(UserId) ?? new Move { UserId = UserId };

    protected Task<List<Listing>> ListingsAsync() =>
        db.Listings.Where(l => l.UserId == UserId).OrderByDescending(l => l.Id).ToListAsync();

    protected Task<List<Scenario>> ScenariosAsync() =>
        db.Scenarios.Where(s => s.UserId == UserId).OrderBy(s => s.Id).ToListAsync();

    protected async Task<Listing> SaveListingAsync(Captured captured)
    {
        var listing = ListingText.Read(captured);
        // Saving the same post again returns the one already there, keeping any edits.
        if (listing.Url is not null &&
            await db.Listings.FirstOrDefaultAsync(l => l.UserId == UserId && l.Url == listing.Url) is { } existing)
            return existing;
        listing.UserId = UserId;
        db.Listings.Add(listing);
        await db.SaveChangesAsync();
        return listing;
    }
}
