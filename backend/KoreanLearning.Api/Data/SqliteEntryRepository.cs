using System.Globalization;
using System.Text;
using KoreanLearning.Api.Models;
using Microsoft.Data.Sqlite;

namespace KoreanLearning.Api.Data;

public sealed class SqliteEntryRepository(ISqliteConnectionFactory connectionFactory)
    : IEntryRepository
{
    public async Task<Entry> CreateAsync(
        CreateEntry entry,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(entry);
        var values = ValidateAndNormalize(
            entry.KoreanText,
            entry.EnglishMeaning,
            entry.Romanization,
            entry.PronunciationNotes,
            entry.Tags);
        var now = DateTimeOffset.UtcNow;

        await using var connection =
            await connectionFactory.OpenConnectionAsync(cancellationToken);
        await using var transaction =
            (SqliteTransaction)await connection.BeginTransactionAsync(cancellationToken);

        if (await DuplicateExistsAsync(
            connection,
            transaction,
            values.KoreanText,
            excludedEntryId: null,
            cancellationToken: cancellationToken))
        {
            throw new DuplicateEntryException();
        }

        var id = await InsertEntryAsync(connection, transaction, values, now, cancellationToken);
        await ReplaceTagsAsync(connection, transaction, id, values.Tags, cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        return new Entry(
            id,
            values.KoreanText,
            values.EnglishMeaning,
            values.Romanization,
            values.PronunciationNotes,
            now,
            now,
            values.Tags);
    }

    public async Task<Entry?> GetAsync(
        long id,
        CancellationToken cancellationToken = default)
    {
        await using var connection =
            await connectionFactory.OpenConnectionAsync(cancellationToken);
        var entries = await ReadEntriesAsync(
            connection,
            "WHERE e.Id = $id",
            command => command.Parameters.AddWithValue("$id", id),
            cancellationToken);

        return entries.SingleOrDefault();
    }

    public async Task<IReadOnlyList<Entry>> ListAsync(
        EntryFilter? filter = null,
        CancellationToken cancellationToken = default)
    {
        filter ??= new EntryFilter();
        var clauses = new List<string>();
        var parameters = new List<Action<SqliteCommand>>();

        if (!string.IsNullOrWhiteSpace(filter.Search))
        {
            clauses.Add(
                """
                (e.KoreanText LIKE $search ESCAPE '\'
                 OR e.EnglishMeaning LIKE $search ESCAPE '\'
                 OR e.Romanization LIKE $search ESCAPE '\'
                 OR COALESCE(e.PronunciationNotes, '') LIKE $search ESCAPE '\')
                """);
            var search = $"%{EscapeLike(filter.Search.Trim())}%";
            parameters.Add(command => command.Parameters.AddWithValue("$search", search));
        }

        if (!string.IsNullOrWhiteSpace(filter.Tag))
        {
            clauses.Add(
                """
                EXISTS (
                    SELECT 1
                    FROM EntryTags filterEntryTags
                    JOIN Tags filterTags ON filterTags.Id = filterEntryTags.TagId
                    WHERE filterEntryTags.EntryId = e.Id AND filterTags.Name = $tag
                )
                """);
            var tag = NormalizeTag(filter.Tag);
            parameters.Add(command => command.Parameters.AddWithValue("$tag", tag));
        }

        var where = clauses.Count == 0
            ? string.Empty
            : $"WHERE {string.Join(" AND ", clauses)}";

        await using var connection =
            await connectionFactory.OpenConnectionAsync(cancellationToken);
        return await ReadEntriesAsync(
            connection,
            where,
            command =>
            {
                foreach (var addParameter in parameters)
                {
                    addParameter(command);
                }
            },
            cancellationToken);
    }

    public async Task<IReadOnlyList<string>> ListTagsAsync(
        CancellationToken cancellationToken = default)
    {
        var tags = new List<string>();
        await using var connection =
            await connectionFactory.OpenConnectionAsync(cancellationToken);
        await using var command = connection.CreateCommand();
        command.CommandText =
            """
            SELECT DISTINCT t.Name
            FROM Tags t
            JOIN EntryTags et ON et.TagId = t.Id
            ORDER BY t.Name COLLATE NOCASE, t.Name;
            """;
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        while (await reader.ReadAsync(cancellationToken))
        {
            tags.Add(reader.GetString(0));
        }

        return tags;
    }

    public async Task<Entry?> UpdateAsync(
        long id,
        UpdateEntry entry,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(entry);
        var values = ValidateAndNormalize(
            entry.KoreanText,
            entry.EnglishMeaning,
            entry.Romanization,
            entry.PronunciationNotes,
            entry.Tags);
        var updatedAt = DateTimeOffset.UtcNow;

        await using var connection =
            await connectionFactory.OpenConnectionAsync(cancellationToken);
        await using var transaction =
            (SqliteTransaction)await connection.BeginTransactionAsync(cancellationToken);

        if (!await EntryExistsAsync(connection, transaction, id, cancellationToken))
        {
            await transaction.RollbackAsync(cancellationToken);
            return null;
        }

        if (await DuplicateExistsAsync(
            connection,
            transaction,
            values.KoreanText,
            id,
            cancellationToken))
        {
            throw new DuplicateEntryException();
        }

        await using var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText =
            """
            UPDATE Entries
            SET KoreanText = $koreanText,
                EnglishMeaning = $englishMeaning,
                Romanization = $romanization,
                PronunciationNotes = $pronunciationNotes,
                UpdatedAt = $updatedAt
            WHERE Id = $id;
            """;
        AddEntryParameters(command, values);
        command.Parameters.AddWithValue("$updatedAt", FormatDate(updatedAt));
        command.Parameters.AddWithValue("$id", id);

        await command.ExecuteNonQueryAsync(cancellationToken);

        await ReplaceTagsAsync(connection, transaction, id, values.Tags, cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        return await GetAsync(id, cancellationToken);
    }

    public async Task<bool> DeleteAsync(
        long id,
        CancellationToken cancellationToken = default)
    {
        await using var connection =
            await connectionFactory.OpenConnectionAsync(cancellationToken);
        await using var command = connection.CreateCommand();
        command.CommandText = "DELETE FROM Entries WHERE Id = $id;";
        command.Parameters.AddWithValue("$id", id);
        return await command.ExecuteNonQueryAsync(cancellationToken) > 0;
    }

    private static async Task<long> InsertEntryAsync(
        SqliteConnection connection,
        SqliteTransaction transaction,
        NormalizedEntry values,
        DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        await using var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText =
            """
            INSERT INTO Entries
                (KoreanText, EnglishMeaning, Romanization, PronunciationNotes, CreatedAt, UpdatedAt)
            VALUES
                ($koreanText, $englishMeaning, $romanization, $pronunciationNotes, $createdAt, $updatedAt);
            SELECT last_insert_rowid();
            """;
        AddEntryParameters(command, values);
        command.Parameters.AddWithValue("$createdAt", FormatDate(now));
        command.Parameters.AddWithValue("$updatedAt", FormatDate(now));

        return (long)(await command.ExecuteScalarAsync(cancellationToken)
            ?? throw new InvalidOperationException("SQLite did not return the new entry ID."));
    }

    private static async Task<bool> EntryExistsAsync(
        SqliteConnection connection,
        SqliteTransaction transaction,
        long entryId,
        CancellationToken cancellationToken)
    {
        await using var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = "SELECT EXISTS(SELECT 1 FROM Entries WHERE Id = $id);";
        command.Parameters.AddWithValue("$id", entryId);
        return (long)(await command.ExecuteScalarAsync(cancellationToken) ?? 0L) == 1L;
    }

    private static async Task<bool> DuplicateExistsAsync(
        SqliteConnection connection,
        SqliteTransaction transaction,
        string koreanText,
        long? excludedEntryId,
        CancellationToken cancellationToken)
    {
        await using var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText =
            """
            SELECT EXISTS(
                SELECT 1
                FROM Entries
                WHERE KoreanText = $koreanText
                  AND ($excludedEntryId IS NULL OR Id <> $excludedEntryId)
            );
            """;
        command.Parameters.AddWithValue("$koreanText", koreanText);
        command.Parameters.AddWithValue(
            "$excludedEntryId",
            (object?)excludedEntryId ?? DBNull.Value);
        return (long)(await command.ExecuteScalarAsync(cancellationToken) ?? 0L) == 1L;
    }

    private static async Task ReplaceTagsAsync(
        SqliteConnection connection,
        SqliteTransaction transaction,
        long entryId,
        IReadOnlyList<string> tags,
        CancellationToken cancellationToken)
    {
        await using (var delete = connection.CreateCommand())
        {
            delete.Transaction = transaction;
            delete.CommandText = "DELETE FROM EntryTags WHERE EntryId = $entryId;";
            delete.Parameters.AddWithValue("$entryId", entryId);
            await delete.ExecuteNonQueryAsync(cancellationToken);
        }

        foreach (var tag in tags)
        {
            await using var command = connection.CreateCommand();
            command.Transaction = transaction;
            command.CommandText =
                """
                INSERT INTO Tags (Name)
                VALUES ($name)
                ON CONFLICT(Name) DO NOTHING;

                INSERT INTO EntryTags (EntryId, TagId)
                SELECT $entryId, Id FROM Tags WHERE Name = $name;
                """;
            command.Parameters.AddWithValue("$name", tag);
            command.Parameters.AddWithValue("$entryId", entryId);
            await command.ExecuteNonQueryAsync(cancellationToken);
        }
    }

    private static async Task<IReadOnlyList<Entry>> ReadEntriesAsync(
        SqliteConnection connection,
        string whereClause,
        Action<SqliteCommand> addParameters,
        CancellationToken cancellationToken)
    {
        var entries = new List<Entry>();
        await using (var command = connection.CreateCommand())
        {
            command.CommandText =
                $"""
                SELECT e.Id, e.KoreanText, e.EnglishMeaning, e.Romanization,
                       e.PronunciationNotes, e.CreatedAt, e.UpdatedAt
                FROM Entries e
                {whereClause}
                ORDER BY e.CreatedAt, e.Id;
                """;
            addParameters(command);

            await using var reader = await command.ExecuteReaderAsync(cancellationToken);
            while (await reader.ReadAsync(cancellationToken))
            {
                entries.Add(new Entry(
                    reader.GetInt64(0),
                    reader.GetString(1),
                    reader.GetString(2),
                    reader.GetString(3),
                    reader.IsDBNull(4) ? null : reader.GetString(4),
                    ParseDate(reader.GetString(5)),
                    ParseDate(reader.GetString(6)),
                    Array.Empty<string>()));
            }
        }

        for (var index = 0; index < entries.Count; index++)
        {
            var entry = entries[index];
            var tags = new List<string>();
            await using var command = connection.CreateCommand();
            command.CommandText =
                """
                SELECT t.Name
                FROM Tags t
                JOIN EntryTags et ON et.TagId = t.Id
                WHERE et.EntryId = $entryId
                ORDER BY t.Name;
                """;
            command.Parameters.AddWithValue("$entryId", entry.Id);
            await using var reader = await command.ExecuteReaderAsync(cancellationToken);
            while (await reader.ReadAsync(cancellationToken))
            {
                tags.Add(reader.GetString(0));
            }

            entries[index] = entry with { Tags = tags };
        }

        return entries;
    }

    private static void AddEntryParameters(SqliteCommand command, NormalizedEntry values)
    {
        command.Parameters.AddWithValue("$koreanText", values.KoreanText);
        command.Parameters.AddWithValue("$englishMeaning", values.EnglishMeaning);
        command.Parameters.AddWithValue("$romanization", values.Romanization);
        command.Parameters.AddWithValue(
            "$pronunciationNotes",
            (object?)values.PronunciationNotes ?? DBNull.Value);
    }

    private static NormalizedEntry ValidateAndNormalize(
        string koreanText,
        string englishMeaning,
        string romanization,
        string? pronunciationNotes,
        IEnumerable<string>? tags)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(koreanText);
        ArgumentException.ThrowIfNullOrWhiteSpace(englishMeaning);
        ArgumentException.ThrowIfNullOrWhiteSpace(romanization);

        var normalizedTags = (tags ?? [])
            .Where(tag => !string.IsNullOrWhiteSpace(tag))
            .Select(NormalizeTag)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Order(StringComparer.Ordinal)
            .ToArray();

        return new NormalizedEntry(
            koreanText.Trim().Normalize(NormalizationForm.FormC),
            englishMeaning.Trim().Normalize(NormalizationForm.FormC),
            romanization.Trim().Normalize(NormalizationForm.FormC),
            string.IsNullOrWhiteSpace(pronunciationNotes) ? null : pronunciationNotes.Trim(),
            normalizedTags);
    }

    private static string NormalizeTag(string tag) => tag.Trim().ToLowerInvariant();

    private static string EscapeLike(string value)
    {
        var escaped = new StringBuilder(value.Length);
        foreach (var character in value)
        {
            if (character is '\\' or '%' or '_')
            {
                escaped.Append('\\');
            }

            escaped.Append(character);
        }

        return escaped.ToString();
    }

    private static string FormatDate(DateTimeOffset value) =>
        value.ToString("O", CultureInfo.InvariantCulture);

    private static DateTimeOffset ParseDate(string value) =>
        DateTimeOffset.Parse(value, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind);

    private sealed record NormalizedEntry(
        string KoreanText,
        string EnglishMeaning,
        string Romanization,
        string? PronunciationNotes,
        IReadOnlyList<string> Tags);
}
