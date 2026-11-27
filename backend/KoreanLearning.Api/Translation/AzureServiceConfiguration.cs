using Microsoft.Extensions.Options;

namespace KoreanLearning.Api.Translation;

internal static class AzureServiceConfiguration
{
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

    public static bool TryGetTranslator(
        AzureTranslatorOptions options,
        out Uri endpoint,
        out string key,
        out string? region)
    {
        key = Normalize(options.Key) ?? string.Empty;
        region = Normalize(options.Region);
        var endpointValue = Normalize(options.Endpoint);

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
}
