using Microsoft.AspNetCore.Mvc;
using Rentals.Core;
using Rentals.Web.Data;

namespace Rentals.Web.Pages;

public class ListingModel(RentalsDb db) : AppPage(db)
{
    public Listing Listing { get; private set; } = new();

    private async Task<bool> LoadAsync(int id)
    {
        if (await Db.Listings.FindAsync(id) is not { } found || found.UserId != UserId) return false;
        Listing = found;
        return true;
    }

    public async Task<IActionResult> OnGetAsync(int id) => await LoadAsync(id) ? Page() : NotFound();

    public async Task<IActionResult> OnPostAsync(int id)
    {
        if (!await LoadAsync(id)) return NotFound();
        var address = Listing.Address;
        // Only these fields can be changed from the form.
        await TryUpdateModelAsync(Listing, "Listing",
            l => l.Title, l => l.Url, l => l.Address, l => l.Rent, l => l.Beds, l => l.Baths,
            l => l.SquareFeet, l => l.Dogs, l => l.Cats, l => l.Parking, l => l.Laundry);
        if (!ModelState.IsValid) return Page();
        Listing.Title = string.IsNullOrWhiteSpace(Listing.Title) ? "Listing" : Listing.Title;
        Listing.Address ??= "";
        Listing.Url = ListingText.WebUrl(Listing.Url);
        if (Listing.Address != address)
            (Listing.Latitude, Listing.Longitude, Listing.LocatedUtc) = (null, null, null);
        await Db.SaveChangesAsync();
        return RedirectToPage("/Index");
    }

    public async Task<IActionResult> OnPostRemoveAsync(int id)
    {
        if (!await LoadAsync(id)) return NotFound();
        Db.Listings.Remove(Listing);
        await Db.SaveChangesAsync();
        return RedirectToPage("/Index");
    }
}
