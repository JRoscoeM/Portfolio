using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;

// Every statement here is built from the model's own table and column names, never from input.
#pragma warning disable EF1002

namespace Rentals.Web.Data;

/// <summary>
/// Brings the local SQLite file up to date with the model, so that changing the model doesn't lose
/// what has been saved while developing: new tables and columns are added. Postgres uses migrations instead.
/// </summary>
public static partial class LocalSchema
{
    public static void Upgrade(RentalsDb db)
    {
        db.Database.EnsureCreated();
        var tables = Names(db, "SELECT name AS Value FROM sqlite_master WHERE type = 'table'");

        // Names and types below come from the model, never from anyone's input.
        foreach (var statement in db.Database.GenerateCreateScript().Split(";", StringSplitOptions.TrimEntries))
        {
            var table = CreatesFor().Match(statement);
            if (table.Success && !tables.Contains(table.Groups[1].Value))
                db.Database.ExecuteSqlRaw(statement);
        }

        foreach (var entity in db.Model.GetEntityTypes())
        {
            var table = entity.GetTableName()!;
            var existing = Columns(db, table);
            foreach (var property in entity.GetProperties().Where(p => !existing.Contains(p.GetColumnName())))
            {
                var type = property.GetColumnType();
                var empty = property.IsNullable ? "NULL" : type == "TEXT" ? "NOT NULL DEFAULT ''" : "NOT NULL DEFAULT 0";
                db.Database.ExecuteSqlRaw($"ALTER TABLE \"{table}\" ADD COLUMN \"{property.GetColumnName()}\" {type} {empty}");
            }
        }

        MoveWorkToPlaces(db);
    }

    /// <summary>The work address used to live on the move. It becomes the first place, as in the Postgres migration.</summary>
    private static void MoveWorkToPlaces(RentalsDb db)
    {
        if (!Columns(db, "Moves").Contains("WorkAddress")) return;
        using var transaction = db.Database.BeginTransaction();
        db.Database.ExecuteSqlRaw("""
            INSERT INTO "Places" ("UserId", "Label", "Address", "Mode", "Importance", "Position", "Latitude", "Longitude", "LocatedUtc")
            SELECT "UserId", 'Work', "WorkAddress", "TravelMode", 5, 0, "WorkLatitude", "WorkLongitude", "WorkLocatedUtc"
            FROM "Moves" WHERE "WorkAddress" <> ''
            """);
        foreach (var column in new[] { "WorkAddress", "WorkLatitude", "WorkLongitude", "WorkLocatedUtc", "TravelMode" })
            db.Database.ExecuteSqlRaw($"ALTER TABLE \"Moves\" DROP COLUMN \"{column}\"");
        transaction.Commit();
    }

    private static HashSet<string> Columns(RentalsDb db, string table) =>
        Names(db, $"SELECT name AS Value FROM pragma_table_info('{table}')");

    private static HashSet<string> Names(RentalsDb db, string sql) =>
        db.Database.SqlQueryRaw<string>(sql).ToHashSet(StringComparer.OrdinalIgnoreCase);

    /// <summary>The table a CREATE TABLE or CREATE INDEX statement belongs to.</summary>
    [GeneratedRegex("""^CREATE (?:TABLE|(?:UNIQUE )?INDEX "[^"]+" ON) "([^"]+)" """)]
    private static partial Regex CreatesFor();
}
