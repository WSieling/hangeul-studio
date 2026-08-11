namespace KoreanLearning.Api.Translation;

public sealed record TranslationRequest(string? Text);

public sealed record TranslationResponse(
    bool Configured,
    bool Success,
    string? SourceLanguage = null,
    string? TargetLanguage = null,
    string? SourceText = null,
    string? TranslatedText = null,
    TranslationError? Error = null);

public sealed record TranslationError(string Code, string Message);

public sealed record TranslationResult(TranslationResponse Response, int StatusCode);
