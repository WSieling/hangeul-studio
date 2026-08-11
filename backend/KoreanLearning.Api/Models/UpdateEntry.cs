namespace KoreanLearning.Api.Models;

public sealed record UpdateEntry(
    string KoreanText,
    string EnglishMeaning,
    string Romanization,
    string? PronunciationNotes = null,
    IEnumerable<string>? Tags = null);
