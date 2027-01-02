namespace Rentals.Core;

/// <summary>
/// A listing as it would be lived in: under one category (its roommates and budget), or, when there are
/// no categories, alone. "This or that" compares these, so the same home alone and with a roommate
/// are two different options.
/// </summary>
public readonly record struct OptionKey(int ListingId, int? ScenarioId)
{
    public override string ToString() => $"{ListingId}:{ScenarioId}";

    public static OptionKey? Parse(string? text)
    {
        var parts = (text ?? "").Split(':');
        if (parts.Length != 2 || !int.TryParse(parts[0], out var listing)) return null;
        if (parts[1].Length == 0) return new(listing, null);
        return int.TryParse(parts[1], out var scenario) ? new(listing, scenario) : null;
    }
}

/// <summary>One "this or that": which of two options someone would rather have, or that they're too close to call.</summary>
public class Pick
{
    public int Id { get; set; }
    /// <summary>The move it belongs to: its owner's account id.</summary>
    public string UserId { get; set; } = "";
    /// <summary>Who picked: the owner or a roommate.</summary>
    public string ChooserId { get; set; } = "";
    public int WinnerId { get; set; }
    public int? WinnerScenarioId { get; set; }
    public int LoserId { get; set; }
    public int? LoserScenarioId { get; set; }
    /// <summary>Too close to call: neither won.</summary>
    public bool Tie { get; set; }
    public DateTime AddedUtc { get; set; } = DateTime.UtcNow;

    public OptionKey Winner => new(WinnerId, WinnerScenarioId);
    public OptionKey Loser => new(LoserId, LoserScenarioId);
}

/// <param name="Won">Ties count half.</param>
public record PickRecord(double Won, int Played);

/// <summary>Turns picks into a ranking, and chooses the pair that will teach the ranking most.</summary>
public static class Ranking
{
    /// <summary>Picks each option needs before the ranking is worth trusting.</summary>
    public const int Settled = 3;

    /// <summary>
    /// Bradley–Terry strengths on a log scale, 0 being average. Each option starts with one imaginary
    /// win and one loss against an average option, so two or three picks can't make anything
    /// infinitely good or bad, and options nobody has picked yet sit in the middle.
    /// </summary>
    public static Dictionary<OptionKey, double> Strengths(IReadOnlyCollection<OptionKey> options, IReadOnlyList<Pick> picks)
    {
        var games = Games(options, picks);
        var wins = options.ToDictionary(o => o, _ => 1.0);
        foreach (var pick in games)
        {
            wins[pick.Winner] += pick.Tie ? 0.5 : 1;
            if (pick.Tie) wins[pick.Loser] += 0.5;
        }
        var strength = options.ToDictionary(o => o, _ => 1.0);
        for (var round = 0; round < 200; round++)
        {
            // Hunter's MM update: wins over the sum, across games played, of 1 / (own + opponent's strength).
            var next = options.ToDictionary(o => o, o =>
                wins[o] / (2 / (strength[o] + 1) + games.Where(g => g.Winner == o || g.Loser == o)
                    .Sum(g => 1 / (strength[g.Winner] + strength[g.Loser]))));
            var mean = Math.Exp(next.Values.Average(Math.Log));
            foreach (var option in options) strength[option] = next[option] / mean;
        }
        return strength.ToDictionary(s => s.Key, s => Math.Log(s.Value));
    }

    public static Dictionary<OptionKey, PickRecord> Records(IReadOnlyCollection<OptionKey> options, IReadOnlyList<Pick> picks)
    {
        var games = Games(options, picks);
        return options.ToDictionary(o => o, o => new PickRecord(
            games.Sum(g => g.Winner == o ? (g.Tie ? 0.5 : 1) : g.Loser == o && g.Tie ? 0.5 : 0),
            games.Count(g => g.Winner == o || g.Loser == o)));
    }

