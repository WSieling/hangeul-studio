using KoreanLearning.Api.Translation;

namespace KoreanLearning.Api.Endpoints;

public static class TranslationEndpoints
{
    private const int MaxTextLength = 5_000;

    public static IEndpointRouteBuilder MapTranslationEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapPost("/api/translation", TranslateAsync);
        return endpoints;
    }

    private static async Task<IResult> TranslateAsync(
        TranslationRequest request,
        ITranslationService translationService,
        CancellationToken cancellationToken)
    {
        var text = request.Text?.Trim();
        if (string.IsNullOrEmpty(text))
        {
            return ValidationError("Korean text is required.");
        }

        if (text.Length > MaxTextLength)
        {
            return ValidationError($"Korean text cannot exceed {MaxTextLength} characters.");
        }

        var result = await translationService.TranslateKoreanToEnglishAsync(text, cancellationToken);
        return Results.Json(result.Response, statusCode: result.StatusCode);
    }

    private static IResult ValidationError(string message) =>
        Results.Json(
            new
            {
                error = "Validation failed.",
                errors = new Dictionary<string, string[]> { ["text"] = [message] }
            },
            statusCode: StatusCodes.Status400BadRequest);
}
