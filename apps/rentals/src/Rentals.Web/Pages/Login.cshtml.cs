using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authentication.Google;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;

namespace Rentals.Web.Pages;

[AllowAnonymous]
public class LoginModel : PageModel
{
    public void OnGet() { }

    public IActionResult OnPost(string? returnUrl)
    {
        // Only ever return to a page of this app.
        var back = Url.IsLocalUrl(returnUrl) ? returnUrl : Url.Page("/Index");
        return Challenge(new AuthenticationProperties { RedirectUri = back }, GoogleDefaults.AuthenticationScheme);
    }

    public async Task<IActionResult> OnPostSignOutAsync()
    {
        await HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        return RedirectToPage("/Login");
    }
}
