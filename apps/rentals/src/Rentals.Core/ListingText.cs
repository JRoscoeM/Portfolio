using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Rentals.Core;

/// <summary>What the capture button or the paste box sends.</summary>
public record Captured(string? Url, string? Title, string? Text, IReadOnlyList<string>? Data);

/// <summary>
/// Reads a listing out of whatever the user sends: a page's structured data where it has some,
/// otherwise its wording. Anything not found stays unknown rather than being guessed.
/// </summary>
public static partial class ListingText
{
    public static Listing Read(Captured captured)
    {
        var text = captured.Text ?? "";
        var all = $"{captured.Title}\n{text}";
        var listing = new Listing
        {
            Url = WebUrl(captured.Url) ?? WebUrl(Link().Match(text).Value),
            Title = OneLine(captured.Title ?? "", 200),
        };

        foreach (var json in captured.Data ?? [])
            ReadData(json, listing);

        listing.Rent ??= (First(MonthlyRent(), all) ?? First(AnyPrice(), all)) is string rent ? (int)Number(rent) : null;
        listing.Beds ??= Studio().IsMatch(all) && !Beds().IsMatch(all) ? 0
            : First(Beds(), all) is string beds ? Number(beds) : null;
        listing.Baths ??= First(Baths(), all) is string baths ? Number(baths) : null;
        listing.SquareFeet ??= First(Size(), all) is string size ? (int)Number(size) : null;
        if (listing.Address.Length == 0)
            listing.Address = OneLine(Address().Match(all).Value, 300);

        listing.Dogs = Says(all, NoDogs(), YesDogs());
        listing.Cats = Says(all, NoCats(), YesCats());
        listing.Parking = Says(all, NoParking(), YesParking());
        listing.Laundry = Says(all, NoLaundry(), YesLaundry());

        if (listing.Title.Length == 0)
            listing.Title = listing.Address.Length > 0 ? listing.Address
                : OneLine(text.Split('\n').FirstOrDefault(l => l.Trim().Length > 0) ?? "Listing", 200);
        return listing;
    }

    /// <summary>Only web addresses are kept, so a stored link can never run a script.</summary>
    public static string? WebUrl(string? url) =>
        Uri.TryCreate(url?.Trim(), UriKind.Absolute, out var uri) && uri.Scheme is "http" or "https"
        && uri.AbsoluteUri.Length <= 2000 ? uri.AbsoluteUri : null;

    private static void ReadData(string json, Listing listing)
    {
        try
        {
            using var document = JsonDocument.Parse(json);
            Walk(document.RootElement, listing);
        }
        catch (JsonException) { }  // Pages often publish broken data; the text is still there.
    }

    private static void Walk(JsonElement element, Listing listing)
    {
        if (element.ValueKind == JsonValueKind.Array)
            foreach (var item in element.EnumerateArray()) Walk(item, listing);
        if (element.ValueKind != JsonValueKind.Object) return;

        foreach (var property in element.EnumerateObject())
        {
            var value = property.Value;
            switch (property.Name)
            {
                case "streetAddress" when listing.Address.Length == 0:
                    listing.Address = OneLine(string.Join(", ", new[] { "streetAddress", "addressLocality", "addressRegion", "postalCode" }
                        .Select(n => element.TryGetProperty(n, out var part) ? part.ToString() : "")
                        .Where(part => part.Length > 0)), 300);
                    break;
                case "numberOfBedrooms" or "numberOfRooms" when listing.Beds is null:
                    listing.Beds = AsNumber(value);
                    break;
                case "numberOfBathroomsTotal" when listing.Baths is null:
                    listing.Baths = AsNumber(value);
                    break;
                case "latitude" when listing.Latitude is null && element.TryGetProperty("longitude", out var longitude):
                    if (AsCoordinate(value, 90) is double lat && AsCoordinate(longitude, 180) is double lng)
                        (listing.Latitude, listing.Longitude) = (lat, lng);
                    break;
                case "floorSize" when listing.SquareFeet is null && value.ValueKind == JsonValueKind.Object:
                    listing.SquareFeet = value.TryGetProperty("value", out var size) ? (int?)AsNumber(size) : null;
                    break;
                case "price" when listing.Rent is null && AsNumber(value) is > 100 and < 100_000:
                    listing.Rent = (int)AsNumber(value)!.Value;
                    break;
                default:
                    Walk(value, listing);
                    break;
            }
        }
    }

    private static double? AsCoordinate(JsonElement value, double limit) =>
        double.TryParse(value.ToString(), NumberStyles.Float, CultureInfo.InvariantCulture, out var n)
        && Math.Abs(n) <= limit && n != 0 ? n : null;

    private static double? AsNumber(JsonElement value) =>
        double.TryParse(value.ToString().Replace(",", ""), NumberStyles.Float, CultureInfo.InvariantCulture, out var n)
        && n >= 0 && n < 10_000_000 ? n : null;

