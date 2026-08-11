using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace KoreanLearning.Api.Tests.Api;

public sealed class TranslationApiTests : IClassFixture<TranslationApiFactory>
{
    private readonly HttpClient _client;

    public TranslationApiTests(TranslationApiFactory factory)
    {
        _client = factory.CreateClient();
    }

    [Fact]
    public async Task Translate_WhenNotConfiguredReturnsStructuredUnavailableResult()
    {
        var response = await _client.PostAsJsonAsync(
            "/api/translation",
            new { text = "안녕하세요" });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.False(body.GetProperty("configured").GetBoolean());
        Assert.False(body.GetProperty("success").GetBoolean());
        Assert.Equal(
            "translation_not_configured",
            body.GetProperty("error").GetProperty("code").GetString());
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public async Task Translate_InvalidRequestReturnsStructuredValidationError(string? text)
    {
        var response = await _client.PostAsJsonAsync("/api/translation", new { text });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("Validation failed.", body.GetProperty("error").GetString());
        Assert.True(body.GetProperty("errors").TryGetProperty("text", out _));
    }
}

public sealed class TranslationApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    private readonly string _databaseDirectory =
        Path.Combine(AppContext.BaseDirectory, "TranslationApiTestDatabases", Guid.NewGuid().ToString("N"));
    private string DatabasePath => Path.Combine(_databaseDirectory, "vocabulary.db");

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.UseSetting("Sqlite:DataPath", DatabasePath);
        builder.UseSetting("Sqlite:Pooling", "false");
        builder.UseSetting("AzureTranslator:Key", "");
        builder.UseSetting("AzureTranslator:Endpoint", "");
        builder.UseSetting("AzureTranslator:Region", "");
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
