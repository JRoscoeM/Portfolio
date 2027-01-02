using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Rentals.Web.Data.Migrations;

/// <inheritdoc />
public partial class _20270102005340_ThisOrThatPicks : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "Picks",
            columns: table => new
            {
                Id = table.Column<int>(type: "integer", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                UserId = table.Column<string>(type: "text", nullable: false),
                ChooserId = table.Column<string>(type: "text", nullable: false),
                WinnerId = table.Column<int>(type: "integer", nullable: false),
                WinnerScenarioId = table.Column<int>(type: "integer", nullable: true),
                LoserId = table.Column<int>(type: "integer", nullable: false),
                LoserScenarioId = table.Column<int>(type: "integer", nullable: true),
                Tie = table.Column<bool>(type: "boolean", nullable: false),
                AddedUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_Picks", x => x.Id);
                table.ForeignKey(
                    name: "FK_Picks_Listings_LoserId",
                    column: x => x.LoserId,
                    principalTable: "Listings",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
                table.ForeignKey(
                    name: "FK_Picks_Listings_WinnerId",
                    column: x => x.WinnerId,
                    principalTable: "Listings",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
                table.ForeignKey(
                    name: "FK_Picks_Scenarios_LoserScenarioId",
                    column: x => x.LoserScenarioId,
                    principalTable: "Scenarios",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
                table.ForeignKey(
                    name: "FK_Picks_Scenarios_WinnerScenarioId",
                    column: x => x.WinnerScenarioId,
                    principalTable: "Scenarios",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateIndex(
            name: "IX_Picks_LoserId",
            table: "Picks",
            column: "LoserId");

        migrationBuilder.CreateIndex(
            name: "IX_Picks_LoserScenarioId",
            table: "Picks",
            column: "LoserScenarioId");

        migrationBuilder.CreateIndex(
            name: "IX_Picks_UserId",
            table: "Picks",
            column: "UserId");

        migrationBuilder.CreateIndex(
            name: "IX_Picks_WinnerId",
            table: "Picks",
            column: "WinnerId");

        migrationBuilder.CreateIndex(
            name: "IX_Picks_WinnerScenarioId",
            table: "Picks",
            column: "WinnerScenarioId");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "Picks");
    }
}
