using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Rentals.Core;
using Rentals.Web.Data;
using Rentals.Web.Maps;

namespace Rentals.Web.Pages;

/// <summary>
/// Listings and places on a Google map. Coordinates from Google may only be shown on a Google map, so
/// this uses Google's own map in the browser, with a separate key that only works from this site.
/// </summary>
public class MapModel(RentalsDb db, Commutes commutes, IConfiguration config) : AppPage(db)
{
    public string BrowserKey => config["GoogleMaps:BrowserKey"] ?? "";
    /// <summary>Google's sample map style id works for trying it out; a real one is free to make.</summary>
    public string MapId => config["GoogleMaps:MapId"] is { Length: > 0 } id ? id : "DEMO_MAP_ID";
    public string Json { get; private set; } = "{}";
    public List<Listing> Unplaced { get; private set; } = [];
    public int Placed { get; private set; }

    public static bool Available(IConfiguration config) => !string.IsNullOrEmpty(config["GoogleMaps:BrowserKey"]);

    public async Task<IActionResult> OnGetAsync()
    {
        if (!Available(config)) return NotFound();
        var move = await MoveAsync();
        var places = await PlacesAsync();
        var listings = await ListingsAsync();
        // Places any new addresses; no travel times are asked for here.
        await commutes.ForAsync(places, listings.Where(l => l.Status != Status.Passed).ToList(), withMinutes: false);

        var shown = listings.Where(l => l.Latitude is not null && l.Longitude is not null).ToList();
        Placed = shown.Count(l => l.Status != Status.Passed);
        Unplaced = listings.Where(l => l.Latitude is null && l.Status != Status.Passed).ToList();
        // Serialized with the default encoder, which escapes < and >, so it can sit inside a script tag.
        Json = JsonSerializer.Serialize(new
        {
            listings = shown.Select(l => new
            {
                id = l.Id,
                title = l.Title,
                lat = l.Latitude,
                lng = l.Longitude,
                status = l.Status.ToString(),
                statusName = Statuses.Name(l.Status),
                monthly = Costs.Monthly(l, move),
                href = Url.Page("/Listing", new { id = l.Id }),
            }),
            places = places.Where(p => p.Latitude is not null).Select(p => new { label = p.Label, lat = p.Latitude, lng = p.Longitude }),
        });
        return Page();
    }
}
