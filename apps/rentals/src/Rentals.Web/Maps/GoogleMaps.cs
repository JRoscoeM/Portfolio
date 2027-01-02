using System.Globalization;
using System.Text.Json;
using Rentals.Core;

namespace Rentals.Web.Maps;

public interface IMaps
{
    bool Configured { get; }
    /// <summary>Coordinates of an address, or null if Google can't place it.</summary>
    /// <param name="near">Where to look first, so "123 Main St" without a city is found in the right town.</param>
    Task<(double Latitude, double Longitude)?> LocateAsync(string address, (double Latitude, double Longitude)? near = null);
    /// <summary>Travel minutes from each origin to the destination; null where there is no route.</summary>
    /// <param name="departure">When to leave, for transit; null means now.</param>
    Task<IReadOnlyList<int?>> MinutesAsync(IReadOnlyList<(double Latitude, double Longitude)> origins,
        (double Latitude, double Longitude) destination, TravelMode mode, DateTime? departure = null);
}

/// <summary>Google could not be asked (key, billing, quota or network), so nothing is known.</summary>
public class MapsUnavailable(string message, Exception? inner = null) : Exception(message, inner);

public class GoogleMaps(HttpClient http, IConfiguration config, ILogger<GoogleMaps> logger) : IMaps
{
    /// <summary>How far around "near" Google is asked to look first: about 35 miles each way.</summary>
    private const double BiasDegrees = 0.5;

    private string Key => config["GoogleMaps:ApiKey"] ?? "";

    public bool Configured => Key.Length > 0;

    public async Task<(double Latitude, double Longitude)?> LocateAsync(string address, (double Latitude, double Longitude)? near = null)
    {
        var url = "https://maps.googleapis.com/maps/api/geocode/json?address=" + Uri.EscapeDataString(address);
        if (near is var (lat, lng))
            // A preference, not a limit: an address with a city elsewhere is still found there.
            url += "&bounds=" + Uri.EscapeDataString(string.Create(CultureInfo.InvariantCulture,
                $"{lat - BiasDegrees:0.#####},{lng - BiasDegrees:0.#####}|{lat + BiasDegrees:0.#####},{lng + BiasDegrees:0.#####}"));
        url += "&key=" + Uri.EscapeDataString(Key);
        using var body = await SendAsync(new HttpRequestMessage(HttpMethod.Get, url));
        var root = body.RootElement;
        var status = root.TryGetProperty("status", out var s) ? s.GetString() : null;
        // INVALID_REQUEST is about this one address; it shouldn't stop the rest from being placed.
        if (status is "ZERO_RESULTS" or "INVALID_REQUEST") return null;
        if (status != "OK")
            throw Failed($"Geocoding answered {status}" + Detail(root.TryGetProperty("error_message", out var m) ? m.GetString() : null));
        var location = root.GetProperty("results")[0].GetProperty("geometry").GetProperty("location");
        return (location.GetProperty("lat").GetDouble(), location.GetProperty("lng").GetDouble());
    }

    public async Task<IReadOnlyList<int?>> MinutesAsync(IReadOnlyList<(double Latitude, double Longitude)> origins,
        (double Latitude, double Longitude) destination, TravelMode mode, DateTime? departure = null)
    {
        static object Point((double Latitude, double Longitude) at) =>
            new { waypoint = new { location = new { latLng = new { latitude = at.Latitude, longitude = at.Longitude } } } };

        // No routingPreference: traffic-aware routing is billed at the higher rate. Google only accepts
        // a departure time without it for transit.
        var request = new Dictionary<string, object>
        {
            ["origins"] = origins.Select(Point),
            ["destinations"] = new[] { Point(destination) },
            ["travelMode"] = mode.ToString().ToUpperInvariant(),
        };
        if (mode == TravelMode.Transit && departure is DateTime leave)
            request["departureTime"] = leave.ToUniversalTime().ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture);

        var message = new HttpRequestMessage(HttpMethod.Post, "https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix")
        {
            Content = JsonContent.Create(request),
        };
        message.Headers.Add("X-Goog-Api-Key", Key);
        message.Headers.Add("X-Goog-FieldMask", "originIndex,duration,condition");

        using var body = await SendAsync(message);
        var minutes = new int?[origins.Count];
        if (body.RootElement.ValueKind != JsonValueKind.Array) throw Failed("Routes gave an answer that wasn't a list");
        foreach (var element in body.RootElement.EnumerateArray())
        {
            // A zero index is left out of the answer.
            var index = element.TryGetProperty("originIndex", out var i) ? i.GetInt32() : 0;
            if (index < 0 || index >= minutes.Length) continue;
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
            var text = await response.Content.ReadAsStringAsync();
            if (!response.IsSuccessStatusCode)
                throw Failed($"Google Maps answered {(int)response.StatusCode}" + Detail(ErrorMessage(text)));
            return JsonDocument.Parse(text);
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException or JsonException)
        {
            throw Failed("Google Maps could not be reached", error);
        }
    }

    /// <summary>Google explains a refusal ("Routes API has not been used in project ..."); that's what to fix.</summary>
    private static string? ErrorMessage(string body)
    {
        try
        {
            using var json = JsonDocument.Parse(body);
            var root = json.RootElement;
            if (root.ValueKind == JsonValueKind.Array && root.GetArrayLength() > 0) root = root[0];
            return root.TryGetProperty("error", out var error) && error.TryGetProperty("message", out var message)
                ? message.GetString() : null;
        }
        catch (JsonException) { return null; }
    }

    private static string Detail(string? message) =>
        string.IsNullOrWhiteSpace(message) ? "" : ": " + (message.Length > 240 ? message[..240] + "…" : message);

    private MapsUnavailable Failed(string message, Exception? error = null)
    {
        logger.LogWarning("{Message}", message);  // Never the address: it carries the key.
        return new MapsUnavailable(message, error);
    }
}
