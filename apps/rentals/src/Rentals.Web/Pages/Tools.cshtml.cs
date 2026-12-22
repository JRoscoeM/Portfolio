using Microsoft.AspNetCore.Mvc.RazorPages;

namespace Rentals.Web.Pages;

public class ToolsModel(IWebHostEnvironment environment) : PageModel
{
    public string Bookmarklet { get; private set; } = "";
    public string Shortcut { get; private set; } = "";

    public void OnGet()
    {
        var file = environment.WebRootFileProvider.GetFileInfo("collect.js");
        using var reader = new StreamReader(file.CreateReadStream());
        // Comment lines would swallow the rest once the script is on one line.
        var collect = string.Join(" ", reader.ReadToEnd().Split('\n').Select(l => l.Trim())
            .Where(l => !l.StartsWith("//"))).Trim().TrimEnd(';');
        var capture = $"{Request.Scheme}://{Request.Host}{Request.PathBase}/Capture#";
        var address = $"'{capture}'+encodeURIComponent(JSON.stringify({collect}))";
        Bookmarklet = "javascript:" + Uri.EscapeDataString($"(()=>{{const u={address};window.open(u)||(location.href=u)}})()");
        Shortcut = $"completion({address});";
    }
}
