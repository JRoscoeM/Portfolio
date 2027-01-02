using System.Security.Claims;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Rentals.Core;
using Rentals.Web.Data;
using Rentals.Web.Maps;

namespace Rentals.Web.Pages;

/// <summary>A row of the places form. A row left blank, or ticked to remove, is deleted.</summary>
public record PlaceInput(int Id, string? Label, string? Address, TravelMode Mode, int Importance, bool Remove);

/// <summary>What applies to the whole move: deal breakers, costs, places, the tour checklist, and who shares it.</summary>
public class SettingsModel(RentalsDb db, Commutes commutes, IConfiguration config) : AppPage(db)
{
    public const int MostPlaces = 6;
    public const int MostRoommates = 6;

    public Move Move { get; private set; } = new();
    public List<Place> Places { get; private set; } = [];
    public List<Member> Members { get; private set; } = [];
    public Member? Invitation { get; private set; }
    public string? OwnerName { get; private set; }
    public string? Problem { get; private set; }
    public bool MapsConfigured => commutes.Configured;

    public async Task OnGetAsync() => await LoadAsync();

    private async Task LoadAsync()
    {
        Move = await MoveAsync();
        Places = await PlacesAsync();
        Members = await Db.Members.Where(m => m.MoveId == MoveId).OrderBy(m => m.Id).ToListAsync();
        OwnerName = Members.FirstOrDefault(m => m.IsOwner)?.Name;
        if (IsOwner) Invitation = await Accounts.Invitation(Db, User);
    }

    public async Task<IActionResult> OnPostAsync(bool dogs, bool cats, bool parking, bool laundry,
        int utilities, bool commuteTimes, string? checklist, List<PlaceInput>? places)
    {
        var move = await TrackedMoveAsync();
        (move.NeedsDogs, move.NeedsCats, move.NeedsParking, move.NeedsLaundry) = (dogs, cats, parking, laundry);
        move.Utilities = Math.Clamp(utilities, 0, 10_000);
        move.CommuteTimes = commuteTimes;
        move.Checklist = ListingModel.Clip(checklist, 3000);

        var existing = await PlacesAsync();
        var position = 0;
        foreach (var input in places ?? [])
        {
            var label = ListingModel.Clip(input.Label, 40);
            var address = ListingModel.Clip(input.Address, 300);
            var place = existing.FirstOrDefault(p => p.Id == input.Id && input.Id != 0);
            if (input.Remove || (label.Length == 0 && address.Length == 0))
            {
                if (place is not null) Db.Places.Remove(place);
                continue;
            }
            if (place is null)
            {
                if (existing.Count(p => Db.Entry(p).State != EntityState.Deleted) >= MostPlaces) continue;
                place = new Place { UserId = MoveId };
                Db.Places.Add(place);
                existing.Add(place);
            }
            if (address != place.Address)
                (place.Address, place.Latitude, place.Longitude, place.LocatedUtc) = (address, null, null, null);
            place.Label = label.Length > 0 ? label : position == 0 ? "Work" : $"Place {position + 1}";
            place.Mode = Enum.IsDefined(input.Mode) ? input.Mode : TravelMode.Drive;
            place.Importance = Math.Clamp(input.Importance, 0, 10);
            place.Position = position++;
        }
        await Db.SaveChangesAsync();
        return RedirectToPage("/Index");
    }

    /// <summary>Lets a roommate sign in and work on this move. Only the owner can invite.</summary>
    public async Task<IActionResult> OnPostInviteAsync(string? email)
    {
        if (!IsOwner) return StatusCode(StatusCodes.Status403Forbidden);
        var address = Accounts.Normalize(email);
        var mine = Accounts.Normalize(User.FindFirstValue(ClaimTypes.Email));
        await LoadAsync();
        // Someone let in only because they were invited can't let others in.
        if (!Accounts.Allowed(mine, config["AllowedEmails"]))
            Problem = "Only the people this site was set up for can invite others.";
        else if (address.Length is < 3 or > 254 || !address.Contains('@') || address.Contains(' '))
            Problem = "That doesn't look like an email address.";
        else if (address == mine)
            Problem = "That's your own address.";
        else if (Members.Any(m => m.Email == address))
            Problem = "They're already invited.";
        else if (Members.Count(m => !m.IsOwner) >= MostRoommates)
            Problem = $"A move can be shared with up to {MostRoommates} people.";
        if (Problem is not null) return Page();

        if (!Members.Any(m => m.IsOwner))
            Db.Members.Add(new Member { MoveId = MoveId, UserId = Me, Email = mine, Name = Accounts.Name(User, mine), IsOwner = true });
        Db.Members.Add(new Member { MoveId = MoveId, Email = address, Name = address.Split('@')[0] });
        await Db.SaveChangesAsync();
        return RedirectToPage(null, null, "sharing");
    }

    /// <summary>The owner takes someone off the move, with their votes.</summary>
    public async Task<IActionResult> OnPostRemoveMemberAsync(int id)
    {
        if (!IsOwner) return StatusCode(StatusCodes.Status403Forbidden);
        if (await Db.Members.FirstOrDefaultAsync(m => m.Id == id && m.MoveId == MoveId && !m.IsOwner) is { } member)
            await RemoveAsync(member);
        return RedirectToPage(null, null, "sharing");
    }

    /// <summary>A roommate goes back to their own move.</summary>
    public async Task<IActionResult> OnPostLeaveAsync()
    {
        if (await Db.Members.FirstOrDefaultAsync(m => m.UserId == Me && !m.IsOwner) is { } member)
            await RemoveAsync(member);
        return RedirectToPage("/Index");
    }

    public async Task<IActionResult> OnPostJoinAsync()
    {
        if (IsOwner && await Accounts.Invitation(Db, User) is { } invitation
            && await Accounts.JoinAsync(Db, User, invitation) is null)
        {
            await LoadAsync();
            Problem = "Roommates have already joined your move. Remove them first, or ask to be invited to theirs without them.";
            return Page();
        }
        return RedirectToPage("/Index");
    }

    private async Task RemoveAsync(Member member)
    {
        if (member.UserId is { } gone)
        {
            var listings = Db.Listings.Where(l => l.UserId == member.MoveId).Select(l => l.Id);
            await Db.Votes.Where(v => v.UserId == gone && listings.Contains(v.ListingId)).ExecuteDeleteAsync();
        }
        Db.Members.Remove(member);
        await Db.SaveChangesAsync();
    }
}
