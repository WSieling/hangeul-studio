using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.Options;

namespace KoreanLearning.Api.Translation;

public sealed class AzureTranslationService(
    IHttpClientFactory httpClientFactory,
    IOptions<AzureTranslatorOptions> options) : ITranslationService
{
    public const string HttpClientName = "AzureTranslator";

    private static readonly HashSet<string> PlaceholderValues = new(StringComparer.OrdinalIgnoreCase)
    {
        "YOUR_KEY_HERE",
        "YOUR_ENDPOINT_HERE",
        "YOUR_REGION_HERE",
        "REPLACE_ME",
        "CHANGEME",
        "<YOUR_KEY>",
        "<YOUR_ENDPOINT>",
        "<YOUR_REGION>"
    };

    private readonly AzureTranslatorOptions _options = options.Value;

    public async Task<TranslationResult> TranslateKoreanToEnglishAsync(
        string text,
        CancellationToken cancellationToken)
    {
        if (!TryGetConfiguration(out var endpoint, out var key, out var region))
        {
            return new TranslationResult(
                new TranslationResponse(
                    Configured: false,
                    Success: false,
                    Error: new TranslationError(
                        "translation_not_configured",
                        "Translation is not configured.")),
                StatusCodes.Status200OK);
        }

        using var request = new HttpRequestMessage(
            HttpMethod.Post,
            new Uri(endpoint, "translate?api-version=3.0&from=ko&to=en"))
        {
            Content = JsonContent.Create(new[] { new AzureTranslationRequest(text) })
        };
        request.Headers.Add("Ocp-Apim-Subscription-Key", key);
        if (region is not null)
        {
            request.Headers.Add("Ocp-Apim-Subscription-Region", region);
        }

        var timeoutSeconds = Math.Clamp(_options.TimeoutSeconds, 1, 30);
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(TimeSpan.FromSeconds(timeoutSeconds));

        try
        {
            var client = httpClientFactory.CreateClient(HttpClientName);
            using var response = await client.SendAsync(
                request,
                HttpCompletionOption.ResponseHeadersRead,
                timeout.Token);

            if (!response.IsSuccessStatusCode)
            {
                return UpstreamFailure("translation_upstream_error", "Translation service returned an error.");
            }

            var payload = await response.Content.ReadFromJsonAsync<AzureTranslationResponse[]>(
                cancellationToken: timeout.Token);
            var translatedText = payload?.FirstOrDefault()?.Translations?.FirstOrDefault()?.Text;
            if (string.IsNullOrWhiteSpace(translatedText))
            {
                return UpstreamFailure(
                    "translation_invalid_response",
                    "Translation service returned an invalid response.");
            }

            return new TranslationResult(
                new TranslationResponse(
                    Configured: true,
                    Success: true,
                    SourceLanguage: "ko",
                    TargetLanguage: "en",
                    SourceText: text,
                    TranslatedText: translatedText),
                StatusCodes.Status200OK);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            return UpstreamFailure("translation_timeout", "Translation service timed out.", gatewayTimeout: true);
        }
        catch (HttpRequestException)
        {
            return UpstreamFailure("translation_upstream_error", "Translation service is unavailable.");
        }
        catch (JsonException)
        {
            return UpstreamFailure(
                "translation_invalid_response",
                "Translation service returned an invalid response.");
        }
    }

    private bool TryGetConfiguration(
        out Uri endpoint,
        out string key,
        out string? region)
    {
        key = Normalize(_options.Key) ?? string.Empty;
        region = Normalize(_options.Region);
        var endpointValue = Normalize(_options.Endpoint);

        if (string.IsNullOrEmpty(key)
            || endpointValue is null
            || !Uri.TryCreate(
                endpointValue.TrimEnd('/') + "/",
                UriKind.Absolute,
                out endpoint!)
            || (endpoint.Scheme != Uri.UriSchemeHttps && endpoint.Scheme != Uri.UriSchemeHttp))
        {
            endpoint = null!;
            return false;
        }

        return true;
    }

    private static string? Normalize(string? value)
    {
        var normalized = value?.Trim();
        return string.IsNullOrEmpty(normalized) || PlaceholderValues.Contains(normalized)
            ? null
            : normalized;
    }

    private static TranslationResult UpstreamFailure(
        string code,
        string message,
        bool gatewayTimeout = false) =>
        new(
            new TranslationResponse(
                Configured: true,
                Success: false,
                Error: new TranslationError(code, message)),
            gatewayTimeout
                ? StatusCodes.Status504GatewayTimeout
                : StatusCodes.Status502BadGateway);

    private sealed record AzureTranslationRequest(string Text);
    private sealed record AzureTranslationResponse(AzureTranslation[]? Translations);
    private sealed record AzureTranslation(string? Text, string? To);
}
