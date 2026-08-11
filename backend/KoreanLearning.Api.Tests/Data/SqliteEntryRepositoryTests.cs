using KoreanLearning.Api.Data;
using KoreanLearning.Api.Models;
using Microsoft.Data.Sqlite;

namespace KoreanLearning.Api.Tests.Data;

public sealed class SqliteEntryRepositoryTests : IAsyncLifetime
{
    private readonly string _databaseDirectory =
        Path.Combine(AppContext.BaseDirectory, "RepositoryTestDatabases", Guid.NewGuid().ToString("N"));
    private string DatabasePath => Path.Combine(_databaseDirectory, "vocabulary.db");
    private SqliteConnectionFactory _connectionFactory = null!;
    private SqliteEntryRepository _repository = null!;

    public async Task InitializeAsync()
    {
        Directory.CreateDirectory(_databaseDirectory);
        _connectionFactory = CreateConnectionFactory(DatabasePath);
        await new SqliteSchemaInitializer(_connectionFactory).InitializeAsync();
        _repository = new SqliteEntryRepository(_connectionFactory);
    }

    public Task DisposeAsync()
    {
        if (Directory.Exists(_databaseDirectory))
        {
            Directory.Delete(_databaseDirectory, recursive: true);
        }

        return Task.CompletedTask;
    }

    [Fact]
    public async Task InitializeAsync_CreatesCurrentSchemaAndIsIdempotent()
    {
        await new SqliteSchemaInitializer(_connectionFactory).InitializeAsync();
        await using var connection = await _connectionFactory.OpenConnectionAsync();

        var columns = await ReadEntryColumnsAsync(connection);
        Assert.Equal(
            ["Id", "KoreanText", "EnglishMeaning", "Romanization", "PronunciationNotes", "CreatedAt", "UpdatedAt"],
            columns);

        await using var version = connection.CreateCommand();
        version.CommandText = "PRAGMA user_version;";
        Assert.Equal(SqliteSchemaInitializer.CurrentSchemaVersion, Convert.ToInt32(await version.ExecuteScalarAsync()));

        await using var invalid = connection.CreateCommand();
        invalid.CommandText =
            """
            INSERT INTO Entries
                (KoreanText, EnglishMeaning, Romanization, CreatedAt, UpdatedAt)
            VALUES ($korean, $english, NULL, $created, $updated);
            """;
        invalid.Parameters.AddWithValue("$korean", "한국어");
        invalid.Parameters.AddWithValue("$english", "Korean");
        invalid.Parameters.AddWithValue("$created", "now");
        invalid.Parameters.AddWithValue("$updated", "now");
        await Assert.ThrowsAsync<SqliteException>(() => invalid.ExecuteNonQueryAsync());
    }

    [Fact]
    public async Task InitializeAsync_MigratesLegacySchemaWithoutLosingEntriesOrTags()
    {
        var legacyPath = Path.Combine(_databaseDirectory, "legacy.db");
        var legacyFactory = CreateConnectionFactory(legacyPath);
        await using (var connection = await legacyFactory.OpenConnectionAsync())
        await using (var command = connection.CreateCommand())
        {
            command.CommandText =
                """
                CREATE TABLE Entries (
                    Id INTEGER PRIMARY KEY,
                    KoreanText TEXT NOT NULL,
                    EnglishMeaning TEXT NOT NULL,
                    EntryType TEXT NOT NULL CHECK (EntryType IN ('word', 'phrase', 'sentence')),
                    PronunciationNotes TEXT NULL,
                    CreatedAt TEXT NOT NULL,
                    UpdatedAt TEXT NOT NULL
                );
                CREATE TABLE Tags (
                    Id INTEGER PRIMARY KEY,
                    Name TEXT NOT NULL COLLATE NOCASE UNIQUE
                );
                CREATE TABLE EntryTags (
                    EntryId INTEGER NOT NULL,
                    TagId INTEGER NOT NULL,
                    PRIMARY KEY (EntryId, TagId),
                    FOREIGN KEY (EntryId) REFERENCES Entries(Id) ON DELETE CASCADE,
                    FOREIGN KEY (TagId) REFERENCES Tags(Id) ON DELETE CASCADE
                );
                CREATE INDEX IX_Entries_EntryType ON Entries(EntryType);
                CREATE INDEX IX_EntryTags_TagId ON EntryTags(TagId);

                INSERT INTO Entries
                    (Id, KoreanText, EnglishMeaning, EntryType, PronunciationNotes, CreatedAt, UpdatedAt)
                VALUES (42, '안녕', 'hello', 'word', 'legacy note', '2025-01-01T00:00:00Z', '2025-02-01T00:00:00Z');
                INSERT INTO Tags (Id, Name) VALUES (7, 'greeting');
                INSERT INTO EntryTags (EntryId, TagId) VALUES (42, 7);
                """;
            await command.ExecuteNonQueryAsync();
        }

        var initializer = new SqliteSchemaInitializer(legacyFactory);
        await initializer.InitializeAsync();
        await initializer.InitializeAsync();

        var repository = new SqliteEntryRepository(legacyFactory);
        var entry = await repository.GetAsync(42);
        Assert.NotNull(entry);
        Assert.Equal("안녕", entry.KoreanText);
        Assert.Equal("hello", entry.EnglishMeaning);
        Assert.Equal("", entry.Romanization);
        Assert.Equal("legacy note", entry.PronunciationNotes);
        Assert.Equal(["greeting"], entry.Tags);
        Assert.Equal(["greeting"], await repository.ListTagsAsync());

        await using var migratedConnection = await legacyFactory.OpenConnectionAsync();
        Assert.DoesNotContain("EntryType", await ReadEntryColumnsAsync(migratedConnection));
    }

