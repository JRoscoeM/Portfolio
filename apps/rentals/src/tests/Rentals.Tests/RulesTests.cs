using Rentals.Core;

namespace Rentals.Tests;

public class ListingTextTests
{
    [Fact]
    public void Reads_the_wording_of_a_listing()
    {
        var listing = ListingText.Read(new(null, null, """
            Bright 2 bed, 1.5 bath in Sugar House. $500 deposit.
            $1,850/mo · 950 sq ft · Dogs welcome, no cats. Off-street parking and washer/dryer.
            1234 East 900 South, Salt Lake City, UT 84105
            https://example.com/listing/42
            """, null));
        Assert.Equal((1850, 2, 1.5, 950), (listing.Rent, listing.Beds, listing.Baths, listing.SquareFeet));
        Assert.Equal((Answer.Yes, Answer.No, Answer.Yes, Answer.Yes), (listing.Dogs, listing.Cats, listing.Parking, listing.Laundry));
        Assert.Equal("https://example.com/listing/42", listing.Url);
        Assert.Contains("Salt Lake City", listing.Address);
    }

    [Fact]
    public void Prefers_the_structured_data_a_page_publishes()
    {
        const string json = """{"@type":"Apartment","numberOfBedrooms":3,"floorSize":{"value":"1200"},"address":{"streetAddress":"5 Elm St","addressLocality":"Provo"},"offers":{"price":"2100"}}""";
        var listing = ListingText.Read(new("https://example.com/a", "5 Elm", "1 bed nearby from $900", [json, "not json"]));
        Assert.Equal((2100, 3, 1200, "5 Elm St, Provo"), (listing.Rent, listing.Beds, listing.SquareFeet, listing.Address));
    }

    [Fact]
    public void Says_nothing_it_was_not_told()
    {
        var listing = ListingText.Read(new(null, null, "Nice place", null));
        Assert.Null(listing.Rent);
        Assert.Equal(Answer.Unknown, listing.Dogs);
    }

    [Fact]
    public void A_pasted_listing_is_titled_by_its_first_line()
    {
        var listing = ListingText.Read(new(null, null, "Sunny 2BR near Liberty Park\n$1,850/mo 2 bed\n1234 S 700 East, Salt Lake City, UT 84105", null));
        Assert.Equal("Sunny 2BR near Liberty Park", listing.Title);
        Assert.Contains("700 East", listing.Address);
    }

    [Theory]
    [InlineData("$1,850/mo 2 bed\n1234 S 700 East, Salt Lake City, UT 84105", "1234 S 700 East, Salt Lake City, UT 84105")]
    [InlineData("https://example.com/listing/42", "Listing")]
    public void Without_a_headline_the_address_is_the_title(string text, string expected) =>
        Assert.Equal(expected, ListingText.Read(new(null, null, text, null)).Title);

    [Theory]
    [InlineData("2 bed 1 bath 950 sq ft. 1234 S 700 East, Salt Lake City, UT 84105", "1234 S 700 East, Salt Lake City, UT 84105")]
    [InlineData("$1,975/mo 2 bd 1.5 ba 1,010 sq ft. 88 N Street, Salt Lake City, UT 84103", "88 N Street, Salt Lake City, UT 84103")]
    [InlineData("2 bedrooms 1 bath 1,100 square feet 930 E 900 South, Salt Lake City", "930 E 900 South, Salt Lake City")]
    public void The_address_starts_at_the_house_number(string text, string expected) =>
        Assert.Equal(expected, ListingText.Read(new(null, "x", text, null)).Address);

    [Fact]
    public void A_page_title_wins_over_the_first_line() =>
        Assert.Equal("Loft", ListingText.Read(new("https://example.com/a", "Loft", "Menu\nHome", null)).Title);

    [Fact]
    public void Keeps_the_photo_from_the_page_or_its_data()
    {
        Assert.Equal("https://img.example.com/a.jpg",
            ListingText.Read(new(null, "x", "", null, "https://img.example.com/a.jpg")).ImageUrl);
        Assert.Equal("https://img.example.com/b.jpg",
            ListingText.Read(new(null, "x", "", ["{\"image\":[\"https://img.example.com/b.jpg\"]}"])).ImageUrl);
        Assert.Null(ListingText.Read(new(null, "x", "", null, "javascript:alert(1)")).ImageUrl);
    }

    [Theory]
    [InlineData("javascript:alert(1)")]
    [InlineData("data:text/html,x")]
    public void Keeps_only_web_links(string url) => Assert.Null(ListingText.WebUrl(url));
}

public class MatchingTests
{
    private static readonly Move Dogs = new() { NeedsDogs = true, Utilities = 200 };

    [Theory]
    [InlineData(Answer.Yes, Verdict.Match)]
    [InlineData(Answer.No, Verdict.Excluded)]
    [InlineData(Answer.Unknown, Verdict.NeedsChecking)]
    public void An_unknown_answer_does_not_pass_a_deal_breaker(Answer dogs, Verdict expected) =>
        Assert.Equal(expected, Matching.Judge(new() { Dogs = dogs, Rent = 900 }, Dogs, new()).Verdict);

    [Fact]
    public void Roommates_split_the_cost_and_each_need_a_bedroom()
    {
        var listing = new Listing { Rent = 2000, Beds = 2, Dogs = Answer.Yes };
        var one = Matching.Judge(listing, Dogs, new() { Roommates = 1, MaxPerPerson = 1100 });
        Assert.Equal((Verdict.Match, 1100), (one.Verdict, one.PerPerson));
        Assert.Equal(Verdict.Excluded, Matching.Judge(listing, Dogs, new() { Roommates = 2 }).Verdict);
    }

    [Fact]
    public void Pros_and_cons_compare_with_the_rest_of_the_group()
    {
        Result Of(int cost) => new(new Listing { Rent = cost }, Verdict.Match, cost, []);
        var compared = Comparison.Compare([Of(1000), Of(1400)]);
        Assert.Contains("$200 less per person than typical", compared[0].Pros);
        Assert.Contains("$200 more per person than typical", compared[1].Cons);
    }

    [Fact]
    public void A_feature_every_listing_shares_is_not_a_pro()
    {
        Result Of(Answer dogs, Answer parking) => new(new Listing { Dogs = dogs, Parking = parking }, Verdict.Match, null, []);
        var compared = Comparison.Compare([Of(Answer.Yes, Answer.Yes), Of(Answer.Yes, Answer.No)]);
        Assert.DoesNotContain(compared[0].Pros, p => p.Contains("dogs"));
        Assert.Contains("has parking, unlike some", compared[0].Pros);
        Assert.Contains("no parking, unlike some", compared[1].Cons);
    }
}

public class MorningCommuteTests
{
    // Salt Lake City: longitude -111.9 is taken as UTC-7.
    [Theory]
    [InlineData("2027-01-01T06:00:00Z", "2027-01-01T15:30:00Z")]  // Thursday 11pm local -> Friday 8:30
    [InlineData("2027-01-04T20:00:00Z", "2027-01-05T15:30:00Z")]  // Monday 1pm local -> Tuesday 8:30
    [InlineData("2027-01-08T20:00:00Z", "2027-01-11T15:30:00Z")]  // Friday 1pm local -> Monday 8:30
    public void Transit_is_asked_about_the_next_weekday_morning(string now, string expected) =>
        Assert.Equal(DateTime.Parse(expected).ToUniversalTime(),
            Distance.MorningCommute(DateTime.Parse(now).ToUniversalTime(), -111.9));
}
