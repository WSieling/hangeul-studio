namespace KoreanLearning.Api.Models;

public sealed record EntryFilter(
    string? Search = null,
    string? Tag = null);
