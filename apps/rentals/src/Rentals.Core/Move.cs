namespace Rentals.Core;

/// <summary>One account plans one move, which roommates can be invited to. Its deal breakers apply to every scenario.</summary>
public class Move
{
    public string UserId { get; set; } = "";
    public bool NeedsDogs { get; set; }
    public bool NeedsCats { get; set; }
    public bool NeedsParking { get; set; }
    public bool NeedsLaundry { get; set; }
    /// <summary>Estimated monthly utilities for the whole home, split between those living there.</summary>
    public int Utilities { get; set; }
    /// <summary>Ask Google for travel minutes on every visit. Each listing costs one route element per place.</summary>
    public bool CommuteTimes { get; set; }
    /// <summary>How much each criterion counts on the scoreboard, as "Cost:6;Space:7". Blank means the defaults.</summary>
    public string Weights { get; set; } = "";
    /// <summary>The tour checklist, one item a line. Blank means the default list.</summary>
    public string Checklist { get; set; } = "";

    public bool HasPets => NeedsDogs || NeedsCats;

    public IEnumerable<Feature> DealBreakers()
    {
        if (NeedsDogs) yield return Feature.Dogs;
        if (NeedsCats) yield return Feature.Cats;
        if (NeedsParking) yield return Feature.Parking;
        if (NeedsLaundry) yield return Feature.Laundry;
    }
}

/// <summary>A place that matters: work, a partner's work, school, the gym. The first one is the main one.</summary>
public class Place
{
    public int Id { get; set; }
    public string UserId { get; set; } = "";
    public string Label { get; set; } = "";
    public string Address { get; set; } = "";
    public TravelMode Mode { get; set; }
    /// <summary>How much its commute counts on the scoreboard, 0 to 10.</summary>
    public int Importance { get; set; } = 5;
    /// <summary>Order on the page. The lowest is the main place, which categories' distance limits use.</summary>
    public int Position { get; set; }
    public double? Latitude { get; set; }
    public double? Longitude { get; set; }
    /// <summary>When Google was asked for the coordinates; they may be kept for 30 days.</summary>
    public DateTime? LocatedUtc { get; set; }
}

/// <summary>A category, or hypothetical: "near work with 1 roommate".</summary>
public class Scenario
{
    public int Id { get; set; }
    public string UserId { get; set; } = "";
    public string Name { get; set; } = "";
    public int Roommates { get; set; }
    /// <summary>Highest monthly cost for one person, including their share of utilities and fees.</summary>
    public int? MaxPerPerson { get; set; }
    public int? MinPerPerson { get; set; }
    public double? MinBeds { get; set; }
    public double? MinBaths { get; set; }
    /// <summary>Straight-line miles from the main place.</summary>
    public double? MaxMiles { get; set; }
    /// <summary>Travel minutes to the main place.</summary>
    public int? MaxMinutes { get; set; }
    public int? MinSquareFeet { get; set; }
    /// <summary>Comma-separated neighborhoods, cities or ZIP codes; a listing must mention one.</summary>
    public string Areas { get; set; } = "";
}
