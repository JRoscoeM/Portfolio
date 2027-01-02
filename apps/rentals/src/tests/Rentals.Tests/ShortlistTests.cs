using Rentals.Core;

namespace Rentals.Tests;

public class CostTests
{
    [Fact]
    public void The_full_monthly_cost_counts_only_what_applies()
    {
        var listing = new Listing { Rent = 2000, MonthlyFees = 50, ParkingFee = 75, PetRent = 40, Deposit = 1000, ApplicationFee = 45 };
        Assert.Equal(2050 + 200, Costs.Monthly(listing, new Move { Utilities = 200 }));
        Assert.Equal(2050 + 75 + 40 + 200, Costs.Monthly(listing, new Move { Utilities = 200, NeedsParking = true, NeedsDogs = true }));
        listing.UtilitiesIncluded = true;
        Assert.Equal(2050, Costs.Monthly(listing, new Move { Utilities = 200 }));
    }

    [Fact]
    public void Moving_in_splits_the_first_month_and_deposit_but_not_the_application_fee()
    {
        var listing = new Listing { Rent = 2000, Deposit = 1000, ApplicationFee = 45 };
        Assert.Equal(1500 + 45, Costs.MoveInPerPerson(listing, new Move(), roommates: 1));
        Assert.Null(Costs.MoveInPerPerson(new Listing { Deposit = 1000 }, new Move(), 0));
    }

    [Fact]
    public void Fees_count_against_the_budget()
    {
        var listing = new Listing { Rent = 2000, Beds = 2, MonthlyFees = 100 };
        var result = Matching.Judge(listing, new Move(), new Scenario { Roommates = 1, MaxPerPerson = 1000 });
        Assert.Equal((Verdict.Excluded, 1050), (result.Verdict, result.PerPerson));
    }

    [Fact]
    public void A_listing_passed_on_is_ruled_out_everywhere() =>
        Assert.Contains("you passed on it", Matching.Judge(new Listing { Status = Status.Passed }, new(), new()).Reasons);
}

public class ScoreboardTests
{
    private static readonly Place Work = new() { Id = 1, Label = "Work", Importance = 5 };
    private static readonly Place Gym = new() { Id = 2, Label = "Gym", Importance = 0 };

    private static Contender Make(string title, int? perPerson, int? sqft = 800, int? minutes = 20, Answer laundry = Answer.Unknown,
        int votes = 0, int? gym = null) =>
        new(new Listing { Title = title, SquareFeet = sqft, Laundry = laundry }, null, 1, perPerson, perPerson,
            minutes is null ? [] : [new Trip(Work, new(5, minutes)), .. gym is null ? Array.Empty<Trip>() : [new Trip(Gym, new(1, gym))]], votes);

    private static Dictionary<Criterion, int> Only(params (Criterion, int)[] weights) =>
        Enum.GetValues<Criterion>().ToDictionary(c => c, c => weights.FirstOrDefault(w => w.Item1 == c).Item2);

    [Fact]
    public void Each_criterion_runs_from_the_worst_to_the_best_on_the_shortlist()
    {
        var board = Scoreboard.Score([Make("A", 1000), Make("B", 1200), Make("C", 1400)], Only((Criterion.Cost, 5)));
        Assert.Equal([1.0, 0.5, 0.0], board.Select(s => s.Parts[Criterion.Cost]!.Value));
        Assert.Equal([100.0, 50.0, 0.0], board.Select(s => s.Score));
    }

    [Fact]
    public void An_unknown_counts_as_middling_and_its_best_case_is_shown()
    {
        var board = Scoreboard.Score([Make("A", 1000, laundry: Answer.No), Make("B", 1000, laundry: Answer.Unknown)],
            Only((Criterion.Laundry, 5)));
        Assert.Null(board[1].Parts[Criterion.Laundry]);
        Assert.Equal((50.0, 100.0), (board[1].Score, board[1].BestCase));
    }

    [Fact]
    public void What_nobody_knows_and_what_doesnt_matter_are_left_out()
    {
        // Nobody has laundry info and there are no votes, so only cost counts.
        var board = Scoreboard.Score([Make("A", 1000), Make("B", 1400)],
            Only((Criterion.Cost, 1), (Criterion.Laundry, 10), (Criterion.Votes, 10), (Criterion.Space, 0)));
        Assert.Equal([100.0, 0.0], board.Select(s => s.Score));
    }

