namespace Rentals.Core;

/// <summary>One account plans one move. Its deal breakers apply to every scenario.</summary>
public class Move
{
    public string UserId { get; set; } = "";
    public bool NeedsDogs { get; set; }
    public bool NeedsCats { get; set; }
    public bool NeedsParking { get; set; }
    public bool NeedsLaundry { get; set; }
    /// <summary>Estimated monthly utilities for the whole home, split between those living there.</summary>
    public int Utilities { get; set; }
    public string WorkAddress { get; set; } = "";
    public double? WorkLatitude { get; set; }
    public double? WorkLongitude { get; set; }
    public DateTime? WorkLocatedUtc { get; set; }
    public TravelMode TravelMode { get; set; }

    public IEnumerable<Feature> DealBreakers()
    {
        if (NeedsDogs) yield return Feature.Dogs;
        if (NeedsCats) yield return Feature.Cats;
        if (NeedsParking) yield return Feature.Parking;
        if (NeedsLaundry) yield return Feature.Laundry;
    }
}

/// <summary>A category, or hypothetical: "near work with 1 roommate".</summary>
public class Scenario
{
    public int Id { get; set; }
    public string UserId { get; set; } = "";
    public string Name { get; set; } = "";
    public int Roommates { get; set; }
    /// <summary>Highest monthly cost for one person, including their share of utilities.</summary>
    public int? MaxPerPerson { get; set; }
    public int? MinPerPerson { get; set; }
    public double? MinBeds { get; set; }
    public double? MinBaths { get; set; }
    /// <summary>Straight-line miles from work.</summary>
    public double? MaxMiles { get; set; }
    public int? MaxMinutes { get; set; }
    public int? MinSquareFeet { get; set; }
    /// <summary>Comma-separated neighborhoods, cities or ZIP codes; a listing must mention one.</summary>
    public string Areas { get; set; } = "";
}
