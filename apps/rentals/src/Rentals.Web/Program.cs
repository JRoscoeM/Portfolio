using System.Security.Claims;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authentication.Google;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Rentals.Web;
using Rentals.Web.Data;
using Rentals.Web.Maps;

var builder = WebApplication.CreateBuilder(args);
var config = builder.Configuration;
var development = builder.Environment.IsDevelopment();

// Vercel says which port to listen on.
if (Environment.GetEnvironmentVariable("PORT") is { Length: > 0 } port)
    builder.WebHost.UseUrls($"http://0.0.0.0:{port}");

// Vercel's Neon integration provides DATABASE_URL.
var connection = config.GetConnectionString("Rentals") ?? Connection.FromUrl(config["DATABASE_URL"]);
var sqlite = string.IsNullOrEmpty(connection);
if (sqlite && !development)
    throw new InvalidOperationException("Set DATABASE_URL or ConnectionStrings__Rentals to the Neon database.");
builder.Services.AddDbContext<RentalsDb>(options =>
{
    if (sqlite) options.UseSqlite(config["SqlitePath"] is { } path ? $"Data Source={path}" : "Data Source=rentals.db");
    else options.UseNpgsql(connection);
});
builder.Services.AddDataProtection().PersistKeysToDbContext<RentalsDb>().SetApplicationName("Rentals");

// A blank optional box arrives as null; without this, every text property would be required.
builder.Services.AddRazorPages()
    .AddMvcOptions(options => options.SuppressImplicitRequiredAttributeForNonNullableReferenceTypes = true);
builder.Services.AddHttpClient<IMaps, GoogleMaps>(client => client.Timeout = TimeSpan.FromSeconds(8));
builder.Services.AddScoped<Commutes>();
// Request logs include addresses, and the geocoding address carries the API key.
builder.Logging.AddFilter("System.Net.Http.HttpClient", LogLevel.Warning);

var googleId = config["Authentication:Google:ClientId"];
var google = !string.IsNullOrEmpty(googleId)
    && !string.IsNullOrEmpty(config["Authentication:Google:ClientSecret"]);
var authentication = builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
    .AddCookie(options =>
    {
        options.LoginPath = "/Login";
        options.Cookie.Name = "rentals";
    });
if (google)
    authentication.AddGoogle(GoogleDefaults.AuthenticationScheme, options =>
    {
        options.ClientId = googleId!;
        options.ClientSecret = config["Authentication:Google:ClientSecret"]!;
        // The default (None) needs HTTPS, so browsers would drop it on http://localhost.
        options.CorrelationCookie.SameSite = SameSiteMode.Lax;
        options.Events.OnCreatingTicket = async context =>
        {
            var db = context.HttpContext.RequestServices.GetRequiredService<RentalsDb>();
            // Invitations and the allow list go by email, so it has to be one Google has confirmed.
            if (context.User.TryGetProperty("email_verified", out var verified) && verified.ValueKind == System.Text.Json.JsonValueKind.False)
                context.Fail("This account's email address isn't verified.");
            // Roommates invited to a move get in without being on the allow list.
            else if (!await Accounts.AllowedAsync(db, context.Principal!.FindFirstValue(ClaimTypes.Email), config["AllowedEmails"]))
                context.Fail("This account isn't on the list.");
            else if (development)
                await Accounts.AdoptLocalDataAsync(
                    context.HttpContext.RequestServices.GetRequiredService<RentalsDb>(), context.Principal!);
        };
        options.Events.OnRemoteFailure = context =>
        {
            context.Response.Redirect(context.Request.PathBase + "/Login?failed=true");
            context.HandleResponse();
            return Task.CompletedTask;
        };
    });
builder.Services.AddAuthorizationBuilder()
    .SetFallbackPolicy(new AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build());

var app = builder.Build();

// The local database is created on first run. Postgres is migrated by hand (see PLAN.md).
if (sqlite)
{
    using var scope = app.Services.CreateScope();
    LocalSchema.Upgrade(scope.ServiceProvider.GetRequiredService<RentalsDb>());
}

// Behind the portfolio's proxy the app sees its own vercel.app address, not the public one.
if (Uri.TryCreate(config["PublicOrigin"], UriKind.Absolute, out var origin))
    app.Use((context, next) =>
    {
        context.Request.Scheme = origin.Scheme;
        context.Request.Host = new HostString(origin.Authority);
        return next();
    });

app.UsePathBase("/rentals");
app.Use((context, next) =>
{
    if (!context.Request.PathBase.HasValue)
    {
        context.Response.Redirect("/rentals/");
        return Task.CompletedTask;
    }
    return next();
});
app.UseRouting();
app.UseAuthentication();

if (!google)
{
    // Without Google credentials, a development machine gets a stand-in user. Anywhere else, nobody gets in.
    app.Use((context, next) =>
    {
        if (!development)
        {
            context.Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
            return context.Response.WriteAsync("Sign-in is not configured.");
        }
        // Tests set these to act as a second person (a roommate).
        Claim[] claims =
        [
            new(ClaimTypes.NameIdentifier, config["DevelopmentUser"] is { Length: > 0 } id ? id : Accounts.LocalDeveloper),
            new(ClaimTypes.Name, config["DevelopmentName"] is { Length: > 0 } name ? name : "Local developer"),
            .. config["DevelopmentEmail"] is { Length: > 0 } email ? [new Claim(ClaimTypes.Email, email)] : Array.Empty<Claim>(),
        ];
        context.User = new ClaimsPrincipal(new ClaimsIdentity(claims, "Development"));
        return next();
    });
}

app.UseAuthorization();
app.MapStaticAssets().AllowAnonymous();
app.MapRazorPages().WithStaticAssets();
app.Run();

public partial class Program;
