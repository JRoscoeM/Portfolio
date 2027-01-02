using System.Net;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Rentals.Core;
using Rentals.Web.Maps;

namespace Rentals.Tests;

/// <summary>The real Google client, against answers shaped like Google's. Nothing leaves the machine.</summary>
public class GoogleMapsTests
{
    private sealed class Google : HttpMessageHandler
    {
        public HttpStatusCode Status = HttpStatusCode.OK;
        public string Answer = "";
        public string Url = "";
        public string Sent = "";

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancel)
        {
            Url = request.RequestUri!.OriginalString;
            Sent = request.Content is null ? "" : await request.Content.ReadAsStringAsync(cancel);
            return new HttpResponseMessage(Status) { Content = new StringContent(Answer) };
        }
    }

    private readonly Google _google = new();
    private readonly GoogleMaps _maps;

    public GoogleMapsTests() => _maps = new GoogleMaps(new HttpClient(_google),
        new ConfigurationBuilder().AddInMemoryCollection([new("GoogleMaps:ApiKey", "test-key")]).Build(),
        NullLogger<GoogleMaps>.Instance);

    [Fact]
    public async Task Addresses_are_looked_for_near_work_first()
    {
        _google.Answer = """{"status":"OK","results":[{"geometry":{"location":{"lat":40.7,"lng":-111.8}}}]}""";
        Assert.Equal((40.7, -111.8), await _maps.LocateAsync("123 Main St", (40.76, -111.89)));
        Assert.Contains("bounds=40.26%2C-112.39%7C41.26%2C-111.39", _google.Url);
    }

    [Fact]
    public async Task One_address_Google_rejects_does_not_stop_the_rest()
    {
        _google.Answer = """{"status":"INVALID_REQUEST","results":[]}""";
        Assert.Null(await _maps.LocateAsync("???"));
    }

    [Fact]
    public async Task Google_explains_what_is_wrong()
    {
        _google.Answer = """{"status":"REQUEST_DENIED","error_message":"This API project is not authorized to use this API.","results":[]}""";
        var geocoding = await Assert.ThrowsAsync<MapsUnavailable>(() => _maps.LocateAsync("1 Main St"));
        Assert.Equal("Geocoding answered REQUEST_DENIED: This API project is not authorized to use this API.", geocoding.Message);

        (_google.Status, _google.Answer) = (HttpStatusCode.Forbidden,
            """{"error":{"code":403,"message":"Routes API has not been used in project 123 before or it is disabled.","status":"PERMISSION_DENIED"}}""");
        var routes = await Assert.ThrowsAsync<MapsUnavailable>(() => _maps.MinutesAsync([(1, 1)], (0, 0), TravelMode.Drive));
        Assert.Equal("Google Maps answered 403: Routes API has not been used in project 123 before or it is disabled.", routes.Message);
        Assert.DoesNotContain("test-key", routes.Message);
    }

    [Fact]
    public async Task Reads_minutes_in_Googles_order_with_missing_routes_left_unknown()
    {
        // Google leaves out an index of 0, and answers in any order.
        _google.Answer = """[{"originIndex":2,"duration":"600s","condition":"ROUTE_EXISTS"},{"duration":"1261s","condition":"ROUTE_EXISTS"},{"originIndex":1,"condition":"ROUTE_NOT_FOUND"}]""";
        var minutes = await _maps.MinutesAsync([(1, 1), (2, 2), (3, 3)], (0, 0), TravelMode.Drive);
        Assert.Equal([22, null, 10], minutes);
    }

    [Theory]
    [InlineData(TravelMode.Transit, true)]
    [InlineData(TravelMode.Drive, false)]  // Google refuses a departure time for driving without traffic pricing
    public async Task Only_transit_is_given_a_departure_time(TravelMode mode, bool sent)
    {
        _google.Answer = "[]";
        await _maps.MinutesAsync([(1, 1)], (0, 0), mode, new DateTime(2027, 1, 4, 15, 30, 0, DateTimeKind.Utc));
        Assert.Equal(sent, _google.Sent.Contains("\"departureTime\":\"2027-01-04T15:30:00Z\""));
        Assert.Contains($"\"travelMode\":\"{mode.ToString().ToUpperInvariant()}\"", _google.Sent);
    }
}
