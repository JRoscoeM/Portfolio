using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace Rentals.Tests;

/// <summary>The app for tests, blind to the developer's own secrets so it never calls Google for real.</summary>
public static class TestApp
{
    public static WebApplicationFactory<Program> Create(string database) =>
        new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Development").UseSetting("SqlitePath", database);
            foreach (var secret in new[]
                     {
                         "Authentication:Google:ClientId", "Authentication:Google:ClientSecret", "GoogleMaps:ApiKey",
                         "AllowedEmails", "PublicOrigin", "ConnectionStrings:Rentals", "DATABASE_URL",
                     })
                builder.UseSetting(secret, "");
        });
}
