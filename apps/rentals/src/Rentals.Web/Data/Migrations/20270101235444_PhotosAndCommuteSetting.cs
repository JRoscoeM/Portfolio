using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Rentals.Web.Data.Migrations;

/// <inheritdoc />
public partial class _20270101235444_PhotosAndCommuteSetting : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<bool>(
            name: "CommuteTimes",
            table: "Moves",
            type: "boolean",
            nullable: false,
            defaultValue: false);

        migrationBuilder.AddColumn<string>(
            name: "ImageUrl",
            table: "Listings",
            type: "text",
            nullable: true);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(
            name: "CommuteTimes",
            table: "Moves");

        migrationBuilder.DropColumn(
            name: "ImageUrl",
            table: "Listings");
    }
}
