using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;

namespace KoreanLearning.Api.Tests.Api;

public sealed class SpeechTokenApiTests
{
    [Fact]
    public async Task IssueToken_WhenSpeechConfigurationIsMissingReturnsUnavailable()
    {
        await using var factory = new SpeechTokenApiFactory(configured: false);
        using var client = factory.CreateClient();

        var response = await client.PostAsync("/api/speech-token", null);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        Assert.Contains("AZURE_SPEECH_KEY", body.GetProperty("error").GetString());
    }

    [Fact]
    public async Task IssueToken_ReturnsShortLivedTokenWithoutExposingTheKey()
    {
        await using var factory = new SpeechTokenApiFactory(configured: true);
        using var client = factory.CreateClient();

        var response = await client.PostAsync("/api/speech-token", null);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("speech-token", body.GetProperty("token").GetString());
        Assert.Equal("eastus", body.GetProperty("region").GetString());
        Assert.DoesNotContain("secret-key", await response.Content.ReadAsStringAsync());
        Assert.True(body.GetProperty("expiresAt").GetDateTimeOffset() > DateTimeOffset.UtcNow);
    }
}

internal sealed class SpeechTokenApiFactory(bool configured)
    : WebApplicationFactory<Program>, IAsyncLifetime
{
    private readonly string _databaseDirectory =
        Path.Combine(AppContext.BaseDirectory, "SpeechTokenApiTestDatabases", Guid.NewGuid().ToString("N"));
    private string DatabasePath => Path.Combine(_databaseDirectory, "vocabulary.db");

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.UseSetting("Sqlite:DataPath", DatabasePath);
        builder.UseSetting("Sqlite:Pooling", "false");
        builder.UseSetting("AZURE_SPEECH_KEY", configured ? "secret-key" : "");
        builder.UseSetting("AZURE_SPEECH_REGION", configured ? "eastus" : "");
        builder.ConfigureServices(services =>
            services.AddHttpClient("AzureSpeechToken")
                .ConfigurePrimaryHttpMessageHandler(() =>
                    new StubSpeechTokenHandler()));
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

    private sealed class StubSpeechTokenHandler : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request,
            CancellationToken cancellationToken)
        {
            Assert.Equal(
                "secret-key",
                request.Headers.GetValues("Ocp-Apim-Subscription-Key").Single());
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent("speech-token")
            });
        }
    }
}
