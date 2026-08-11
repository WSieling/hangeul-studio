namespace KoreanLearning.Api.Models;

public sealed record Entry(
    long Id,
    string KoreanText,
    string EnglishMeaning,
    string Romanization,
    string? PronunciationNotes,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    IReadOnlyList<string> Tags);
