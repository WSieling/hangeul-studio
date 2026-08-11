namespace KoreanLearning.Api.Data;

public sealed class SqliteOptions
{
    public const string SectionName = "Sqlite";

    public required string ConnectionString { get; init; }
}
