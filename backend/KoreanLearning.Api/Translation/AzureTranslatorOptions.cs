namespace KoreanLearning.Api.Translation;

public sealed class AzureTranslatorOptions
{
    public const string SectionName = "AzureTranslator";

    public string? Key { get; init; }
    public string? Endpoint { get; init; }
    public string? Region { get; init; }
    public int TimeoutSeconds { get; init; } = 10;
}
