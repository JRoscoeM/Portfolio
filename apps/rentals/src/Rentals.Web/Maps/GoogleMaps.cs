using System.Globalization;
using System.Text.Json;
using Rentals.Core;

namespace Rentals.Web.Maps;

public interface IMaps
{
    bool Configured { get; }
    /// <summary>Coordinates of an address, or null if Google can't place it.</summary>
    Task<(double Latitude, double Longitude)?> LocateAsync(string address);
    /// <summary>Travel minutes from each origin to the destination; null where there is no route.</summary>
    Task<IReadOnlyList<int?>> MinutesAsync(IReadOnlyList<(double Latitude, double Longitude)> origins,
        (double Latitude, double Longitude) destination, TravelMode mode);
}

/// <summary>Google could not be asked (key, billing, quota or network), so nothing is known.</summary>
public class MapsUnavailable(string message, Exception? inner = null) : Exception(message, inner);

public class GoogleMaps(HttpClient http, IConfiguration config, ILogger<GoogleMaps> logger) : IMaps
{
    private string Key => config["GoogleMaps:ApiKey"] ?? "";

    public bool Configured => Key.Length > 0;

    public async Task<(double Latitude, double Longitude)?> LocateAsync(string address)
    {
        var url = "https://maps.googleapis.com/maps/api/geocode/json?address="
            + Uri.EscapeDataString(address) + "&key=" + Uri.EscapeDataString(Key);
        using var body = await SendAsync(new HttpRequestMessage(HttpMethod.Get, url));
        var status = body.RootElement.GetProperty("status").GetString();
        if (status == "ZERO_RESULTS") return null;
        if (status != "OK") throw Failed($"Geocoding answered {status}");
        var location = body.RootElement.GetProperty("results")[0].GetProperty("geometry").GetProperty("location");
        return (location.GetProperty("lat").GetDouble(), location.GetProperty("lng").GetDouble());
    }

    public async Task<IReadOnlyList<int?>> MinutesAsync(IReadOnlyList<(double Latitude, double Longitude)> origins,
        (double Latitude, double Longitude) destination, TravelMode mode)
    {
        static object Point((double Latitude, double Longitude) at) =>
            new { waypoint = new { location = new { latLng = new { latitude = at.Latitude, longitude = at.Longitude } } } };

        var request = new HttpRequestMessage(HttpMethod.Post,
            "https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix")
        {
            // No routingPreference: traffic-aware routing is billed at the higher rate.
            Content = JsonContent.Create(new
            {
                origins = origins.Select(Point),
                destinations = new[] { Point(destination) },
                travelMode = mode.ToString().ToUpperInvariant(),
            }),
        };
        request.Headers.Add("X-Goog-Api-Key", Key);
        request.Headers.Add("X-Goog-FieldMask", "originIndex,duration,condition");

        using var body = await SendAsync(request);
        var minutes = new int?[origins.Count];
        foreach (var element in body.RootElement.EnumerateArray())
        {
            // A zero index is left out of the answer.
            var index = element.TryGetProperty("originIndex", out var i) ? i.GetInt32() : 0;
            if (element.TryGetProperty("condition", out var condition) && condition.GetString() == "ROUTE_EXISTS"
                && element.TryGetProperty("duration", out var duration)
                && double.TryParse(duration.GetString()?.TrimEnd('s'), CultureInfo.InvariantCulture, out var seconds))
                minutes[index] = (int)Math.Ceiling(seconds / 60);
        }
        return minutes;
    }

    private async Task<JsonDocument> SendAsync(HttpRequestMessage request)
    {
        try
        {
            using var response = await http.SendAsync(request);
            if (!response.IsSuccessStatusCode) throw Failed($"Google Maps answered {(int)response.StatusCode}");
            return JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException or JsonException)
        {
            throw Failed("Google Maps could not be reached", error);
        }
    }

    private MapsUnavailable Failed(string message, Exception? error = null)
    {
        logger.LogWarning("{Message}", message);  // Never the address: it carries the key.
        return new MapsUnavailable(message, error);
    }
}
