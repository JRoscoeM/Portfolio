namespace Rentals.Core;

/// <summary>How far a listing is from work. Minutes are only known when a route was asked for.</summary>
public record Commute(double? Miles, int? Minutes);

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
}
