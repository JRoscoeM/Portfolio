namespace Rentals.Core;

/// <summary>How far a listing is from a place. Minutes are only known when a route was asked for.</summary>
public record Commute(double? Miles, int? Minutes);

/// <summary>A listing's distance to one of the move's places.</summary>
public record Trip(Place Place, Commute Commute);

public static class Distance
{
    /// <summary>Straight-line miles between two points (haversine).</summary>
    public static double Miles(double lat1, double lng1, double lat2, double lng2)
    {
        static double Radians(double degrees) => degrees * Math.PI / 180;
        var a = Math.Pow(Math.Sin(Radians(lat2 - lat1) / 2), 2)
            + Math.Cos(Radians(lat1)) * Math.Cos(Radians(lat2)) * Math.Pow(Math.Sin(Radians(lng2 - lng1) / 2), 2);
        return 3958.8 * 2 * Math.Asin(Math.Sqrt(a));
    }

    /// <summary>
    /// The next weekday at 8:30 in the morning where work is, in UTC. Transit times depend on the
    /// schedule, so asking "now" at night or on a weekend finds no route. The time zone is taken from
    /// the longitude (15 degrees an hour), which is within an hour of the real one in the US.
    /// </summary>
    public static DateTime MorningCommute(DateTime utcNow, double longitude)
    {
        var offset = TimeSpan.FromHours(Math.Round(longitude / 15));
        var day = (utcNow + offset).Date.AddDays(1);
        while (day.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday) day = day.AddDays(1);
        return DateTime.SpecifyKind(day.AddHours(8.5) - offset, DateTimeKind.Utc);
    }
}