    /// <summary>
    /// The next pair to show: one of the least-picked options, against the option closest to it in
    /// strength that it has met least often. Two picks in three are between homes with the same number
    /// of people, where sharing affects both alike, so they show what matters about a home; the third
    /// is between different numbers. Every sixth asks about one home with two different numbers of
    /// people, which shows what sharing is worth to you; otherwise a home is never paired with itself.
    /// Null with fewer than two options.
    /// </summary>
    /// <param name="people">How many people would live there for an option. Two categories with the same
    /// number of people cost the same each, so the same home under both is one option, not two.</param>
    public static (OptionKey A, OptionKey B)? NextPair(IReadOnlyList<OptionKey> options, IReadOnlyList<Pick> picks,
        IReadOnlyDictionary<OptionKey, double> strengths, Random random, (OptionKey, OptionKey)? avoid = null,
        Func<OptionKey, int>? people = null)
    {
        people ??= _ => 1;
        if (options.Count < 2) return null;
        var games = Games(options, picks);
        var played = options.ToDictionary(o => o, o => games.Count(g => g.Winner == o || g.Loser == o));
        var fewest = played.Values.Min();
        var first = options.Where(o => played[o] <= fewest + 1).OrderBy(o => played[o] + random.NextDouble()).First();

        bool Avoided(OptionKey other) => avoid is var (x, y) && ((x == first && y == other) || (x == other && y == first));
        int Met(OptionKey other) => games.Count(g => (g.Winner == first && g.Loser == other) || (g.Winner == other && g.Loser == first));
        // The same home with the same number of people is the same option under another name: never shown.
        var candidates = options.Where(o => o != first && !(options.Count > 2 && Avoided(o))
            && !(o.ListingId == first.ListingId && people(o) == people(first))).ToList();
        // The same home lived another way is only ever shown on purpose, as its own question.
        var sameHome = candidates.Where(o => o.ListingId == first.ListingId).ToList();
        var others = candidates.Where(o => o.ListingId != first.ListingId).ToList();
        var within = others.Where(o => people(o) == people(first)).ToList();
        var across = others.Where(o => people(o) != people(first)).ToList();
        var pool = SameHomeTurn(picks.Count) && sameHome.Count > 0 ? sameHome
            : picks.Count % 3 < 2 && within.Count > 0 ? within
            : across.Count > 0 ? across
            : others.Count > 0 ? others
            : sameHome;
        var second = pool
            .OrderBy(o => Math.Abs(strengths.GetValueOrDefault(first) - strengths.GetValueOrDefault(o))
                + 1.5 * Met(o)
                + 0.3 * random.NextDouble())
            .Select(o => (OptionKey?)o).FirstOrDefault();
        return second is OptionKey other ? (first, other) : null;
    }

    /// <summary>Every sixth pick asks about the same home lived two ways, when there is one to ask about.</summary>
    public static bool SameHomeTurn(int picksMade) => picksMade % 6 == 2;

    /// <summary>Picks between options that still exist.</summary>
    private static List<Pick> Games(IReadOnlyCollection<OptionKey> options, IReadOnlyList<Pick> picks)
    {
        var set = options.ToHashSet();
        return picks.Where(p => p.Winner != p.Loser && set.Contains(p.Winner) && set.Contains(p.Loser)).ToList();
    }
}

/// <summary>What someone's picks say they value.</summary>
/// <param name="Weights">Suggested slider values, only for what the picks show clearly.</param>
/// <param name="Unclear">What the picks could show, but don't clearly yet: no sign these matter.</param>
/// <param name="Picks">The picks it rests on: decisive ones between homes with the same number of people.</param>
public record Learned(IReadOnlyDictionary<Criterion, int> Weights, IReadOnlyList<Criterion> Unclear, int Picks);

/// <summary>
/// Learns weights from picks: a logistic model of "A beat B" on the difference between their scaled
/// criteria (as on the scoreboard, 0 worst to 1 best).
/// </summary>
/// <remarks>
/// Only picks between homes with the same number of people are used. Otherwise sharing divides both
/// the cost and the space by the number of people, so "cheaper each", "smaller each" and "shared" all
/// move together and no model can tell which one a pick was about. What a category is worth comes from
/// <see cref="SameHome"/> instead, which needs no model.
/// </remarks>
public static class Learning
{
    /// <summary>Decisive picks between homes with the same number of people needed before suggesting anything.</summary>
    public const int Enough = 8;

    public static readonly Criterion[] Learnable =
        [Criterion.Cost, Criterion.MoveIn, Criterion.Space, Criterion.Commute, Criterion.Parking, Criterion.Laundry, Criterion.Tour];

