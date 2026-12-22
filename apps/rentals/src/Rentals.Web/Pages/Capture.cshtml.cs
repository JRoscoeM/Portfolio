using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Rentals.Core;
using Rentals.Web.Data;

namespace Rentals.Web.Pages;

/// <summary>
/// The save button opens this page with the listing after the "#", which browsers never send to the
/// server. The page's script keeps it (through sign-in if need be) and posts it from this site.
/// </summary>
[AllowAnonymous, RequestSizeLimit(400_000)]
public class CaptureModel(RentalsDb db) : AppPage(db)
{
    public void OnGet() { }

    public async Task<IActionResult> OnPostAsync(string? payload)
    {
        if (User.Identity?.IsAuthenticated != true) return Challenge();
        Captured? captured = null;
        try { captured = JsonSerializer.Deserialize<Captured>(payload ?? "", JsonSerializerOptions.Web); }
        catch (JsonException) { }
        if (captured is null) return BadRequest();
        var listing = await SaveListingAsync(captured);
        return RedirectToPage("/Listing", new { id = listing.Id, saved = true });
    }
}
