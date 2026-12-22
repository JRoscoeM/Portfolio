using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Rentals.Web.Data;

namespace Rentals.Web;

public static class Accounts
{
    public const string LocalDeveloper = "local-developer";

    /// <summary>With "AllowedEmails" set, only those Google accounts may sign in.</summary>
    public static bool Allowed(string? email, string? allowed)
    {
        var list = (allowed ?? "").Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        return list.Length == 0 || (email is not null && list.Contains(email, StringComparer.OrdinalIgnoreCase));
    }

    /// <summary>
    /// What was saved as the stand-in user before Google sign-in was set up moves to the first
    /// account that signs in. Development only.
    /// </summary>
    public static async Task AdoptLocalDataAsync(RentalsDb db, ClaimsPrincipal user)
    {
        var id = user.FindFirstValue(ClaimTypes.NameIdentifier)!;
        if (await db.Listings.AnyAsync(l => l.UserId == id) || await db.Scenarios.AnyAsync(s => s.UserId == id)
            || await db.Moves.AnyAsync(m => m.UserId == id))
            return;
        await db.Listings.Where(l => l.UserId == LocalDeveloper).ExecuteUpdateAsync(s => s.SetProperty(l => l.UserId, id));
        await db.Scenarios.Where(x => x.UserId == LocalDeveloper).ExecuteUpdateAsync(s => s.SetProperty(x => x.UserId, id));
        await db.Moves.Where(m => m.UserId == LocalDeveloper).ExecuteUpdateAsync(s => s.SetProperty(m => m.UserId, id));
    }
}