    [Fact]
    public async Task CreateAndGetAsync_RoundTripsEntryAndNormalizedTags()
    {
        var created = await _repository.CreateAsync(new CreateEntry(
            "  안녕하세요  ",
            "  Hello  ",
            "  annyeonghaseyo  ",
            "  polite greeting  ",
            [" Greeting ", "greeting", "POLITE"]));

        var loaded = await _repository.GetAsync(created.Id);

        Assert.NotNull(loaded);
        Assert.Equal("안녕하세요", loaded.KoreanText);
        Assert.Equal("Hello", loaded.EnglishMeaning);
        Assert.Equal("annyeonghaseyo", loaded.Romanization);
        Assert.Equal("polite greeting", loaded.PronunciationNotes);
        Assert.Equal(["greeting", "polite"], loaded.Tags);
        Assert.Equal(created.CreatedAt, loaded.CreatedAt);
    }

    [Fact]
    public async Task ListAsync_SearchesAllTextFieldsAndFiltersByNormalizedTag()
    {
        await _repository.CreateAsync(
            new CreateEntry("사과", "apple", "sagwa", "fruit note", [" Food "]));
        await _repository.CreateAsync(
            new CreateEntry("사과를 먹어요", "I eat it", "sagwareul meogeoyo", "meal phrase", ["FOOD"]));
        await _repository.CreateAsync(
            new CreateEntry("안녕", "hello", "annyeong", "casual greeting", ["greeting"]));

        Assert.Equal(2, (await _repository.ListAsync(new EntryFilter(Search: "사과"))).Count);
        Assert.Single(await _repository.ListAsync(new EntryFilter(Search: "apple")));
        Assert.Equal(2, (await _repository.ListAsync(new EntryFilter(Search: "sagwa"))).Count);
        Assert.Single(await _repository.ListAsync(new EntryFilter(Search: "meal phrase")));
        Assert.Equal(2, (await _repository.ListAsync(new EntryFilter(Tag: "  FoOd "))).Count);
        Assert.Single(await _repository.ListAsync(new EntryFilter(Search: "apple", Tag: "food")));
    }

    [Fact]
    public async Task ListTagsAsync_ReturnsDistinctUsedTagsInStableOrder()
    {
        await _repository.CreateAsync(new CreateEntry("나", "I", "na", Tags: ["pronoun", "basic"]));
        var removed = await _repository.CreateAsync(
            new CreateEntry("책", "book", "chaek", Tags: ["noun", "unused"]));
        await _repository.CreateAsync(new CreateEntry("사과", "apple", "sagwa", Tags: ["noun"]));
        await _repository.DeleteAsync(removed.Id);

        Assert.Equal(["basic", "noun", "pronoun"], await _repository.ListTagsAsync());
    }