    /// <summary>Picks that count towards learning weights: between different homes with the same number of people.</summary>
    public static IEnumerable<Pick> Usable(IEnumerable<Pick> picks, Func<OptionKey, int> people) =>
        picks.Where(p => p.WinnerId != p.LoserId && people(p.Winner) == people(p.Loser));

    /// <param name="scored">Every option, scored together so each criterion is scaled over all of them.</param>
    /// <returns>Null until there are enough picks.</returns>
    public static Learned? Learn(IReadOnlyDictionary<OptionKey, Scored> scored, IReadOnlyList<Pick> picks)
    {
        var games = Usable(picks.Where(p => scored.ContainsKey(p.Winner) && scored.ContainsKey(p.Loser)),
            o => scored[o].Contender.People).ToList();
        var decisive = games.Count(g => !g.Tie);
        if (decisive < Enough) return null;

        // Only criteria that vary can be learned. One that is nearly a copy of another already included
        // would split the credit between them, so it's left out.
        var criteria = new List<Criterion>();
        foreach (var c in Learnable.Where(c => scored.Values.Select(s => s.Parts[c]).OfType<double>().Distinct().Count() > 1))
            if (!criteria.Any(kept => Math.Abs(Correlation(scored.Values, kept, c)) > 0.97)) criteria.Add(c);
        double[] Features(OptionKey o) => criteria.Select(c => scored[o].Parts[c] ?? 0.5).ToArray();

        // Each game from the winner's side. A tie is a half: its likelihood ½·log σ(z) + ½·log σ(−z) has
        // the gradient ½ − σ(z), which pulls the two options together.
        var rows = games.Select(g => (g.WinnerId, g.LoserId,
            Diff: Features(g.Winner).Zip(Features(g.Loser), (x, y) => x - y).ToArray(), Weight: g.Tie ? 0.5 : 1.0)).ToList();
        var w = Fit(rows.Select(x => (x.Diff, x.Weight)).ToList(), criteria.Count);

        // A weight counts only if it stays clearly positive when refitted on homes drawn again at random
        // (a bootstrap over homes, not picks). With a handful of homes, whatever happens to set them apart
        // (the cheap ones being close, say) looks like a preference; leaving different homes out shows
        // whether it holds.
        var homes = rows.SelectMany(x => new[] { x.WinnerId, x.LoserId }).Distinct().ToList();
        var random = new Random(1);
        var resampled = Enumerable.Range(0, 40).Select(_ =>
        {
            var drawn = Enumerable.Range(0, homes.Count).Select(_ => homes[random.Next(homes.Count)]).ToHashSet();
            var kept = rows.Where(x => drawn.Contains(x.WinnerId) && drawn.Contains(x.LoserId)).Select(x => (x.Diff, x.Weight)).ToList();
            // Too few picks left to say anything: this draw doesn't count either way.
            return kept.Count >= 4 ? Fit(kept, criteria.Count) : null;
        }).OfType<double[]>().ToList();
        var clear = criteria.Select((_, i) => resampled.Count >= 10 && resampled.Count(f => f[i] > 0.05) >= 0.8 * resampled.Count).ToArray();

        // Sliders: the strongest becomes 10.
        var strongest = criteria.Select((_, i) => clear[i] ? w[i] : 0).DefaultIfEmpty(0).Max();
        var weights = strongest <= 0 ? new Dictionary<Criterion, int>()
            : criteria.Select((c, i) => (c, i)).Where(x => clear[x.i])
                .ToDictionary(x => x.c, x => Math.Max(1, (int)Math.Round(Weights.Most * w[x.i] / strongest)));
        return new Learned(weights, criteria.Where((_, i) => !clear[i]).ToList(), decisive);
    }

    /// <summary>
    /// Logistic regression by proximal gradient ascent, with weights kept at zero or above (preferring the
    /// worse of something isn't a weight) and an L1 penalty. The penalty gives the credit to the fewest
    /// criteria that explain the picks: where rent and move-in cost go together, the picks are explained
    /// by one, not shared between both.
    /// </summary>
    private static double[] Fit(IReadOnlyList<(double[] Diff, double Weight)> rows, int size)
    {
        var w = new double[size];
        const double rate = 0.5, penalty = 0.02;
        for (var step = 0; step < 800; step++)
        {
            var gradient = new double[size];
            foreach (var (diff, weight) in rows)
            {
                var z = 0.0;
                for (var i = 0; i < size; i++) z += w[i] * diff[i];
                // 1 − σ(z) for a win; ½ − σ(z) for a tie.
                var error = weight - 1 / (1 + Math.Exp(-z));
                for (var i = 0; i < size; i++) gradient[i] += error * diff[i];
            }
            for (var i = 0; i < size; i++) w[i] = Math.Max(0, w[i] + rate * gradient[i] / rows.Count - rate * penalty);
        }
        return w;
    }

