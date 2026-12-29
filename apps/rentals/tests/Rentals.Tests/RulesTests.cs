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
}
