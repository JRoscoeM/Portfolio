using Microsoft.AspNetCore.Mvc;
using Rentals.Core;
using Rentals.Web.Data;

namespace Rentals.Web.Pages;

/// <summary>The checklist to fill in while touring a home, made for a phone.</summary>
public class TourModel(RentalsDb db) : AppPage(db)
{
    public Listing Listing { get; private set; } = new();
    public IReadOnlyList<string> Items { get; private set; } = [];
    public Dictionary<string, string> Answers { get; private set; } = [];

    private async Task<bool> LoadAsync(int id)
    {
        if (await ListingAsync(id) is not { } found) return false;
        Listing = found;
        Items = Core.Tour.Items(await MoveAsync());
        Answers = Core.Tour.Answers(found);
        return true;
    }

    public async Task<IActionResult> OnGetAsync(int id) => await LoadAsync(id) ? Page() : NotFound();

    /// <param name="rating">By the item's place on the checklist: "good", "ok" or "bad". Unanswered items are left out.</param>
    public async Task<IActionResult> OnPostAsync(int id, Dictionary<int, string?>? rating,
        Answer dogs, Answer cats, Answer parking, Answer laundry, string? notes)
    {
        if (!await LoadAsync(id)) return NotFound();
        var answers = (rating ?? []).Where(r => r.Key >= 0 && r.Key < Items.Count).ToDictionary(r => Items[r.Key], r => r.Value);
        Listing.TourAnswers = Core.Tour.Save(answers, Items);
        // What was seen on the tour replaces what the listing said.
        (Listing.Dogs, Listing.Cats, Listing.Parking, Listing.Laundry) = (Known(dogs), Known(cats), Known(parking), Known(laundry));
        Listing.Notes = ListingModel.Clip(notes, 4000);
        if (Core.Tour.Score(Listing) is not null && Listing.Status < Status.Toured)
            ListingModel.SetStatus(Listing, Status.Toured);
        await Db.SaveChangesAsync();
        return RedirectToPage("/Listing", new { id });
    }

    private static Answer Known(Answer answer) => Enum.IsDefined(answer) ? answer : Answer.Unknown;
}