    /// <summary>
    /// How closely two criteria move together among options in the same category, unknowns left out.
    /// Measured among options with the same number of people and pooled, since that's where the weights
    /// are learned: otherwise sharing makes cost and space look like copies of each other.
    /// </summary>
    private static double Correlation(IEnumerable<Scored> options, Criterion x, Criterion y)
    {
        var centered = options.Where(s => s.Parts[x] is not null && s.Parts[y] is not null)
            .GroupBy(s => s.Contender.People)
            .SelectMany(g =>
            {
                var (mx, my) = (g.Average(s => s.Parts[x]!.Value), g.Average(s => s.Parts[y]!.Value));
                return g.Select(s => (X: s.Parts[x]!.Value - mx, Y: s.Parts[y]!.Value - my));
            }).ToList();
        if (centered.Count < 3) return 0;
        var spread = Math.Sqrt(centered.Sum(p => p.X * p.X) * centered.Sum(p => p.Y * p.Y));
        return spread == 0 ? 0 : centered.Sum(p => p.X * p.Y) / spread;
    }
}

/// <summary>
/// What choosing between the same home lived two ways says: which way was chosen, and at what difference
/// in cost each. Read straight from the picks, with no model.
/// </summary>
/// <param name="Dearer">The category that cost more each when they were compared (usually living with fewer people).</param>
/// <param name="Cheaper">The other one.</param>
/// <param name="ChoseDearer">How many times the dearer way was chosen.</param>
/// <param name="Times">Decisive picks between the two, for the same home.</param>
/// <param name="MostPaid">The largest difference each, a month, accepted by choosing the dearer way.</param>
/// <param name="Declined">The smallest difference declined by choosing the cheaper way.</param>
public record SameHome(int Dearer, int Cheaper, int ChoseDearer, int Times, int? MostPaid, int? Declined)
{
    /// <summary>Each pair of categories compared on the same home, with what was chosen.</summary>
    /// <param name="cost">Cost each, a month, for an option; null when not known.</param>
    public static IReadOnlyList<SameHome> From(IEnumerable<Pick> picks, Func<OptionKey, int?> cost)
    {
        var found = new List<(int Dearer, int Cheaper, bool ChoseDearer, int Difference)>();
        foreach (var p in picks.Where(p => !p.Tie && p.WinnerId == p.LoserId && p.WinnerScenarioId is int && p.LoserScenarioId is int
                     && p.WinnerScenarioId != p.LoserScenarioId))
        {
            if (cost(p.Winner) is not int won || cost(p.Loser) is not int lost || won == lost) continue;
            var choseDearer = won > lost;
            var (dearer, cheaper) = choseDearer ? (p.WinnerScenarioId!.Value, p.LoserScenarioId!.Value) : (p.LoserScenarioId!.Value, p.WinnerScenarioId!.Value);
            found.Add((dearer, cheaper, choseDearer, Math.Abs(won - lost)));
        }
        // The same two categories can be dearer either way round for different homes; group them as a pair.
        return found.GroupBy(f => (Math.Min(f.Dearer, f.Cheaper), Math.Max(f.Dearer, f.Cheaper)))
            .Select(g =>
            {
                // Name the pair by which way was usually the dearer.
                var dearer = g.GroupBy(f => f.Dearer).MaxBy(d => d.Count())!.Key;
                var cheaper = dearer == g.Key.Item1 ? g.Key.Item2 : g.Key.Item1;
                var same = g.Where(f => f.Dearer == dearer).ToList();
                return new SameHome(dearer, cheaper, same.Count(f => f.ChoseDearer), same.Count,
                    same.Where(f => f.ChoseDearer).Select(f => (int?)f.Difference).Max(),
                    same.Where(f => !f.ChoseDearer).Select(f => (int?)f.Difference).Min());
            }).ToList();
    }
}
