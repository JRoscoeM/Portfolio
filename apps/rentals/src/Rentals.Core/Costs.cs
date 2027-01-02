namespace Rentals.Core;

/// <summary>What a home really costs each month and to move in, split between the people living there.</summary>
public static class Costs
{
    /// <summary>
    /// Rent plus fees, plus parking if parking is a deal breaker, plus pet rent if the move has a pet,
    /// plus utilities unless they're included. Null when the rent isn't known.
    /// </summary>
    public static int? Monthly(Listing listing, Move move) =>
        listing.Rent is int rent
            ? rent + (listing.MonthlyFees ?? 0)
                + (move.NeedsParking ? listing.ParkingFee ?? 0 : 0)
                + (move.HasPets ? listing.PetRent ?? 0 : 0)
                + (listing.UtilitiesIncluded ? 0 : move.Utilities)
            : null;

    public static int? PerPerson(Listing listing, Move move, int roommates) =>
        Monthly(listing, move) is int total ? Split(total, roommates) : null;

    /// <summary>Each person's share of the first month and the deposit, plus their own application fee.</summary>
    public static int? MoveInPerPerson(Listing listing, Move move, int roommates) =>
        Monthly(listing, move) is int total
            ? Split(total + (listing.Deposit ?? 0), roommates) + (listing.ApplicationFee ?? 0)
            : null;

    private static int Split(int amount, int roommates) => (int)Math.Ceiling(amount / (double)(roommates + 1));
}
