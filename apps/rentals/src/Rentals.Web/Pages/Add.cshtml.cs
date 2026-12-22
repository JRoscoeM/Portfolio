using Microsoft.AspNetCore.Mvc;
using Rentals.Core;
using Rentals.Web.Data;

namespace Rentals.Web.Pages;

public class AddModel(RentalsDb db) : AppPage(db)
{
    public string Text { get; private set; } = "";

    /// <summary>Android's share menu opens this page with the link and title in the address.</summary>
    public void OnGet(string? title, string? text, string? url) =>
        Text = string.Join("\n", new[] { title, text, url }.Where(part => !string.IsNullOrWhiteSpace(part)));

    public async Task<IActionResult> OnPostAsync(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return Page();
        var listing = await SaveListingAsync(new Captured(null, null, text[..Math.Min(text.Length, 20_000)], null));
        return RedirectToPage("/Listing", new { id = listing.Id, saved = true });
    }
}
