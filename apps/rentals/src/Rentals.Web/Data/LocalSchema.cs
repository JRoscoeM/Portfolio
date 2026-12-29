using Microsoft.EntityFrameworkCore;

namespace Rentals.Web.Data;

/// <summary>
/// Adds newly introduced columns to the local SQLite file, so that changing the model doesn't lose
/// what has been saved while developing. Postgres uses migrations instead.
/// </summary>
public static class LocalSchema
{
    public static void Upgrade(RentalsDb db)
    {
        db.Database.EnsureCreated();
        foreach (var entity in db.Model.GetEntityTypes())
        {
            var table = entity.GetTableName()!;
            var existing = db.Database
                .SqlQueryRaw<string>("SELECT name AS Value FROM pragma_table_info({0})", table)
                .ToHashSet(StringComparer.OrdinalIgnoreCase);
            foreach (var property in entity.GetProperties().Where(p => !existing.Contains(p.GetColumnName())))
            {
                var type = property.GetColumnType();
                var empty = property.IsNullable ? "NULL" : type == "TEXT" ? "NOT NULL DEFAULT ''" : "NOT NULL DEFAULT 0";
                // Names and types come from the model, never from anyone's input.
                var sql = $"ALTER TABLE \"{table}\" ADD COLUMN \"{property.GetColumnName()}\" {type} {empty}";
                db.Database.ExecuteSqlRaw(sql);
            }
        }
    }
}
