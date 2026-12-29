using Npgsql;

namespace Rentals.Web.Data;

public static class Connection
{
    /// <summary>
    /// Turns the "postgresql://user:password@host/database" address that Neon and Vercel provide into
    /// the form Npgsql reads. Returns null when there is no address.
    /// </summary>
    public static string? FromUrl(string? url)
    {
        if (string.IsNullOrWhiteSpace(url)) return null;
        var uri = new Uri(url.Trim());
        var login = uri.UserInfo.Split(':', 2);
        return new NpgsqlConnectionStringBuilder
        {
            Host = uri.Host,
            Port = uri.Port > 0 ? uri.Port : 5432,
            Database = Uri.UnescapeDataString(uri.AbsolutePath.TrimStart('/')),
            Username = Uri.UnescapeDataString(login[0]),
            Password = login.Length > 1 ? Uri.UnescapeDataString(login[1]) : null,
            // The connection is always encrypted and the server's certificate checked.
            SslMode = SslMode.VerifyFull,
        }.ConnectionString;
    }
}
