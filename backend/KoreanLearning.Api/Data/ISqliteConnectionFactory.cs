using Microsoft.Data.Sqlite;

namespace KoreanLearning.Api.Data;

public interface ISqliteConnectionFactory
{
    Task<SqliteConnection> OpenConnectionAsync(CancellationToken cancellationToken = default);
}