    private static Answer Says(string text, Regex no, Regex yes) =>
        no.IsMatch(text) ? Answer.No : yes.IsMatch(text) ? Answer.Yes : Answer.Unknown;

    private static string? First(Regex pattern, string text) =>
        pattern.Match(text) is { Success: true } m ? m.Groups[1].Value : null;

    private static double Number(string digits) =>
        double.Parse(digits.Replace(",", ""), CultureInfo.InvariantCulture);

    private static string OneLine(string text, int limit)
    {
        var line = string.Join(' ', text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        return line.Length > limit ? line[..limit] : line;
    }

    [GeneratedRegex(@"https?://[^\s<>""]+")] private static partial Regex Link();
    // A monthly price first ("$1,850/mo"), so that deposits and fees don't win.
    [GeneratedRegex(@"\$\s?(\d{1,2},\d{3}|\d{3,5})(?:\+?\s*(?:/|per\s|a\s)\s*mo|\+?/month|\s*monthly)", RegexOptions.IgnoreCase)]
    private static partial Regex MonthlyRent();
    [GeneratedRegex(@"\$\s?(\d{1,2},\d{3}|\d{3,5})(?!\d|,\d|\s*(?:deposit|fee))", RegexOptions.IgnoreCase)]
    private static partial Regex AnyPrice();
    [GeneratedRegex(@"(?<![\d.])(\d{1,2}(?:\.5)?)\s*-?\s*(?:bd\b|bds\b|bed\b|beds\b|bedrooms?\b|br\b)", RegexOptions.IgnoreCase)]
    private static partial Regex Beds();
    [GeneratedRegex(@"\bstudio\b", RegexOptions.IgnoreCase)] private static partial Regex Studio();
    [GeneratedRegex(@"(?<![\d.])(\d{1,2}(?:\.\d)?)\s*-?\s*(?:ba\b|bath\b|baths\b|bathrooms?\b)", RegexOptions.IgnoreCase)]
    private static partial Regex Baths();
    [GeneratedRegex(@"(?<![\d,])(\d{1,2},\d{3}|\d{3,5})\s*(?:sq\.?\s?ft|sqft|square feet|ft²)", RegexOptions.IgnoreCase)]
    private static partial Regex Size();
    [GeneratedRegex(@"\d{1,6}[ \t]+[\w.' \t]{2,60}?\b(?:St|Street|Ave|Avenue|Rd|Road|Dr|Drive|Blvd|Ln|Lane|Way|Ct|Court|Pl|Place|South|North|East|West)\b\.?(?:[ \t]*(?:#|Apt|Unit)[ \t]*[\w-]+)?(?:,[ \t]*[A-Za-z .'-]+)?(?:,[ \t]*[A-Z]{2}(?:[ \t]+\d{5})?)?")]
    private static partial Regex Address();

    [GeneratedRegex(@"\bno (?:pets|dogs)\b|\bdogs? (?:are )?not (?:allowed|permitted)", RegexOptions.IgnoreCase)]
    private static partial Regex NoDogs();
    [GeneratedRegex(@"\b(?:dogs? (?:are )?(?:allowed|ok|okay|welcome|friendly)|dog[- ]friendly|(?:allows|accepts) (?:cats and )?dogs|pet[- ]friendly)", RegexOptions.IgnoreCase)]
    private static partial Regex YesDogs();
    [GeneratedRegex(@"\bno (?:pets|cats)\b|\bcats? (?:are )?not (?:allowed|permitted)", RegexOptions.IgnoreCase)]
    private static partial Regex NoCats();
    [GeneratedRegex(@"\b(?:cats? (?:are )?(?:allowed|ok|okay|welcome|friendly)|cat[- ]friendly|(?:allows|accepts) (?:dogs and )?cats|pet[- ]friendly)", RegexOptions.IgnoreCase)]
    private static partial Regex YesCats();
    [GeneratedRegex(@"\bno (?:off[- ]street )?parking\b|\bstreet parking only", RegexOptions.IgnoreCase)]
    private static partial Regex NoParking();
    [GeneratedRegex(@"\b(?:garage|carport|off[- ]street parking|parking (?:included|spot|space|available)|covered parking|assigned parking)", RegexOptions.IgnoreCase)]
    private static partial Regex YesParking();
    [GeneratedRegex(@"\bno (?:laundry|washer)", RegexOptions.IgnoreCase)] private static partial Regex NoLaundry();
    [GeneratedRegex(@"\b(?:in[- ]unit (?:laundry|washer)|washer\s*(?:and|&|/)\s*dryer|laundry in[- ]unit|w/d in unit)", RegexOptions.IgnoreCase)]
    private static partial Regex YesLaundry();

}
