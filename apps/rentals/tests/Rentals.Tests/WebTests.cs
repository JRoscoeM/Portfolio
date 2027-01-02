using System.Net;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace Rentals.Tests;

public sealed class WebTests : IDisposable
{
    private readonly string _database = Path.Combine(Path.GetTempPath(), $"rentals-{Guid.NewGuid():N}.db");
    private readonly WebApplicationFactory<Program> _app;

    public WebTests() => _app = TestApp.Create(_database);

    public void Dispose()
    {
        _app.Dispose();
        File.Delete(_database);
    }

    internal static async Task<HttpResponseMessage> Post(HttpClient client, string page, string url, params (string, string)[] fields)
    {
        var html = await client.GetStringAsync(page);
        var token = Regex.Match(html, "name=\"__RequestVerificationToken\" type=\"hidden\" value=\"([^\"]+)\"").Groups[1].Value;
        var form = fields.ToDictionary(f => f.Item1, f => f.Item2);
        form["__RequestVerificationToken"] = token;
        return await client.PostAsync(url, new FormUrlEncodedContent(form));
    }

    [Fact]
    public async Task A_captured_listing_shows_up_under_a_scenario()
    {
        var client = _app.CreateClient();
        await Post(client, "/rentals/Category", "/rentals/Category", ("Category.Name", "Alone"), ("Category.Roommates", "0"), ("Category.MaxPerPerson", "2000"));
        var saved = await Post(client, "/rentals/Add", "/rentals/Capture",
            ("payload", """{"url":"https://example.com/x","title":"Loft","text":"$1,500/mo 1 bed","data":[]}"""));
        Assert.Contains("Saved.", await saved.Content.ReadAsStringAsync());

        var home = await client.GetStringAsync("/rentals/");
        Assert.Contains("Loft", home);
        Assert.Contains("$1,500<span class=\"per\"> per person</span>", home);
        Assert.Contains("href=\"https://example.com/x\"", home);
    }

    [Fact]
    public async Task Posts_without_the_form_token_are_refused()
    {
        var response = await _app.CreateClient().PostAsync("/rentals/Add",
            new FormUrlEncodedContent([new("text", "x")]));
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Outside_development_nobody_gets_in_without_Google_configured()
    {
        using var live = new WebApplicationFactory<Program>().WithWebHostBuilder(builder => builder
            .UseEnvironment("Production").UseSetting("ConnectionStrings:Rentals", "Host=unused.invalid;Database=x")
            .UseSetting("Authentication:Google:ClientId", ""));
        var response = await live.CreateClient().GetAsync("/rentals/");
        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
    }

    [Fact]
    public async Task The_save_button_points_back_here()
    {
        var page = await _app.CreateClient().GetStringAsync("/rentals/Tools");
        Assert.Contains("href=\"javascript:", page);
        Assert.Contains("localhost/rentals/Capture#", page);
    }
}

public class ThemeTests
{
    [Fact]
    public void Every_project_has_the_current_theme()
    {
        var apps = new DirectoryInfo(AppContext.BaseDirectory);
        while (!File.Exists(Path.Combine(apps.FullName, "theme", "theme.css"))) apps = apps.Parent!;
        var source = File.ReadAllText(Path.Combine(apps.FullName, "theme", "theme.css"));
        foreach (var copy in new[] { "portfolio/static", "recipes/static", "tracker/tracker/css", "rentals/src/Rentals.Web/wwwroot" })
            Assert.Equal(source, File.ReadAllText(Path.Combine(apps.FullName, copy, "theme.css")));
    }
}
