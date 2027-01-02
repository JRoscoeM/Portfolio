using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;
using Rentals.Core;

namespace Rentals.Web.Data;

public class RentalsDb(DbContextOptions<RentalsDb> options) : DbContext(options), IDataProtectionKeyContext
{
    public DbSet<Move> Moves => Set<Move>();
    public DbSet<Scenario> Scenarios => Set<Scenario>();
    public DbSet<Listing> Listings => Set<Listing>();
    public DbSet<Place> Places => Set<Place>();
    public DbSet<Member> Members => Set<Member>();
    public DbSet<Vote> Votes => Set<Vote>();
    public DbSet<Pick> Picks => Set<Pick>();
    /// <summary>Keys that sign cookies and forms. Kept here because a container's disk is temporary.</summary>
    public DbSet<DataProtectionKey> DataProtectionKeys => Set<DataProtectionKey>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        model.Entity<Move>().HasKey(m => m.UserId);
        model.Entity<Scenario>().HasIndex(s => s.UserId);
        model.Entity<Listing>().HasIndex(l => l.UserId);
        model.Entity<Place>().HasIndex(p => p.UserId);
        model.Entity<Member>().HasIndex(m => m.MoveId);
        model.Entity<Member>().HasIndex(m => m.UserId);
        model.Entity<Member>().HasIndex(m => m.Email);
        model.Entity<Vote>().HasIndex(v => new { v.ListingId, v.UserId }).IsUnique();
        model.Entity<Vote>().HasOne<Listing>().WithMany().HasForeignKey(v => v.ListingId).OnDelete(DeleteBehavior.Cascade);
        // A pick goes with either listing or either category it was about.
        model.Entity<Pick>().HasIndex(p => p.UserId);
        model.Entity<Pick>().HasOne<Listing>().WithMany().HasForeignKey(p => p.WinnerId).OnDelete(DeleteBehavior.Cascade);
        model.Entity<Pick>().HasOne<Listing>().WithMany().HasForeignKey(p => p.LoserId).OnDelete(DeleteBehavior.Cascade);
        model.Entity<Pick>().HasOne<Scenario>().WithMany().HasForeignKey(p => p.WinnerScenarioId).OnDelete(DeleteBehavior.Cascade);
        model.Entity<Pick>().HasOne<Scenario>().WithMany().HasForeignKey(p => p.LoserScenarioId).OnDelete(DeleteBehavior.Cascade);
        // A tour time is local to the home, as typed; Postgres would otherwise insist on UTC.
        if (Database.IsNpgsql())
            model.Entity<Listing>().Property(l => l.TourAt).HasColumnType("timestamp without time zone");
    }
}

/// <summary>Lets `dotnet ef` write Postgres migrations without a running app or database.</summary>
public class MigrationFactory : IDesignTimeDbContextFactory<RentalsDb>
{
    public RentalsDb CreateDbContext(string[] args) => new(new DbContextOptionsBuilder<RentalsDb>()
        // Migrations use the direct address, not the pooled one.
        .UseNpgsql(Environment.GetEnvironmentVariable("ConnectionStrings__Rentals")
            ?? Connection.FromUrl(Environment.GetEnvironmentVariable("DATABASE_URL_UNPOOLED"))
            ?? "Host=localhost;Database=rentals")
        .Options);
}
