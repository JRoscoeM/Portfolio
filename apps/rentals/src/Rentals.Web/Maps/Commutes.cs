using Rentals.Core;
using Rentals.Web.Data;

namespace Rentals.Web.Maps;

/// <summary>Finds where things are, within Google's rules and without paying for the same answer twice.</summary>
public class Commutes(RentalsDb db, IMaps maps)
{
    /// <summary>Google allows its coordinates to be kept this long.</summary>
    private static readonly TimeSpan Keep = TimeSpan.FromDays(30);
    private const int LookupsPerPage = 10;
    private const int RoutesPerPage = 100;

    public bool Configured => maps.Configured;

    /// <returns>Distances by listing id, and a message if Google couldn't be asked.</returns>
    public async Task<(Dictionary<int, Commute> ByListing, string? Problem)> ForAsync(
        Move move, IReadOnlyList<Listing> listings, bool withMinutes)
    {
        var commutes = new Dictionary<int, Commute>();
        string? problem = null;
        Forget(move, listings);
        try
        {
            if (maps.Configured) await LocateAsync(move, listings);
        }
        catch (MapsUnavailable error) { problem = error.Message; }
        await db.SaveChangesAsync();

        if (move.WorkLatitude is not double workLat || move.WorkLongitude is not double workLng)
            return (commutes, problem);
        var placed = listings.Where(l => l.Latitude is not null && l.Longitude is not null).ToList();
        foreach (var listing in placed)
            commutes[listing.Id] = new(Distance.Miles(listing.Latitude!.Value, listing.Longitude!.Value, workLat, workLng), null);

        // Travel times are asked for when needed and never stored.
        if (withMinutes && maps.Configured && placed.Count > 0 && problem is null)
        {
            var asked = placed.Take(RoutesPerPage).ToList();
            try
            {
                var minutes = await maps.MinutesAsync(
                    asked.Select(l => (l.Latitude!.Value, l.Longitude!.Value)).ToList(), (workLat, workLng), move.TravelMode);
                for (var i = 0; i < asked.Count; i++)
                    commutes[asked[i].Id] = commutes[asked[i].Id] with { Minutes = minutes[i] };
            }
            catch (MapsUnavailable error) { problem = error.Message; }
        }
        return (commutes, problem);
    }

    private static void Forget(Move move, IReadOnlyList<Listing> listings)
    {
        var cutoff = DateTime.UtcNow - Keep;
        if (move.WorkLocatedUtc < cutoff)
            (move.WorkLatitude, move.WorkLongitude, move.WorkLocatedUtc) = (null, null, null);
        foreach (var listing in listings.Where(l => l.LocatedUtc < cutoff))
            (listing.Latitude, listing.Longitude, listing.LocatedUtc) = (null, null, null);
    }

    private async Task LocateAsync(Move move, IReadOnlyList<Listing> listings)
    {
        // A time with no coordinates means Google couldn't place it: don't ask again until it expires.
        if (move.WorkAddress.Length > 0 && move.WorkLatitude is null && move.WorkLocatedUtc is null)
        {
            var found = await maps.LocateAsync(move.WorkAddress);
            (move.WorkLatitude, move.WorkLongitude, move.WorkLocatedUtc) = (found?.Latitude, found?.Longitude, DateTime.UtcNow);
        }
        if (move.WorkLatitude is null) return;
        foreach (var listing in listings
                     .Where(l => l.Latitude is null && l.LocatedUtc is null && l.Address.Length > 0).Take(LookupsPerPage))
        {
            var found = await maps.LocateAsync(listing.Address);
            (listing.Latitude, listing.Longitude, listing.LocatedUtc) = (found?.Latitude, found?.Longitude, DateTime.UtcNow);
        }
    }
}
