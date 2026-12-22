using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Rentals.Web.Data.Migrations;

/// <inheritdoc />
public partial class _20261222030906_Initial : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "DataProtectionKeys",
            columns: table => new
            {
                Id = table.Column<int>(type: "integer", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                FriendlyName = table.Column<string>(type: "text", nullable: true),
                Xml = table.Column<string>(type: "text", nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_DataProtectionKeys", x => x.Id);
            });

        migrationBuilder.CreateTable(
            name: "Listings",
            columns: table => new
            {
                Id = table.Column<int>(type: "integer", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                UserId = table.Column<string>(type: "text", nullable: false),
                Title = table.Column<string>(type: "text", nullable: false),
                Url = table.Column<string>(type: "text", nullable: true),
                Address = table.Column<string>(type: "text", nullable: false),
                Rent = table.Column<int>(type: "integer", nullable: true),
                Beds = table.Column<double>(type: "double precision", nullable: true),
                Baths = table.Column<double>(type: "double precision", nullable: true),
                SquareFeet = table.Column<int>(type: "integer", nullable: true),
                Dogs = table.Column<int>(type: "integer", nullable: false),
                Cats = table.Column<int>(type: "integer", nullable: false),
                Parking = table.Column<int>(type: "integer", nullable: false),
                Laundry = table.Column<int>(type: "integer", nullable: false),
                Latitude = table.Column<double>(type: "double precision", nullable: true),
                Longitude = table.Column<double>(type: "double precision", nullable: true),
                LocatedUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                AddedUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_Listings", x => x.Id);
            });

        migrationBuilder.CreateTable(
            name: "Moves",
            columns: table => new
            {
                UserId = table.Column<string>(type: "text", nullable: false),
                NeedsDogs = table.Column<bool>(type: "boolean", nullable: false),
                NeedsCats = table.Column<bool>(type: "boolean", nullable: false),
                NeedsParking = table.Column<bool>(type: "boolean", nullable: false),
                NeedsLaundry = table.Column<bool>(type: "boolean", nullable: false),
                Utilities = table.Column<int>(type: "integer", nullable: false),
                WorkAddress = table.Column<string>(type: "text", nullable: false),
                WorkLatitude = table.Column<double>(type: "double precision", nullable: true),
                WorkLongitude = table.Column<double>(type: "double precision", nullable: true),
                WorkLocatedUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                TravelMode = table.Column<int>(type: "integer", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_Moves", x => x.UserId);
            });

        migrationBuilder.CreateTable(
            name: "Scenarios",
            columns: table => new
            {
                Id = table.Column<int>(type: "integer", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                UserId = table.Column<string>(type: "text", nullable: false),
                Name = table.Column<string>(type: "text", nullable: false),
                Roommates = table.Column<int>(type: "integer", nullable: false),
                MaxPerPerson = table.Column<int>(type: "integer", nullable: true),
                MinPerPerson = table.Column<int>(type: "integer", nullable: true),
                MinBeds = table.Column<double>(type: "double precision", nullable: true),
                MinBaths = table.Column<double>(type: "double precision", nullable: true),
                MaxMiles = table.Column<double>(type: "double precision", nullable: true),
                MaxMinutes = table.Column<int>(type: "integer", nullable: true),
                MinSquareFeet = table.Column<int>(type: "integer", nullable: true),
                Areas = table.Column<string>(type: "text", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_Scenarios", x => x.Id);
            });

        migrationBuilder.CreateIndex(
            name: "IX_Listings_UserId",
            table: "Listings",
            column: "UserId");

        migrationBuilder.CreateIndex(
            name: "IX_Scenarios_UserId",
            table: "Scenarios",
            column: "UserId");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "DataProtectionKeys");

        migrationBuilder.DropTable(
            name: "Listings");

        migrationBuilder.DropTable(
            name: "Moves");

        migrationBuilder.DropTable(
            name: "Scenarios");
    }
}
