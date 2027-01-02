using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Rentals.Web.Data.Migrations;

/// <inheritdoc />
public partial class _20270102002108_ShortlistPlacesSharing : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(
            name: "Weights",
            table: "Moves",
            type: "text",
            nullable: false,
            defaultValue: "");

        migrationBuilder.AddColumn<string>(
            name: "Checklist",
            table: "Moves",
            type: "text",
            nullable: false,
            defaultValue: "");

        migrationBuilder.AddColumn<int>(
            name: "ApplicationFee",
            table: "Listings",
            type: "integer",
            nullable: true);

        migrationBuilder.AddColumn<DateOnly>(
            name: "AvailableOn",
            table: "Listings",
            type: "date",
            nullable: true);

        migrationBuilder.AddColumn<int>(
            name: "Deposit",
            table: "Listings",
            type: "integer",
            nullable: true);

        migrationBuilder.AddColumn<int>(
            name: "LeaseMonths",
            table: "Listings",
            type: "integer",
            nullable: true);

        migrationBuilder.AddColumn<int>(
            name: "MonthlyFees",
            table: "Listings",
            type: "integer",
            nullable: true);

        migrationBuilder.AddColumn<string>(
            name: "Notes",
            table: "Listings",
            type: "text",
            nullable: false,
            defaultValue: "");

        migrationBuilder.AddColumn<int>(
            name: "ParkingFee",
            table: "Listings",
            type: "integer",
            nullable: true);

        migrationBuilder.AddColumn<int>(
            name: "PetRent",
            table: "Listings",
            type: "integer",
            nullable: true);

        migrationBuilder.AddColumn<int>(
            name: "Status",
            table: "Listings",
            type: "integer",
            nullable: false,
            defaultValue: 0);

        migrationBuilder.AddColumn<DateTime>(
            name: "StatusUtc",
            table: "Listings",
            type: "timestamp with time zone",
            nullable: true);

        migrationBuilder.AddColumn<string>(
            name: "TourAnswers",
            table: "Listings",
            type: "text",
            nullable: false,
            defaultValue: "");

        migrationBuilder.AddColumn<DateTime>(
            name: "TourAt",
            table: "Listings",
            type: "timestamp without time zone",
            nullable: true);

        migrationBuilder.AddColumn<bool>(
            name: "UtilitiesIncluded",
            table: "Listings",
            type: "boolean",
            nullable: false,
            defaultValue: false);

        migrationBuilder.CreateTable(
            name: "Members",
            columns: table => new
            {
                Id = table.Column<int>(type: "integer", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                MoveId = table.Column<string>(type: "text", nullable: false),
                UserId = table.Column<string>(type: "text", nullable: true),
                Email = table.Column<string>(type: "text", nullable: false),
                Name = table.Column<string>(type: "text", nullable: false),
                IsOwner = table.Column<bool>(type: "boolean", nullable: false),
                AddedUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_Members", x => x.Id);
            });

        migrationBuilder.CreateTable(
            name: "Places",
            columns: table => new
            {
                Id = table.Column<int>(type: "integer", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                UserId = table.Column<string>(type: "text", nullable: false),
                Label = table.Column<string>(type: "text", nullable: false),
                Address = table.Column<string>(type: "text", nullable: false),
                Mode = table.Column<int>(type: "integer", nullable: false),
                Importance = table.Column<int>(type: "integer", nullable: false),
                Position = table.Column<int>(type: "integer", nullable: false),
                Latitude = table.Column<double>(type: "double precision", nullable: true),
                Longitude = table.Column<double>(type: "double precision", nullable: true),
                LocatedUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_Places", x => x.Id);
            });

        migrationBuilder.CreateTable(
            name: "Votes",
            columns: table => new
            {
                Id = table.Column<int>(type: "integer", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                ListingId = table.Column<int>(type: "integer", nullable: false),
                UserId = table.Column<string>(type: "text", nullable: false),
                Value = table.Column<int>(type: "integer", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_Votes", x => x.Id);
                table.ForeignKey(
                    name: "FK_Votes_Listings_ListingId",
                    column: x => x.ListingId,
                    principalTable: "Listings",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateIndex(
            name: "IX_Members_Email",
            table: "Members",
            column: "Email");

        migrationBuilder.CreateIndex(
            name: "IX_Members_MoveId",
            table: "Members",
            column: "MoveId");

        migrationBuilder.CreateIndex(
            name: "IX_Members_UserId",
            table: "Members",
            column: "UserId");

        migrationBuilder.CreateIndex(
            name: "IX_Places_UserId",
            table: "Places",
            column: "UserId");

        migrationBuilder.CreateIndex(
            name: "IX_Votes_ListingId_UserId",
            table: "Votes",
            columns: new[] { "ListingId", "UserId" },
            unique: true);

        // The work address becomes the first place, before its old columns go.
        migrationBuilder.Sql("""
            INSERT INTO "Places" ("UserId", "Label", "Address", "Mode", "Importance", "Position", "Latitude", "Longitude", "LocatedUtc")
            SELECT "UserId", 'Work', "WorkAddress", "TravelMode", 5, 0, "WorkLatitude", "WorkLongitude", "WorkLocatedUtc"
            FROM "Moves" WHERE "WorkAddress" <> '';
            """);

        migrationBuilder.DropColumn(
            name: "TravelMode",
            table: "Moves");

        migrationBuilder.DropColumn(
            name: "WorkLatitude",
            table: "Moves");

        migrationBuilder.DropColumn(
            name: "WorkLocatedUtc",
            table: "Moves");

        migrationBuilder.DropColumn(
            name: "WorkLongitude",
            table: "Moves");

        migrationBuilder.DropColumn(
            name: "WorkAddress",
            table: "Moves");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "Members");

        migrationBuilder.DropTable(
            name: "Places");

        migrationBuilder.DropTable(
            name: "Votes");

        migrationBuilder.DropColumn(
            name: "Checklist",
            table: "Moves");

        migrationBuilder.DropColumn(
            name: "ApplicationFee",
            table: "Listings");

        migrationBuilder.DropColumn(
            name: "AvailableOn",
            table: "Listings");

        migrationBuilder.DropColumn(
            name: "Deposit",
            table: "Listings");

        migrationBuilder.DropColumn(
            name: "LeaseMonths",
            table: "Listings");

        migrationBuilder.DropColumn(
            name: "MonthlyFees",
            table: "Listings");

        migrationBuilder.DropColumn(
            name: "Notes",
            table: "Listings");

        migrationBuilder.DropColumn(
            name: "ParkingFee",
            table: "Listings");

        migrationBuilder.DropColumn(
            name: "PetRent",
            table: "Listings");

        migrationBuilder.DropColumn(
            name: "Status",
            table: "Listings");

        migrationBuilder.DropColumn(
            name: "StatusUtc",
            table: "Listings");

        migrationBuilder.DropColumn(
            name: "TourAnswers",
            table: "Listings");

        migrationBuilder.DropColumn(
            name: "TourAt",
            table: "Listings");

        migrationBuilder.DropColumn(
            name: "UtilitiesIncluded",
            table: "Listings");

        migrationBuilder.DropColumn(
            name: "Weights",
            table: "Moves");

        migrationBuilder.AddColumn<string>(
            name: "WorkAddress",
            table: "Moves",
            type: "text",
            nullable: false,
            defaultValue: "");

        migrationBuilder.AddColumn<int>(
            name: "TravelMode",
            table: "Moves",
            type: "integer",
            nullable: false,
            defaultValue: 0);

        migrationBuilder.AddColumn<double>(
            name: "WorkLatitude",
            table: "Moves",
            type: "double precision",
            nullable: true);

        migrationBuilder.AddColumn<DateTime>(
            name: "WorkLocatedUtc",
            table: "Moves",
            type: "timestamp with time zone",
            nullable: true);

        migrationBuilder.AddColumn<double>(
            name: "WorkLongitude",
            table: "Moves",
            type: "double precision",
            nullable: true);
    }
}
