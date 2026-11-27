using KoreanLearning.Api.Translation;
using Microsoft.Extensions.Options;

namespace KoreanLearning.Api.Endpoints;

public static class SpeechTokenEndpoints
{
    public const string HttpClientName = "AzureSpeechToken";
    private static readonly TimeSpan TokenLifetime = TimeSpan.FromMinutes(9);

    public static IEndpointRouteBuilder MapSpeechTokenEndpoints(
        this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapPost("/api/speech-token", IssueTokenAsync);
        return endpoints;
    }

    private static async Task<IResult> IssueTokenAsync(
        IHttpClientFactory httpClientFactory,
        IOptions<AzureSpeechOptions> options,
        CancellationToken cancellationToken)
    {
        var key = options.Value.Key?.Trim();
        var region = options.Value.Region?.Trim();
        if (string.IsNullOrEmpty(key) || string.IsNullOrEmpty(region))
        {
            return Results.Json(
                new { error = "Azure Speech requires AZURE_SPEECH_KEY and AZURE_SPEECH_REGION." },
                statusCode: StatusCodes.Status503ServiceUnavailable);
        }

        using var request = new HttpRequestMessage(
            HttpMethod.Post,
            $"https://{region}.api.cognitive.microsoft.com/sts/v1.0/issueToken");
        request.Headers.Add("Ocp-Apim-Subscription-Key", key);

        var timeoutSeconds = Math.Clamp(options.Value.TimeoutSeconds, 1, 30);
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(TimeSpan.FromSeconds(timeoutSeconds));

        try
        {
            var client = httpClientFactory.CreateClient(HttpClientName);
            using var response = await client.SendAsync(request, timeout.Token);
            if (!response.IsSuccessStatusCode)
            {
                return Results.Json(
                    new { error = "Azure Speech rejected the token request. Check that the configured resource supports Speech." },
                    statusCode: StatusCodes.Status502BadGateway);
            }

            var token = await response.Content.ReadAsStringAsync(timeout.Token);
            if (string.IsNullOrWhiteSpace(token))
            {
                return Results.Json(
                    new { error = "Azure Speech returned an invalid token response." },
                    statusCode: StatusCodes.Status502BadGateway);
            }

            return Results.Ok(new
            {
                token,
                region,
                expiresAt = DateTimeOffset.UtcNow.Add(TokenLifetime)
            });
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            return Results.Json(
                new { error = "Azure Speech token request timed out." },
                statusCode: StatusCodes.Status504GatewayTimeout);
        }
        catch (HttpRequestException)
        {
            return Results.Json(
                new { error = "Azure Speech token service is unavailable." },
                statusCode: StatusCodes.Status502BadGateway);
        }
    }
}
