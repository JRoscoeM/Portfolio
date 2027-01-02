namespace Rentals.Core;

/// <summary>
/// Someone with access to a move. The owner invites a roommate by email; the roommate's Google
/// account is linked the first time they sign in with that address.
/// </summary>
public class Member
{
    public int Id { get; set; }
    /// <summary>The move: its owner's account id.</summary>
    public string MoveId { get; set; } = "";
    /// <summary>Null until they first sign in.</summary>
    public string? UserId { get; set; }
    /// <summary>Lowercase.</summary>
    public string Email { get; set; } = "";
    public string Name { get; set; } = "";
    public bool IsOwner { get; set; }
    public DateTime AddedUtc { get; set; } = DateTime.UtcNow;
}

/// <summary>One person's thumbs up (+1) or down (-1) on a listing.</summary>
public class Vote
{
    public int Id { get; set; }
    public int ListingId { get; set; }
    public string UserId { get; set; } = "";
    public int Value { get; set; }
}
