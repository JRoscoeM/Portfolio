using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Rentals.Core;
using Rentals.Web.Data;
using Rentals.Web.Maps;

namespace Rentals.Web.Pages;

public class ListingModel(RentalsDb db, Commutes commutes) : AppPage(db)
{
    public Listing Listing { get; private set; } = new();
    public Move Move { get; private set; } = new();
    public IReadOnlyList<Trip> Trips { get; private set; } = [];
    public bool MapsUnavailable { get; private set; }
    /// <summary>How it does in each category, for the cost table.</summary>
    public List<(Scenario Scenario, Result Result)> Fits { get; private set; } = [];
    public VoteBook Votes { get; private set; } = VoteBook.Empty;

    private async Task<bool> LoadAsync(int id)
    {
        if (await ListingAsync(id) is not { } found) return false;
        Listing = found;
        return true;
    }

    public async Task<IActionResult> OnGetAsync(int id)
    {
        if (!await LoadAsync(id)) return NotFound();
        await LoadViewAsync();
        return Page();
    }

    private async Task LoadViewAsync()
    {
        Move = await MoveAsync();
        var places = await PlacesAsync();
        var scenarios = await ScenariosAsync();
        var minutes = Move.CommuteTimes || scenarios.Any(s => s.MaxMinutes is not null);
        var (trips, unavailable) = await commutes.ForAsync(places, [Listing], minutes);
        Trips = trips.GetValueOrDefault(Listing.Id) ?? [];
        MapsUnavailable = unavailable;
        var main = places.FirstOrDefault()?.Label ?? "work";
        Fits = scenarios.Select(s => (s, Matching.Judge(Listing, Move, s, trips: Trips, place: main))).ToList();
        Votes = await VotesAsync([Listing.Id]);
    }

    public async Task<IActionResult> OnPostAsync(int id)
    {
        if (!await LoadAsync(id)) return NotFound();
        var address = Listing.Address;
        // Only these fields can be changed from the form.
        await TryUpdateModelAsync(Listing, "Listing",
            l => l.Title, l => l.Url, l => l.ImageUrl, l => l.Address, l => l.Rent, l => l.Beds, l => l.Baths,
            l => l.SquareFeet, l => l.Dogs, l => l.Cats, l => l.Parking, l => l.Laundry,
            l => l.MonthlyFees, l => l.ParkingFee, l => l.PetRent, l => l.UtilitiesIncluded, l => l.Deposit,
            l => l.ApplicationFee, l => l.AvailableOn, l => l.LeaseMonths);
        if (!ModelState.IsValid)
        {
            // The form shows what was typed; the listing itself goes back to what's saved, because
            // looking up distances below saves changes.
            await Db.Entry(Listing).ReloadAsync();
            await LoadViewAsync();
            return Page();
        }
        Listing.Title = string.IsNullOrWhiteSpace(Listing.Title) ? "Listing" : Listing.Title.Trim();
        Listing.Address = (Listing.Address ?? "").Trim();
        Listing.Url = ListingText.WebUrl(Listing.Url);
        Listing.ImageUrl = ListingText.WebUrl(Listing.ImageUrl);
        if (Listing.Address != address)
            (Listing.Latitude, Listing.Longitude, Listing.LocatedUtc) = (null, null, null);
        await Db.SaveChangesAsync();
        return RedirectToPage("/Listing", new { id });
    }

    /// <summary>Where it is in the search, when the tour is, and notes.</summary>
    public async Task<IActionResult> OnPostProgressAsync(int id, Status status, DateTime? tourAt, string? notes)
    {
        if (!await LoadAsync(id)) return NotFound();
        // Booking a tour moves it along, unless it's already further on.
        if (tourAt is not null && Listing.TourAt is null && status < Status.TourBooked) status = Status.TourBooked;
        SetStatus(Listing, status);
        Listing.TourAt = tourAt;
        Listing.Notes = Clip(notes, 4000);
        await Db.SaveChangesAsync();
        return RedirectToPage("/Listing", new { id });
    }

    /// <summary>A quick change from a card or the progress page.</summary>
    public async Task<IActionResult> OnPostStatusAsync(int id, Status status, string? back)
    {
        if (!await LoadAsync(id)) return NotFound();
        SetStatus(Listing, status);
        await Db.SaveChangesAsync();
        return RedirectBack(back, () => RedirectToPage("/Listing", new { id }));
    }

    /// <summary>+1, -1, or 0 to take a vote back.</summary>
    public async Task<IActionResult> OnPostVoteAsync(int id, int value, string? back)
    {
        if (!await LoadAsync(id)) return NotFound();
        var vote = await Db.Votes.FirstOrDefaultAsync(v => v.ListingId == id && v.UserId == Me);
        if (value == 0 && vote is not null) Db.Votes.Remove(vote);
        else if (value != 0)
        {
            vote ??= Db.Votes.Add(new Vote { ListingId = id, UserId = Me }).Entity;
            vote.Value = Math.Sign(value);
        }
        await Db.SaveChangesAsync();
        return RedirectBack(back, () => RedirectToPage("/Listing", new { id }));
    }

    public async Task<IActionResult> OnPostRemoveAsync(int id)
    {
        if (!await LoadAsync(id)) return NotFound();
        Db.Listings.Remove(Listing);
        await Db.SaveChangesAsync();
        return RedirectToPage("/Index");
    }

    internal static void SetStatus(Listing listing, Status status)
    {
        if (!Enum.IsDefined(status) || status == listing.Status) return;
        listing.Status = status;
        listing.StatusUtc = DateTime.UtcNow;
    }

    internal static string Clip(string? text, int most)
    {
        var trimmed = (text ?? "").Trim();
        return trimmed.Length > most ? trimmed[..most] : trimmed;
    }
}