    [Fact]
    public async Task UpdateAsync_UpdatesFieldsAndReplacesTagsTransactionally()
    {
        var original = await _repository.CreateAsync(
            new CreateEntry("가다", "to go", "gada", Tags: ["verb", "basic"]));

        var updated = await _repository.UpdateAsync(
            original.Id,
            new UpdateEntry("갑니다", "goes", "gamnida", "formal", [" Formal ", "formal"]));

        Assert.NotNull(updated);
        Assert.Equal("갑니다", updated.KoreanText);
        Assert.Equal("gamnida", updated.Romanization);
        Assert.Equal(["formal"], updated.Tags);
        Assert.Equal(original.CreatedAt, updated.CreatedAt);
        Assert.True(updated.UpdatedAt >= original.UpdatedAt);
        Assert.Empty(await _repository.ListAsync(new EntryFilter(Tag: "verb")));
    }

    [Fact]
    public async Task CreateAndUpdateAsync_RejectDuplicateKoreanText()
    {
        var first = await _repository.CreateAsync(
            new CreateEntry("사과", "Apple", "sagwa", Tags: ["food"]));
        var second = await _repository.CreateAsync(
            new CreateEntry("여행", "travel", "yeohaeng"));

        await Assert.ThrowsAsync<DuplicateEntryException>(
            () => _repository.CreateAsync(
                new CreateEntry("  사과  ", "different meaning", "different")));
        await Assert.ThrowsAsync<DuplicateEntryException>(
            () => _repository.UpdateAsync(
                second.Id,
                new UpdateEntry("사과", "another meaning", "sagwa")));

        var unchanged = await _repository.GetAsync(second.Id);
        Assert.Equal("여행", unchanged!.KoreanText);
        Assert.NotNull(await _repository.UpdateAsync(
            first.Id,
            new UpdateEntry("사과", "Apple", "updated-sagwa")));
    }

    [Fact]
    public async Task DeleteAsync_CascadesTagsAndReturnsWhetherEntryExisted()
    {
        var entry = await _repository.CreateAsync(
            new CreateEntry("책", "book", "chaek", Tags: ["noun"]));

        Assert.True(await _repository.DeleteAsync(entry.Id));
        Assert.False(await _repository.DeleteAsync(entry.Id));
        Assert.Null(await _repository.GetAsync(entry.Id));
        Assert.Empty(await _repository.ListTagsAsync());
    }

    [Fact]
    public async Task Repository_UsesParametersForTextSearchAndTags()
    {
        const string hostileText = "x'); DROP TABLE Entries; -- 100%_safe";
        var created = await _repository.CreateAsync(
            new CreateEntry("말'해요", hostileText, "malhaeyo", Tags: ["quote's"]));

        var loaded = await _repository.GetAsync(created.Id);
        var literalSearch = await _repository.ListAsync(new EntryFilter(Search: "100%_safe"));
        var injectionSearch = await _repository.ListAsync(new EntryFilter(Search: "' OR 1=1 --"));

        Assert.Equal(hostileText, loaded!.EnglishMeaning);
        Assert.Single(literalSearch);
        Assert.Empty(injectionSearch);
        Assert.Single(await _repository.ListAsync(new EntryFilter(Tag: "QUOTE'S")));
    }

    [Fact]
    public async Task RequiredFieldsMissingUpdateAndCancellation_AreHandled()
    {
        await Assert.ThrowsAsync<ArgumentException>(
            () => _repository.CreateAsync(new CreateEntry("안녕", "hello", " ")));
        Assert.Null(await _repository.UpdateAsync(
            999,
            new UpdateEntry("없다", "missing", "eopda")));

        using var cancellation = new CancellationTokenSource();
        cancellation.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(
            () => _repository.ListAsync(cancellationToken: cancellation.Token));
    }

    private static SqliteConnectionFactory CreateConnectionFactory(string path) =>
        new(new SqliteOptions
        {
            ConnectionString = new SqliteConnectionStringBuilder
            {
                DataSource = path,
                Pooling = false
            }.ToString()
        });

    private static async Task<string[]> ReadEntryColumnsAsync(SqliteConnection connection)
    {
        var columns = new List<string>();
        await using var command = connection.CreateCommand();
        command.CommandText = "PRAGMA table_info(Entries);";
        await using var reader = await command.ExecuteReaderAsync();
        while (await reader.ReadAsync())
        {
            columns.Add(reader.GetString(1));
        }

        return columns.ToArray();
    }
}
