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
    /// <summary>Keys that sign cookies and forms. Kept here because a container's disk is temporary.</summary>
    public DbSet<DataProtectionKey> DataProtectionKeys => Set<DataProtectionKey>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        model.Entity<Move>().HasKey(m => m.UserId);
        model.Entity<Scenario>().HasIndex(s => s.UserId);
        model.Entity<Listing>().HasIndex(l => l.UserId);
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
