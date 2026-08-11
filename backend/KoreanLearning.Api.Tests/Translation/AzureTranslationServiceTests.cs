using System.Net;
using System.Text;
using KoreanLearning.Api.Translation;
using Microsoft.Extensions.Options;

namespace KoreanLearning.Api.Tests.Translation;

public sealed class AzureTranslationServiceTests
{
    [Fact]
    public async Task TranslateAsync_SendsAzureV3ContractAndReturnsTranslation()
    {
        HttpRequestMessage? capturedRequest = null;
        string? capturedBody = null;
        var handler = new DelegateHandler(async (request, _) =>
        {
            capturedRequest = request;
            capturedBody = await request.Content!.ReadAsStringAsync();
            return JsonResponse("""[{"translations":[{"text":"Hello","to":"en"}]}]""");
        });
        var service = CreateService(handler, region: "westus2");

        var result = await service.TranslateKoreanToEnglishAsync("안녕하세요", CancellationToken.None);

        Assert.Equal(HttpStatusCode.OK, (HttpStatusCode)result.StatusCode);
        Assert.True(result.Response.Configured);
        Assert.True(result.Response.Success);
        Assert.Equal("ko", result.Response.SourceLanguage);
        Assert.Equal("en", result.Response.TargetLanguage);
        Assert.Equal("안녕하세요", result.Response.SourceText);
        Assert.Equal("Hello", result.Response.TranslatedText);
        Assert.Equal(
            "https://translator.example/translate?api-version=3.0&from=ko&to=en",
            capturedRequest!.RequestUri!.ToString());
        Assert.Equal("test-key", capturedRequest.Headers.GetValues("Ocp-Apim-Subscription-Key").Single());
        Assert.Equal("westus2", capturedRequest.Headers.GetValues("Ocp-Apim-Subscription-Region").Single());
        Assert.Equal("""[{"text":"\uC548\uB155\uD558\uC138\uC694"}]""", capturedBody);
    }

    [Theory]
    [InlineData("", "https://translator.example")]
    [InlineData("YOUR_KEY_HERE", "https://translator.example")]
    [InlineData("REPLACE_ME", "https://translator.example")]
    [InlineData("test-key", "")]
    [InlineData("test-key", "YOUR_ENDPOINT_HERE")]
    public async Task TranslateAsync_BlankOrPlaceholderConfigReturnsNotConfigured(
        string key,
        string endpoint)
    {
        var handler = new DelegateHandler((_, _) =>
            throw new InvalidOperationException("HTTP should not be called."));
        var service = CreateService(handler, key: key, endpoint: endpoint);

        var result = await service.TranslateKoreanToEnglishAsync("안녕", CancellationToken.None);

        Assert.Equal(HttpStatusCode.OK, (HttpStatusCode)result.StatusCode);
        Assert.False(result.Response.Configured);
        Assert.False(result.Response.Success);
        Assert.Equal("translation_not_configured", result.Response.Error!.Code);
    }

    [Fact]
    public async Task TranslateAsync_UpstreamFailureReturnsNonSecretError()
    {
        var service = CreateService(
            new DelegateHandler((_, _) =>
                Task.FromResult(new HttpResponseMessage(HttpStatusCode.Unauthorized)
                {
                    Content = new StringContent("""{"error":{"message":"test-key is invalid"}}""")
                })));

        var result = await service.TranslateKoreanToEnglishAsync("안녕", CancellationToken.None);

        Assert.Equal(HttpStatusCode.BadGateway, (HttpStatusCode)result.StatusCode);
        Assert.Equal("translation_upstream_error", result.Response.Error!.Code);
        Assert.DoesNotContain("test-key", result.Response.Error.Message);
    }

    [Fact]
    public async Task TranslateAsync_TimeoutReturnsGatewayTimeout()
    {
        var service = CreateService(
            new DelegateHandler(async (_, cancellationToken) =>
            {
                await Task.Delay(Timeout.InfiniteTimeSpan, cancellationToken);
                throw new InvalidOperationException("Unreachable.");
            }),
            timeoutSeconds: 1);

        var result = await service.TranslateKoreanToEnglishAsync("안녕", CancellationToken.None);

        Assert.Equal(HttpStatusCode.GatewayTimeout, (HttpStatusCode)result.StatusCode);
        Assert.Equal("translation_timeout", result.Response.Error!.Code);
    }

    [Fact]
    public async Task TranslateAsync_CallerCancellationIsPropagated()
    {
        var service = CreateService(
            new DelegateHandler(async (_, cancellationToken) =>
            {
                await Task.Delay(Timeout.InfiniteTimeSpan, cancellationToken);
                throw new InvalidOperationException("Unreachable.");
            }));
        using var cancellation = new CancellationTokenSource();
        cancellation.Cancel();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() =>
            service.TranslateKoreanToEnglishAsync("안녕", cancellation.Token));
    }

    private static AzureTranslationService CreateService(
        HttpMessageHandler handler,
        string key = "test-key",
        string endpoint = "https://translator.example",
        string? region = null,
        int timeoutSeconds = 10)
    {
        var client = new HttpClient(handler) { Timeout = Timeout.InfiniteTimeSpan };
        return new AzureTranslationService(
            new FakeHttpClientFactory(client),
            Options.Create(new AzureTranslatorOptions
            {
                Key = key,
                Endpoint = endpoint,
                Region = region,
                TimeoutSeconds = timeoutSeconds
            }));
    }

    private static HttpResponseMessage JsonResponse(string json) =>
        new(HttpStatusCode.OK)
        {
            Content = new StringContent(json, Encoding.UTF8, "application/json")
        };

    private sealed class FakeHttpClientFactory(HttpClient client) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name)
        {
            Assert.Equal(AzureTranslationService.HttpClientName, name);
            return client;
        }
    }

    private sealed class DelegateHandler(
        Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> sendAsync)
        : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request,
            CancellationToken cancellationToken) =>
            sendAsync(request, cancellationToken);
    }
}
