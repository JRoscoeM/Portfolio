using System.Net;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Rentals.Core;
using Rentals.Web;
using Rentals.Web.Maps;

namespace Rentals.Tests;

public class DistanceTests
{
    [Fact]
    public void Straight_line_miles() => Assert.InRange(Distance.Miles(40.76, -111.89, 40.23, -111.66), 37, 40);

    [Fact]
    public void A_limit_with_no_known_distance_needs_checking()
    {
        var category = new Scenario { MaxMiles = 5, MaxMinutes = 20 };
        Assert.Equal(Verdict.NeedsChecking, Matching.Judge(new(), new(), category).Verdict);
        Assert.Equal(Verdict.Excluded, Matching.Judge(new(), new(), category, new(3, 45)).Verdict);
        Assert.Equal(Verdict.Match, Matching.Judge(new(), new(), category, new(3, 15)).Verdict);
    }

    [Theory]
    [InlineData("a@x.com", "", true)]
    [InlineData("a@x.com", "A@x.com, b@x.com", true)]
    [InlineData("c@x.com", "a@x.com", false)]
    [InlineData(null, "a@x.com", false)]
    public void The_allow_list(string? email, string allowed, bool expected) =>
        Assert.Equal(expected, Accounts.Allowed(email, allowed));
}

public sealed class FakeMaps : IMaps
{
    public int Lookups { get; private set; }
    public bool Configured => true;

    public Task<(double Latitude, double Longitude)?> LocateAsync(string address)
    {
        Lookups++;
        return Task.FromResult<(double, double)?>(address.StartsWith("1 Work") ? (40.76, -111.89) : (40.73, -111.86));
    }

    public Task<IReadOnlyList<int?>> MinutesAsync(IReadOnlyList<(double Latitude, double Longitude)> origins,
        (double Latitude, double Longitude) destination, TravelMode mode) =>
        Task.FromResult<IReadOnlyList<int?>>(origins.Select(_ => (int?)12).ToList());
}

public sealed class CategoryPageTests : IDisposable
{
    private readonly string _database = Path.Combine(Path.GetTempPath(), $"rentals-{Guid.NewGuid():N}.db");
    private readonly FakeMaps _maps = new();
    private readonly WebApplicationFactory<Program> _app;

    public CategoryPageTests() => _app = TestApp.Create(_database).WithWebHostBuilder(builder => builder
        .ConfigureServices(services => services.Replace(ServiceDescriptor.Singleton<IMaps>(_maps))));

    public void Dispose()
    {
        _app.Dispose();
        SqliteConnection.ClearAllPools();
        File.Delete(_database);
    }

    [Fact]
    public async Task Distances_appear_and_each_address_is_looked_up_once()
    {
        var client = _app.CreateClient();
        await WebTests.Post(client, "/rentals/", "/rentals/?handler=DealBreakers", ("workAddress", "1 Work St"), ("travelMode", "Drive"));
        await WebTests.Post(client, "/rentals/Category", "/rentals/Category", ("Category.Name", "Short commute"), ("Category.MaxMinutes", "30"), ("Category.Roommates", "0"));
        await WebTests.Post(client, "/rentals/Add", "/rentals/Add", ("text", "$1,200/mo 1 bed\n5 Elm Street, Provo, UT"));

        await client.GetStringAsync("/rentals/");
        var page = await client.GetStringAsync("/rentals/");
        Assert.Contains("mi from work", page);
        Assert.Contains("12 min", page);
        Assert.Equal(2, _maps.Lookups);
    }

    [Fact]
    public async Task A_category_can_be_copied_with_one_more_roommate()
    {
        var client = _app.CreateClient();
        await WebTests.Post(client, "/rentals/Category", "/rentals/Category", ("Category.Name", "Near work"), ("Category.Roommates", "1"));
        await WebTests.Post(client, "/rentals/Category/1", "/rentals/Category/1?handler=Copy");
        Assert.Contains("Near work, 2 roommates", await client.GetStringAsync("/rentals/"));
    }

    [Fact]
    public async Task Forms_save_with_optional_boxes_left_blank()
    {
        var client = _app.CreateClient();
        var created = await WebTests.Post(client, "/rentals/Category", "/rentals/Category",
            ("Category.Name", "Anything"), ("Category.Roommates", "0"), ("Category.Areas", ""), ("Category.MaxPerPerson", ""));
        Assert.DoesNotContain("field is required", await created.Content.ReadAsStringAsync());
        Assert.Contains("Anything", await client.GetStringAsync("/rentals/"));

        await WebTests.Post(client, "/rentals/Add", "/rentals/Add", ("text", "Nice place"));
        var edited = await WebTests.Post(client, "/rentals/Listing/1", "/rentals/Listing/1",
            ("Listing.Title", "Renamed"), ("Listing.Address", ""), ("Listing.Url", ""), ("Listing.Rent", ""),
            ("Listing.Dogs", "Unknown"), ("Listing.Cats", "Unknown"), ("Listing.Parking", "Unknown"), ("Listing.Laundry", "Unknown"));
        Assert.DoesNotContain("field is required", await edited.Content.ReadAsStringAsync());
        Assert.Contains("Renamed", await client.GetStringAsync("/rentals/"));
    }

    [Theory]
    [InlineData(null, "http%3A%2F%2Flocalhost%2Frentals%2Fsignin-google")]
    [InlineData("https://www.example.com", "https%3A%2F%2Fwww.example.com%2Frentals%2Fsignin-google")]
    public async Task Google_is_sent_the_public_callback_address(string? origin, string expected)
    {
        using var app = _app.WithWebHostBuilder(builder => builder
            .UseSetting("Authentication:Google:ClientId", "test-id")
            .UseSetting("Authentication:Google:ClientSecret", "test-secret")
            .UseSetting("PublicOrigin", origin ?? ""));
        var client = app.CreateClient(new() { AllowAutoRedirect = false });
        var response = await WebTests.Post(client, "/rentals/Login", "/rentals/Login");
        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
        Assert.Contains("redirect_uri=" + expected, response.Headers.Location!.Query);
    }
}
