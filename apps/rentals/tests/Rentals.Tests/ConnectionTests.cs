using Npgsql;
using Rentals.Web.Data;

namespace Rentals.Tests;

public class ConnectionTests
{
    [Fact]
    public void Reads_the_address_Neon_provides()
    {
        var read = new NpgsqlConnectionStringBuilder(Connection.FromUrl(
            "postgresql://owner:p%40ss%3Bword@ep-x-pooler.us-east-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require"));
        Assert.Equal(("ep-x-pooler.us-east-1.aws.neon.tech", "neondb", "owner", "p@ss;word"),
            (read.Host, read.Database, read.Username, read.Password));
        Assert.Equal(SslMode.VerifyFull, read.SslMode);
        Assert.Null(Connection.FromUrl(""));
    }
}
