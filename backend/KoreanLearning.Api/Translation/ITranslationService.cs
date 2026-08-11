namespace KoreanLearning.Api.Translation;

public interface ITranslationService
{
    Task<TranslationResult> TranslateKoreanToEnglishAsync(
        string text,
        CancellationToken cancellationToken);
}
