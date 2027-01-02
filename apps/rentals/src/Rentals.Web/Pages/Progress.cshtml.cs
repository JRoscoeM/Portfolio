using Rentals.Core;
using Rentals.Web.Data;

namespace Rentals.Web.Pages;

/// <summary>Where each shortlisted listing is: contacted, tour booked, toured, applied, signed.</summary>
public class ProgressModel(RentalsDb db) : AppPage(db)
{
    public List<Listing> Listings { get; private set; } = [];
    public Move Move { get; private set; } = new();

    public async Task OnGetAsync()
    {
        Move = await MoveAsync();
        Listings = await ListingsAsync();
    }

    public IEnumerable<Listing> In(Status status) => Listings.Where(l => l.Status == status)
        .OrderBy(l => l.TourAt ?? DateTime.MaxValue).ThenByDescending(l => l.StatusUtc);

    /// <summary>Tours from earlier today on, soonest first.</summary>
    public IEnumerable<Listing> Tours => Listings
        .Where(l => l.TourAt >= DateTime.UtcNow.AddHours(-14).Date && l.Status != Status.Passed)
        .OrderBy(l => l.TourAt);
}
