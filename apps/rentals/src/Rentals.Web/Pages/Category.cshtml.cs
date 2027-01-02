using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;
using Rentals.Core;
using Rentals.Web.Data;

namespace Rentals.Web.Pages;

/// <summary>Create, edit, copy or delete a category (a "what if").</summary>
public class CategoryModel(RentalsDb db) : AppPage(db)
{
    private const int Most = 12;

    public Scenario Category { get; private set; } = new();
    /// <summary>What distance limits are measured to.</summary>
    public string MainPlace { get; private set; } = "work";
    public string? Problem { get; private set; }

    public static string Describe(Scenario s, string place = "work") => string.Join(", ", new[]
    {
        s.Roommates == 0 ? "living alone" : $"with {s.Roommates} roommate{(s.Roommates > 1 ? "s" : "")}",
        (s.MinPerPerson, s.MaxPerPerson) switch
        {
            (int low, int high) => $"${low:N0} to ${high:N0} each",
            (null, int high) => $"up to ${high:N0} each",
            (int low, null) => $"from ${low:N0} each",
            _ => null,
        },
        s.MinBeds is double beds ? $"{beds:0.#}+ bedrooms" : null,
        s.MinBaths is double baths ? $"{baths:0.#}+ bathrooms" : null,
        s.MinSquareFeet is int size ? $"{size:N0}+ sq ft" : null,
        s.MaxMiles is double miles ? $"within {miles:0.#} miles of {place}" : null,
        s.MaxMinutes is int minutes ? $"up to {minutes} min to {place}" : null,
        s.Areas.Length > 0 ? $"in {s.Areas}" : null,
    }.OfType<string>());

    private async Task<bool> LoadAsync(int? id)
    {
        MainPlace = (await PlacesAsync()).FirstOrDefault()?.Label ?? "work";
        if (id is null) return true;
        if (await Db.Scenarios.FindAsync(id.Value) is not { } found || found.UserId != MoveId) return false;
        Category = found;
        return true;
    }

    public async Task<IActionResult> OnGetAsync(int? id) => await LoadAsync(id) ? Page() : NotFound();

    public async Task<IActionResult> OnPostAsync(int? id)
    {
        if (!await LoadAsync(id)) return NotFound();
        await TryUpdateModelAsync(Category, "Category",
            s => s.Name, s => s.Roommates, s => s.MinPerPerson, s => s.MaxPerPerson, s => s.MinBeds,
            s => s.MinBaths, s => s.MinSquareFeet, s => s.MaxMiles, s => s.MaxMinutes, s => s.Areas);
        if (!ModelState.IsValid) return Page();
        Category.Name = (Category.Name ?? "").Trim();
        Category.Areas = (Category.Areas ?? "").Trim();
        Category.Roommates = Math.Clamp(Category.Roommates, 0, 6);
        if (Category.Name.Length is 0 or > 80)
        {
            Problem = "Give the category a name of up to 80 characters.";
            return Page();
        }
        if (id is null)
        {
            if (await Db.Scenarios.CountAsync(s => s.UserId == MoveId) >= Most) return TooMany();
            Category.UserId = MoveId;
            Db.Scenarios.Add(Category);
        }
        await Db.SaveChangesAsync();
        return RedirectToPage("/Index");
    }

    /// <summary>"What if I had one more roommate?"</summary>
    public async Task<IActionResult> OnPostCopyAsync(int id)
    {
        if (!await LoadAsync(id)) return NotFound();
        if (await Db.Scenarios.CountAsync(s => s.UserId == MoveId) >= Most) return TooMany();
        var copy = (Scenario)Db.Entry(Category).CurrentValues.ToObject();
        copy.Id = 0;
        copy.Roommates = Math.Min(copy.Roommates + 1, 6);
        var name = $"{copy.Name}, {copy.Roommates} roommate{(copy.Roommates > 1 ? "s" : "")}";
        copy.Name = name[..Math.Min(name.Length, 80)];
        Db.Scenarios.Add(copy);
        await Db.SaveChangesAsync();
        return RedirectToPage("/Category", new { id = copy.Id });
    }

    public async Task<IActionResult> OnPostRemoveAsync(int id)
    {
        if (!await LoadAsync(id)) return NotFound();
        Db.Scenarios.Remove(Category);
        await Db.SaveChangesAsync();
        return RedirectToPage("/Index");
    }

    private PageResult TooMany()
    {
        Problem = $"That's {Most} categories already. Delete one first.";
        return Page();
    }
}
