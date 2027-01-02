namespace Rentals.Core;

/// <summary>Whether a listing has a feature. Listings often don't say, and silence is not "no".</summary>
public enum Answer { Unknown, Yes, No }

public enum Feature { Dogs, Cats, Parking, Laundry }

public enum TravelMode { Drive, Transit, Bicycle, Walk }

/// <summary>Where a listing is in the search, from first saved to signed (or passed on).</summary>
public enum Status { New, Shortlisted, Contacted, TourBooked, Toured, Applied, Signed, Passed }

public class Listing
{
    public int Id { get; set; }
    /// <summary>The move it belongs to: the id of the account that owns the move.</summary>
    public string UserId { get; set; } = "";
    public string Title { get; set; } = "";
    /// <summary>The original post. Null when the listing was pasted without a link.</summary>
    public string? Url { get; set; }
    public string Address { get; set; } = "";
    /// <summary>The listing's own photo, loaded by the user's browser from the listing site. Never fetched by the server.</summary>
    public string? ImageUrl { get; set; }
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

    // Full cost. Each is for the whole home; blank means none or not known.
    /// <summary>Monthly fees on top of rent: trash, amenities, admin.</summary>
    public int? MonthlyFees { get; set; }
    /// <summary>Counted only when parking is a deal breaker.</summary>
    public int? ParkingFee { get; set; }
    /// <summary>Counted only when the move has a dog or cat.</summary>
    public int? PetRent { get; set; }
    public bool UtilitiesIncluded { get; set; }
    public int? Deposit { get; set; }
    /// <summary>Per applicant.</summary>
    public int? ApplicationFee { get; set; }
    public DateOnly? AvailableOn { get; set; }
    public int? LeaseMonths { get; set; }

    // Progress.
    public Status Status { get; set; }
    public DateTime? StatusUtc { get; set; }
    /// <summary>Local time where the home is, as typed; there's no time zone to convert from.</summary>
    public DateTime? TourAt { get; set; }
    public string Notes { get; set; } = "";
    /// <summary>Tour checklist answers as JSON: item to "good", "ok" or "bad".</summary>
    public string TourAnswers { get; set; } = "";

    public Answer Has(Feature feature) => feature switch
    {
        Feature.Dogs => Dogs,
        Feature.Cats => Cats,
        Feature.Parking => Parking,
        _ => Laundry,
    };
}

public static class Features
{
    /// <summary>How a feature reads in a sentence: "no in-unit laundry".</summary>
    public static string Name(Feature feature) => feature switch
    {
        Feature.Dogs => "dogs",
        Feature.Cats => "cats",
        Feature.Parking => "parking",
        _ => "in-unit laundry",
    };
}

public static class Statuses
{
    public static string Name(Status status) => status switch
    {
        Status.New => "New",
        Status.Shortlisted => "Shortlisted",
        Status.Contacted => "Contacted",
        Status.TourBooked => "Tour booked",
        Status.Toured => "Toured",
        Status.Applied => "Applied",
        Status.Signed => "Signed",
        _ => "Passed",
    };

    /// <summary>Still in the running and chosen for a closer look: these are compared side by side.</summary>
    public static bool Shortlisted(Status status) => status is not (Status.New or Status.Passed);

    /// <summary>The steps shown as columns on the progress page, in order.</summary>
    public static readonly Status[] Steps =
        [Status.Shortlisted, Status.Contacted, Status.TourBooked, Status.Toured, Status.Applied, Status.Signed];
}
