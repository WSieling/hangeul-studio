namespace KoreanLearning.Api.Models;

public sealed record CreateEntry(
    string KoreanText,
    string EnglishMeaning,
    string Romanization,
    string? PronunciationNotes = null,
    IEnumerable<string>? Tags = null);
