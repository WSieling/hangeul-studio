using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace KoreanLearning.Api.Tests.Api;

public sealed class VocabularyApiTests : IClassFixture<VocabularyApiFactory>
{
    private readonly HttpClient _client;

    public VocabularyApiTests(VocabularyApiFactory factory)
    {
        _client = factory.CreateClient();
    }

    [Fact]
    public async Task Health_ReturnsOk()
    {
        var response = await _client.GetAsync("/api/health");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("ok", (await ReadJsonAsync(response)).GetProperty("status").GetString());
    }

    [Fact]
    public async Task CreateListGetUpdateDelete_RoundTripsRomanizationContract()
    {
        var createResponse = await _client.PostAsJsonAsync("/api/entries", new
        {
            koreanText = "  안녕하세요  ",
            englishMeaning = "  Hello  ",
            romanization = "  annyeonghaseyo  ",
            pronunciationNotes = "  polite greeting  ",
            tags = new[] { " Api-Roundtrip ", "api-roundtrip", "POLITE" }
        });

        Assert.Equal(HttpStatusCode.Created, createResponse.StatusCode);
        var created = await ReadJsonAsync(createResponse);
        var id = created.GetProperty("id").GetInt64();
        Assert.Equal("안녕하세요", created.GetProperty("koreanText").GetString());
        Assert.Equal("Hello", created.GetProperty("englishMeaning").GetString());
        Assert.Equal("annyeonghaseyo", created.GetProperty("romanization").GetString());
        Assert.False(created.TryGetProperty("entryType", out _));
        Assert.Equal("polite greeting", created.GetProperty("pronunciationNotes").GetString());
        Assert.Equal(["api-roundtrip", "polite"], ReadStrings(created.GetProperty("tags")));
        Assert.True(created.TryGetProperty("createdAt", out _));
        Assert.True(created.TryGetProperty("updatedAt", out _));

        var listed = await ReadJsonAsync(await _client.GetAsync("/api/entries?tag=api-roundtrip"));
        Assert.Contains(listed.EnumerateArray(), entry => entry.GetProperty("id").GetInt64() == id);

        var loaded = await ReadJsonAsync(await _client.GetAsync($"/api/entries/{id}"));
        Assert.Equal(id, loaded.GetProperty("id").GetInt64());

        var updateResponse = await _client.PutAsJsonAsync($"/api/entries/{id}", new
        {
            koreanText = "안녕",
            englishMeaning = "Hi",
            romanization = "annyeong",
            pronunciationNotes = "",
            tags = new[] { "api-casual" }
        });
        Assert.Equal(HttpStatusCode.OK, updateResponse.StatusCode);
        var updated = await ReadJsonAsync(updateResponse);
        Assert.Equal("annyeong", updated.GetProperty("romanization").GetString());
        Assert.Equal("", updated.GetProperty("pronunciationNotes").GetString());
        Assert.Equal(["api-casual"], ReadStrings(updated.GetProperty("tags")));

        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"/api/entries/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync($"/api/entries/{id}")).StatusCode);
    }

    [Fact]
    public async Task List_SearchesEveryTextFieldAndFiltersByTag()
    {
        var prefix = Guid.NewGuid().ToString("N");
        await CreateAsync("사과", $"{prefix}-english", $"{prefix}-roman-one", $"{prefix}-note-one", [$"{prefix}-food"]);
        await CreateAsync("사과를 먹어요", $"{prefix}-other", $"{prefix}-roman-two", $"{prefix}-note-two", [$"{prefix}-food"]);
        await CreateAsync("책", $"{prefix}-book", $"{prefix}-chaek", $"{prefix}-reading", [$"{prefix}-noun"]);

        Assert.Equal(2, (await ReadJsonAsync(await _client.GetAsync(
            $"/api/entries?search={prefix}-roman"))).GetArrayLength());
        Assert.Single((await ReadJsonAsync(await _client.GetAsync(
            $"/api/entries?search={prefix}-english"))).EnumerateArray());
        Assert.Single((await ReadJsonAsync(await _client.GetAsync(
            $"/api/entries?search={prefix}-reading"))).EnumerateArray());
        Assert.Equal(2, (await ReadJsonAsync(await _client.GetAsync(
            $"/api/entries?tag={prefix.ToUpperInvariant()}-FOOD"))).GetArrayLength());
        Assert.Single((await ReadJsonAsync(await _client.GetAsync(
            $"/api/entries?search={prefix}-roman-one&tag={prefix}-food"))).EnumerateArray());
    }

    [Fact]
    public async Task Tags_ReturnsDistinctUsedTags()
    {
        var prefix = $"tags-{Guid.NewGuid():N}";
        await CreateAsync("하나", "one", "hana", "", [$"{prefix}-shared", $"{prefix}-first"]);
        await CreateAsync("둘", "two", "dul", "", [$"{prefix}-shared", $"{prefix}-second"]);

        var tags = ReadStrings(await ReadJsonAsync(await _client.GetAsync("/api/tags")));

        Assert.Equal(1, tags.Count(tag => tag == $"{prefix}-shared"));
        Assert.Contains($"{prefix}-first", tags);
        Assert.Contains($"{prefix}-second", tags);
    }

