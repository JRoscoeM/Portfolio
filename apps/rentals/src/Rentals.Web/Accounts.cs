using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Rentals.Core;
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

    /// <summary>Someone invited to a move may sign in even when they aren't on the allow list.</summary>
    public static async Task<bool> AllowedAsync(RentalsDb db, string? email, string? allowed)
    {
        if (Allowed(email, allowed)) return true;
        var address = Normalize(email);
        return address.Length > 0 && await db.Members.AnyAsync(m => m.Email == address && !m.IsOwner);
    }

    public static string Normalize(string? email) => (email ?? "").Trim().ToLowerInvariant();

    /// <summary>
    /// The move this person works on: one they've been invited to, or else their own. An invitation
    /// is linked to their account the first time they arrive with the invited address.
    /// </summary>
    public static async Task<string> MoveIdAsync(RentalsDb db, ClaimsPrincipal user)
    {
        var me = user.FindFirstValue(ClaimTypes.NameIdentifier)!;
        var joined = await db.Members.FirstOrDefaultAsync(m => m.UserId == me && !m.IsOwner);
        if (joined is not null) return joined.MoveId;

        // Someone who has already started their own move is asked first (see Invitation), so an
        // invitation never hides their own listings without their say.
        if (await Invitation(db, user) is not { } invited || await HasOwnMoveAsync(db, me)) return me;
        return await JoinAsync(db, user, invited) ?? me;
    }

    /// <summary>
    /// Someone whose own move has roommates can't join another: the roommates would be left on a move
    /// nobody owns. This also stops two people from each joining the other's move.
    /// </summary>
    public static Task<bool> HasRoommatesAsync(RentalsDb db, string me) =>
        db.Members.AnyAsync(m => m.MoveId == me && !m.IsOwner && m.UserId != null);

    /// <summary>An invitation to someone else's move waiting for this person, if any.</summary>
    public static async Task<Member?> Invitation(RentalsDb db, ClaimsPrincipal user)
    {
        var me = user.FindFirstValue(ClaimTypes.NameIdentifier)!;
        var email = Normalize(user.FindFirstValue(ClaimTypes.Email));
        // The oldest, so the notice and the Join button always mean the same one.
        return email.Length == 0 ? null
            : await db.Members.Where(m => m.Email == email && m.UserId == null && !m.IsOwner && m.MoveId != me)
                .OrderBy(m => m.Id).FirstOrDefaultAsync();
    }

    /// <returns>The move joined, or null when this person can't join right now.</returns>
    public static async Task<string?> JoinAsync(RentalsDb db, ClaimsPrincipal user, Member invitation)
    {
        var me = user.FindFirstValue(ClaimTypes.NameIdentifier)!;
        if (await HasRoommatesAsync(db, me)) return null;
        invitation.UserId = me;
        invitation.Name = Name(user, invitation.Email);
        // Invitations they sent to their own move would lead nowhere now.
        await db.Members.Where(m => m.MoveId == me && m.UserId == null && !m.IsOwner).ExecuteDeleteAsync();
        await db.SaveChangesAsync();
        return invitation.MoveId;
    }

    /// <summary>Anything saved at all: settings, places, listings, categories or roommates.</summary>
    private static async Task<bool> HasOwnMoveAsync(RentalsDb db, string me) =>
        await db.Moves.AnyAsync(m => m.UserId == me) || await db.Places.AnyAsync(p => p.UserId == me)
        || await db.Listings.AnyAsync(l => l.UserId == me) || await db.Scenarios.AnyAsync(s => s.UserId == me)
        || await db.Members.AnyAsync(m => m.MoveId == me);

    public static string Name(ClaimsPrincipal user, string email) =>
        user.FindFirstValue(ClaimTypes.GivenName) ?? user.FindFirstValue(ClaimTypes.Name) ?? email.Split('@')[0];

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
        await db.Places.Where(p => p.UserId == LocalDeveloper).ExecuteUpdateAsync(s => s.SetProperty(p => p.UserId, id));
        await db.Moves.Where(m => m.UserId == LocalDeveloper).ExecuteUpdateAsync(s => s.SetProperty(m => m.UserId, id));
    }
}
