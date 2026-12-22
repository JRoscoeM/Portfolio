namespace Rentals.Core;

/// <summary>Whether a listing has a feature. Listings often don't say, and silence is not "no".</summary>
public enum Answer { Unknown, Yes, No }

public enum Feature { Dogs, Cats, Parking, Laundry }

public enum TravelMode { Drive, Transit, Bicycle, Walk }

public class Listing
{
    public int Id { get; set; }
    public string UserId { get; set; } = "";
    public string Title { get; set; } = "";
    /// <summary>The original post. Null when the listing was pasted without a link.</summary>
    public string? Url { get; set; }
    public string Address { get; set; } = "";
    public int? Rent { get; set; }
    public double? Beds { get; set; }
    public double? Baths { get; set; }
    public int? SquareFeet { get; set; }
    public Answer Dogs { get; set; }
    public Answer Cats { get; set; }
    public Answer Parking { get; set; }
    public Answer Laundry { get; set; }
    public double? Latitude { get; set; }
    public double? Longitude { get; set; }
    /// <summary>
    /// When Google was asked for the coordinates; they may be kept for 30 days. Null when they came
    /// from the listing page itself.
    /// </summary>
    public DateTime? LocatedUtc { get; set; }
    public DateTime AddedUtc { get; set; } = DateTime.UtcNow;

    public Answer Has(Feature feature) => feature switch
    {
        Feature.Dogs => Dogs,
        Feature.Cats => Cats,
        Feature.Parking => Parking,
        _ => Laundry,
    };
}