    [Fact]
    public async Task InvalidRequests_ReturnStructuredValidationErrors()
    {
        var response = await _client.PostAsJsonAsync("/api/entries", new
        {
            koreanText = " ",
            englishMeaning = "",
            romanization = new string('x', 501),
            pronunciationNotes = "",
            tags = new[] { " ", new string('x', 51) }
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var body = await ReadJsonAsync(response);
        Assert.Equal("Validation failed.", body.GetProperty("error").GetString());
        var errors = body.GetProperty("errors");
        Assert.True(errors.TryGetProperty("koreanText", out _));
        Assert.True(errors.TryGetProperty("englishMeaning", out _));
        Assert.True(errors.TryGetProperty("romanization", out _));
        Assert.True(errors.TryGetProperty("tags", out _));

        var missingRomanization = await _client.PostAsJsonAsync("/api/entries", new
        {
            koreanText = "안녕",
            englishMeaning = "hello",
            pronunciationNotes = "",
            tags = Array.Empty<string>()
        });
        Assert.Equal(HttpStatusCode.BadRequest, missingRomanization.StatusCode);
        Assert.True((await ReadJsonAsync(missingRomanization))
            .GetProperty("errors").TryGetProperty("romanization", out _));

        var invalidFilter = await _client.GetAsync($"/api/entries?search={new string('x', 501)}");
        Assert.Equal(HttpStatusCode.BadRequest, invalidFilter.StatusCode);
    }

    [Fact]
    public async Task CreateAndUpdate_ReturnConflictForDuplicateKoreanText()
    {
        var prefix = Guid.NewGuid().ToString("N");
        var firstResponse = await _client.PostAsJsonAsync("/api/entries", new
        {
            koreanText = $"중복-{prefix}",
            englishMeaning = "Duplicate meaning",
            romanization = "jungbok",
            pronunciationNotes = "",
            tags = Array.Empty<string>()
        });
        var first = await ReadJsonAsync(firstResponse);
        var firstId = first.GetProperty("id").GetInt64();

        var duplicateCreate = await _client.PostAsJsonAsync("/api/entries", new
        {
            koreanText = $"  중복-{prefix}  ",
            englishMeaning = "A completely different meaning",
            romanization = "different",
            pronunciationNotes = "",
            tags = Array.Empty<string>()
        });

        Assert.Equal(HttpStatusCode.Conflict, duplicateCreate.StatusCode);
        Assert.Contains(
            "already exists",
            (await ReadJsonAsync(duplicateCreate)).GetProperty("error").GetString());

        var secondResponse = await _client.PostAsJsonAsync("/api/entries", new
        {
            koreanText = $"다른-{prefix}",
            englishMeaning = "other",
            romanization = "dareun",
            pronunciationNotes = "",
            tags = Array.Empty<string>()
        });
        var secondId = (await ReadJsonAsync(secondResponse)).GetProperty("id").GetInt64();

        var duplicateUpdate = await _client.PutAsJsonAsync($"/api/entries/{secondId}", new
        {
            koreanText = $"중복-{prefix}",
            englishMeaning = "Another different meaning",
            romanization = "jungbok",
            pronunciationNotes = "",
            tags = Array.Empty<string>()
        });

        Assert.Equal(HttpStatusCode.Conflict, duplicateUpdate.StatusCode);

        var sameEntryUpdate = await _client.PutAsJsonAsync($"/api/entries/{firstId}", new
        {
            koreanText = $"중복-{prefix}",
            englishMeaning = "Duplicate meaning",
            romanization = "updated",
            pronunciationNotes = "",
            tags = Array.Empty<string>()
        });
        Assert.Equal(HttpStatusCode.OK, sameEntryUpdate.StatusCode);
    }

    [Fact]
    public async Task MalformedJson_ReturnsStructuredError()
    {
        using var content = new StringContent(
            """{"koreanText":""",
            System.Text.Encoding.UTF8,
            "application/json");

        var response = await _client.PostAsync("/api/entries", content);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(
            "The request body is invalid.",
            (await ReadJsonAsync(response)).GetProperty("error").GetString());
    }

    [Fact]
    public async Task MissingEntries_ReturnStructuredNotFound()
    {
        foreach (var response in new[]
        {
            await _client.GetAsync("/api/entries/999999"),
            await _client.PutAsJsonAsync("/api/entries/999999", new
            {
                koreanText = "없다",
                englishMeaning = "missing",
                romanization = "eopda",
                pronunciationNotes = "",
                tags = Array.Empty<string>()
            }),
            await _client.DeleteAsync("/api/entries/999999")
        })
        {
            Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            Assert.Equal("Entry not found.", (await ReadJsonAsync(response)).GetProperty("error").GetString());
        }
    }

    private async Task CreateAsync(
        string korean,
        string english,
        string romanization,
        string pronunciationNotes,
        string[] tags)
    {
        var response = await _client.PostAsJsonAsync("/api/entries", new
        {
            koreanText = korean,
            englishMeaning = english,
            romanization,
            pronunciationNotes,
            tags
        });
        response.EnsureSuccessStatusCode();
    }

    private static async Task<JsonElement> ReadJsonAsync(HttpResponseMessage response)
    {
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private static string[] ReadStrings(JsonElement element) =>
        element.EnumerateArray().Select(value => value.GetString()!).ToArray();
}

public sealed class VocabularyApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    private readonly string _databaseDirectory =
        Path.Combine(AppContext.BaseDirectory, "ApiTestDatabases", Guid.NewGuid().ToString("N"));
    private string DatabasePath => Path.Combine(_databaseDirectory, "vocabulary.db");

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.UseSetting("Sqlite:DataPath", DatabasePath);
        builder.UseSetting("Sqlite:Pooling", "false");
    }

    public Task InitializeAsync()
    {
        Directory.CreateDirectory(_databaseDirectory);
        return Task.CompletedTask;
    }

    async Task IAsyncLifetime.DisposeAsync()
    {
        await DisposeAsync();
        if (Directory.Exists(_databaseDirectory))
        {
            Directory.Delete(_databaseDirectory, recursive: true);
        }
    }
}
