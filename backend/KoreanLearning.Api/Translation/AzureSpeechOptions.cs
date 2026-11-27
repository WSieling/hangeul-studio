namespace KoreanLearning.Api.Translation;

public sealed class AzureSpeechOptions
{
    public string? Key { get; set; }
    public string? Region { get; set; }
    public int TimeoutSeconds { get; set; } = 10;
}
