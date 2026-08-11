namespace KoreanLearning.Api.Data;

public sealed class SqliteSchemaInitializer(ISqliteConnectionFactory connectionFactory)
    : IDatabaseInitializer
{
    public const int CurrentSchemaVersion = 2;

    public async Task InitializeAsync(CancellationToken cancellationToken = default)
    {
        await using var connection =
            await connectionFactory.OpenConnectionAsync(cancellationToken);
        await using var transaction =
            (Microsoft.Data.Sqlite.SqliteTransaction)await connection.BeginTransactionAsync(
                cancellationToken);

        var columns = await GetEntryColumnsAsync(connection, transaction, cancellationToken);
        if (columns.Count > 0 && !columns.Contains("Romanization"))
        {
            await MigrateLegacyEntriesAsync(connection, transaction, cancellationToken);
        }

        await using (var command = connection.CreateCommand())
        {
            command.Transaction = transaction;
            command.CommandText =
            """
            CREATE TABLE IF NOT EXISTS Entries (
                Id INTEGER PRIMARY KEY,
                KoreanText TEXT NOT NULL,
                EnglishMeaning TEXT NOT NULL,
                Romanization TEXT NOT NULL,
                PronunciationNotes TEXT NULL,
                CreatedAt TEXT NOT NULL,
                UpdatedAt TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS Tags (
                Id INTEGER PRIMARY KEY,
                Name TEXT NOT NULL COLLATE NOCASE UNIQUE
            );

            CREATE TABLE IF NOT EXISTS EntryTags (
                EntryId INTEGER NOT NULL,
                TagId INTEGER NOT NULL,
                PRIMARY KEY (EntryId, TagId),
                FOREIGN KEY (EntryId) REFERENCES Entries(Id) ON DELETE CASCADE,
                FOREIGN KEY (TagId) REFERENCES Tags(Id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS IX_EntryTags_TagId ON EntryTags(TagId);
            """;

            await command.ExecuteNonQueryAsync(cancellationToken);
        }

        await using (var version = connection.CreateCommand())
        {
            version.Transaction = transaction;
            version.CommandText = $"PRAGMA user_version = {CurrentSchemaVersion};";
            await version.ExecuteNonQueryAsync(cancellationToken);
        }

        await transaction.CommitAsync(cancellationToken);
    }

    private static async Task<HashSet<string>> GetEntryColumnsAsync(
        Microsoft.Data.Sqlite.SqliteConnection connection,
        Microsoft.Data.Sqlite.SqliteTransaction transaction,
        CancellationToken cancellationToken)
    {
        var columns = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        await using var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = "PRAGMA table_info(Entries);";
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        while (await reader.ReadAsync(cancellationToken))
        {
            columns.Add(reader.GetString(1));
        }

        return columns;
    }

    private static async Task MigrateLegacyEntriesAsync(
        Microsoft.Data.Sqlite.SqliteConnection connection,
        Microsoft.Data.Sqlite.SqliteTransaction transaction,
        CancellationToken cancellationToken)
    {
        await using var command = connection.CreateCommand();
        command.Transaction = transaction;
        // Legacy entries have no romanization value, so migration uses an explicit empty default.
        command.CommandText =
            """
            CREATE TABLE Entries_New (
                Id INTEGER PRIMARY KEY,
                KoreanText TEXT NOT NULL,
                EnglishMeaning TEXT NOT NULL,
                Romanization TEXT NOT NULL,
                PronunciationNotes TEXT NULL,
                CreatedAt TEXT NOT NULL,
                UpdatedAt TEXT NOT NULL
            );

            INSERT INTO Entries_New
                (Id, KoreanText, EnglishMeaning, Romanization, PronunciationNotes, CreatedAt, UpdatedAt)
            SELECT Id, KoreanText, EnglishMeaning, '', PronunciationNotes, CreatedAt, UpdatedAt
            FROM Entries;

            CREATE TABLE EntryTags_New (
                EntryId INTEGER NOT NULL,
                TagId INTEGER NOT NULL,
                PRIMARY KEY (EntryId, TagId),
                FOREIGN KEY (EntryId) REFERENCES Entries_New(Id) ON DELETE CASCADE,
                FOREIGN KEY (TagId) REFERENCES Tags(Id) ON DELETE CASCADE
            );

            INSERT INTO EntryTags_New (EntryId, TagId)
            SELECT EntryId, TagId FROM EntryTags;

            DROP TABLE EntryTags;
            DROP TABLE Entries;
            ALTER TABLE Entries_New RENAME TO Entries;
            ALTER TABLE EntryTags_New RENAME TO EntryTags;
            """;
        await command.ExecuteNonQueryAsync(cancellationToken);
    }
}
