using Rentals.Core;
using Rentals.Web.Data;

namespace Rentals.Web.Maps;

/// <summary>Finds where things are, within Google's rules and without paying for the same answer twice.</summary>
public class Commutes(RentalsDb db, IMaps maps, ILogger<Commutes> logger)
{
    /// <summary>Google allows its coordinates to be kept this long.</summary>
    private static readonly TimeSpan Keep = TimeSpan.FromDays(30);
    private const int LookupsPerPage = 25;
    private const int RoutesPerPlace = 100;

    public bool Configured => maps.Configured;

    /// <param name="places">The move's places, the main one first.</param>
    /// <returns>
    /// Distances by listing id, to each place that could be found, the main one first; and whether
    /// Google couldn't be asked. The reason goes to the log, not the page.
    /// </returns>
    public async Task<(Dictionary<int, List<Trip>> ByListing, bool Unavailable)> ForAsync(
        IReadOnlyList<Place> places, IReadOnlyList<Listing> listings, bool withMinutes)
    {
        var trips = new Dictionary<int, List<Trip>>();
        var unavailable = false;
        Forget(places, listings);
        try
        {
            if (maps.Configured) await LocateAsync(places, listings);
        }
        catch (MapsUnavailable error)
        {
            unavailable = true;
            logger.LogWarning("Addresses couldn't be placed: {Reason}", error.Message);
        }
        await db.SaveChangesAsync();

        var located = places.Where(p => p.Latitude is not null && p.Longitude is not null).ToList();
        var placed = listings.Where(l => l.Latitude is not null && l.Longitude is not null).ToList();
        foreach (var listing in placed)
            trips[listing.Id] = located.Select(place => new Trip(place, new(Distance.Miles(
                listing.Latitude!.Value, listing.Longitude!.Value, place.Latitude!.Value, place.Longitude!.Value), null))).ToList();

        // Travel times are asked for when needed and never stored.
        if (withMinutes && maps.Configured && placed.Count > 0 && !unavailable)
        {
            var asked = placed.Take(RoutesPerPlace).ToList();
            foreach (var place in located)
            {
                try
                {
                    var minutes = await maps.MinutesAsync(
                        asked.Select(l => (l.Latitude!.Value, l.Longitude!.Value)).ToList(),
                        (place.Latitude!.Value, place.Longitude!.Value), place.Mode,
                        Distance.MorningCommute(DateTime.UtcNow, place.Longitude!.Value));
                    for (var i = 0; i < asked.Count; i++)
                    {
                        var list = trips[asked[i].Id];
                        var at = list.FindIndex(t => t.Place.Id == place.Id);
                        list[at] = list[at] with { Commute = list[at].Commute with { Minutes = minutes[i] } };
                    }
                }
                catch (MapsUnavailable error)
                {
                    unavailable = true;
                    logger.LogWarning("Travel times couldn't be found: {Reason}", error.Message);
                    break;
                }
            }
        }
        return (trips, unavailable);
    }

    /// <summary>Google was asked about this address and couldn't place it.</summary>
    public static bool NotFound(Listing listing) => listing.LocatedUtc is not null && listing.Latitude is null;

    public static bool NotFound(Place place) => place.LocatedUtc is not null && place.Latitude is null;

    private static void Forget(IReadOnlyList<Place> places, IReadOnlyList<Listing> listings)
    {
        var cutoff = DateTime.UtcNow - Keep;
        foreach (var place in places.Where(p => p.LocatedUtc < cutoff))
            (place.Latitude, place.Longitude, place.LocatedUtc) = (null, null, null);
        foreach (var listing in listings.Where(l => l.LocatedUtc < cutoff))
            (listing.Latitude, listing.Longitude, listing.LocatedUtc) = (null, null, null);
    }

    private async Task LocateAsync(IReadOnlyList<Place> places, IReadOnlyList<Listing> listings)
    {
        // A time with no coordinates means Google couldn't place it: don't ask again until it expires.
        foreach (var place in places.Where(p => p.Address.Length > 0 && p.Latitude is null && p.LocatedUtc is null))
        {
            var found = await maps.LocateAsync(place.Address);
            (place.Latitude, place.Longitude, place.LocatedUtc) = (found?.Latitude, found?.Longitude, DateTime.UtcNow);
        }
        // Listings are looked for near the main place, so an address without a city lands in the right town.
        if (places.FirstOrDefault(p => p.Latitude is not null) is not { } main) return;
        foreach (var listing in listings
                     .Where(l => l.Latitude is null && l.LocatedUtc is null && l.Address.Length > 0).Take(LookupsPerPage))
        {
            var found = await maps.LocateAsync(listing.Address, (main.Latitude!.Value, main.Longitude!.Value));
            (listing.Latitude, listing.Longitude, listing.LocatedUtc) = (found?.Latitude, found?.Longitude, DateTime.UtcNow);
        }
    }
}