    [Fact]
    public void Commutes_are_weighed_by_how_much_each_place_matters()
    {
        // The gym doesn't matter (importance 0), so being close to it doesn't help B.
        var board = Scoreboard.Score([Make("A", 1000, minutes: 10, gym: 30), Make("B", 1000, minutes: 30, gym: 5)],
            Only((Criterion.Commute, 5)));
        Assert.Equal([1.0, 0.0], board.Select(s => s.Parts[Criterion.Commute]!.Value));
    }

    [Fact]
    public void Best_value_means_nothing_else_is_both_cheaper_and_closer()
    {
        var board = Scoreboard.Score([Make("Cheap", 900, minutes: 30), Make("Close", 1300, minutes: 10), Make("Worse", 1400, minutes: 35),
            Make("Middle", 1000, minutes: 20)], Weights.Defaults);
        Assert.Equal([true, true, false, true], board.Select(s => s.Frontier));
    }

    [Fact]
    public void The_summary_names_the_leader_and_who_could_overtake_it()
    {
        var weights = Only((Criterion.Cost, 5), (Criterion.Laundry, 5));
        var board = Scoreboard.Score([Make("Bungalow", 1100, laundry: Answer.Yes), Make("Loft", 1000, laundry: Answer.Unknown),
            Make("Studio", 1300, laundry: Answer.No)], weights);
        var summary = Scoreboard.Summary(board, weights).Select(r => r.Listing + r.Text).ToList();
        Assert.Equal("Bungalow leads at your weights, with in-unit laundry.", summary[0]);
        Assert.Equal("Loft could take the lead. Find out its laundry before deciding.", summary[1]);
        Assert.Equal("Loft is the cheapest: $100 a month less per person than Bungalow.", summary[2]);
    }

    [Fact]
    public void Weights_are_saved_as_text_and_kept_in_range()
    {
        var read = Weights.Read("Cost:9;Space:40;Nonsense:3;Tour:x");
        Assert.Equal((9, 10, Weights.Defaults[Criterion.Tour]), (read[Criterion.Cost], read[Criterion.Space], read[Criterion.Tour]));
        Assert.Equal(read, Weights.Read(Weights.Write(read)));
    }
}

public class TourTests
{
    [Fact]
    public void A_custom_checklist_replaces_the_standard_one()
    {
        Assert.Equal(Tour.DefaultItems, Tour.Items(new Move()));
        Assert.Equal(["Bike storage", "Roof deck"], Tour.Items(new Move { Checklist = "Bike storage\n\n Roof deck \nBike storage" }));
    }

    [Fact]
    public void Answers_are_kept_only_for_items_on_the_list_and_scored()
    {
        var items = new[] { "Light", "Noise", "Water" };
        var listing = new Listing
        {
            TourAnswers = Tour.Save(new Dictionary<string, string?> { ["Light"] = "good", ["Noise"] = "bad", ["Water"] = "great", ["Pool"] = "good" }, items),
        };
        Assert.Equal(new Dictionary<string, string> { ["Light"] = "good", ["Noise"] = "bad" }, Tour.Answers(listing));
        Assert.Equal(0.5, Tour.Score(listing));
        Assert.Null(Tour.Score(new Listing()));
    }
}

public class CostTextTests
{
    [Fact]
    public void Reads_the_costs_besides_rent()
    {
        var listing = ListingText.Read(new(null, null, """
            $1,850/mo. Security deposit: $1,850. $45 application fee.
            Pet rent $35/mo. Covered parking $75/month. 12-month lease. Utilities included.
            """, null));
        Assert.Equal((1850, 1850, 45, 35, 75, 12, true),
            (listing.Rent, listing.Deposit, listing.ApplicationFee, listing.PetRent, listing.ParkingFee, listing.LeaseMonths, listing.UtilitiesIncluded));
    }

    [Fact]
    public void Tenant_paid_utilities_are_not_included() =>
        Assert.False(ListingText.Read(new(null, null, "$1,500/mo. Tenant pays all utilities.", null)).UtilitiesIncluded);
}
