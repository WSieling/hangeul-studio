using KoreanLearning.Api.Data;
using KoreanLearning.Api.Models;

namespace KoreanLearning.Api.Endpoints;

public static class VocabularyEndpoints
{
    private const int KoreanTextMaxLength = 500;
    private const int EnglishMeaningMaxLength = 1_000;
    private const int RomanizationMaxLength = 500;
    private const int PronunciationNotesMaxLength = 1_000;
    private const int TagMaxLength = 50;
    private const int MaxTags = 20;
    private const int SearchMaxLength = 500;

    public static IEndpointRouteBuilder MapVocabularyEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/api/health", () => Results.Ok(new { status = "ok" }));
        endpoints.MapGet("/api/tags", ListTagsAsync);

        var entries = endpoints.MapGroup("/api/entries");
        entries.MapGet("/", ListAsync);
        entries.MapGet("/{id:long}", GetAsync);
        entries.MapPost("/", CreateAsync);
        entries.MapPut("/{id:long}", UpdateAsync);
        entries.MapDelete("/{id:long}", DeleteAsync);

        return endpoints;
    }

    private static async Task<IResult> ListAsync(
        string? search,
        string? tag,
        IEntryRepository repository,
        CancellationToken cancellationToken)
    {
        var errors = new Dictionary<string, string[]>();

        if (search?.Trim().Length > SearchMaxLength)
        {
            errors["search"] = [$"Search cannot exceed {SearchMaxLength} characters."];
        }

        if (tag?.Trim().Length > TagMaxLength)
        {
            errors["tag"] = [$"Tag cannot exceed {TagMaxLength} characters."];
        }

        if (errors.Count > 0)
        {
            return ValidationError(errors);
        }

        var results = await repository.ListAsync(
            new EntryFilter(search?.Trim(), tag?.Trim()),
            cancellationToken);
        return Results.Ok(results.Select(ToResponse));
    }

    private static async Task<IResult> ListTagsAsync(
        IEntryRepository repository,
        CancellationToken cancellationToken) =>
        Results.Ok(await repository.ListTagsAsync(cancellationToken));

    private static async Task<IResult> GetAsync(
        long id,
        IEntryRepository repository,
        CancellationToken cancellationToken)
    {
        var entry = await repository.GetAsync(id, cancellationToken);
        return entry is null
            ? NotFound()
            : Results.Ok(ToResponse(entry));
    }

    private static async Task<IResult> CreateAsync(
        SaveEntryRequest request,
        IEntryRepository repository,
        CancellationToken cancellationToken)
    {
        var validation = Validate(request);
        if (validation.Errors.Count > 0)
        {
            return ValidationError(validation.Errors);
        }

        Entry created;
        try
        {
            created = await repository.CreateAsync(
                new CreateEntry(
                    validation.KoreanText!,
                    validation.EnglishMeaning!,
                    validation.Romanization!,
                    validation.PronunciationNotes,
                    validation.Tags),
                cancellationToken);
        }
        catch (DuplicateEntryException)
        {
            return Duplicate();
        }

        return Results.Created($"/api/entries/{created.Id}", ToResponse(created));
    }

    private static async Task<IResult> UpdateAsync(
        long id,
        SaveEntryRequest request,
        IEntryRepository repository,
        CancellationToken cancellationToken)
    {
        var validation = Validate(request);
        if (validation.Errors.Count > 0)
        {
            return ValidationError(validation.Errors);
        }

        Entry? updated;
        try
        {
            updated = await repository.UpdateAsync(
                id,
                new UpdateEntry(
                    validation.KoreanText!,
                    validation.EnglishMeaning!,
                    validation.Romanization!,
                    validation.PronunciationNotes,
                    validation.Tags),
                cancellationToken);
        }
        catch (DuplicateEntryException)
        {
            return Duplicate();
        }

        return updated is null
            ? NotFound()
            : Results.Ok(ToResponse(updated));
    }

    private static async Task<IResult> DeleteAsync(
        long id,
        IEntryRepository repository,
        CancellationToken cancellationToken)
    {
        return await repository.DeleteAsync(id, cancellationToken)
            ? Results.NoContent()
            : NotFound();
    }

    private static ValidatedEntry Validate(SaveEntryRequest request)
    {
        var errors = new Dictionary<string, string[]>();
        var koreanText = request.KoreanText?.Trim();
        var englishMeaning = request.EnglishMeaning?.Trim();
        var romanization = request.Romanization?.Trim();
        var pronunciationNotes = string.IsNullOrWhiteSpace(request.PronunciationNotes)
            ? null
            : request.PronunciationNotes.Trim();

        ValidateRequiredText(
            koreanText,
            "koreanText",
            "Korean text",
            KoreanTextMaxLength,
            errors);
        ValidateRequiredText(
            englishMeaning,
            "englishMeaning",
            "English meaning",
            EnglishMeaningMaxLength,
            errors);
        ValidateRequiredText(
            romanization,
            "romanization",
            "Romanization",
            RomanizationMaxLength,
            errors);

        if (pronunciationNotes?.Length > PronunciationNotesMaxLength)
        {
            errors["pronunciationNotes"] =
                [$"Pronunciation notes cannot exceed {PronunciationNotesMaxLength} characters."];
        }

        var suppliedTags = request.Tags ?? [];
        if (suppliedTags.Count > MaxTags)
        {
            errors["tags"] = [$"No more than {MaxTags} tags are allowed."];
        }

        var normalizedTags = new List<string>();
        var invalidTagIndexes = new List<string>();
        for (var index = 0; index < suppliedTags.Count; index++)
        {
            var normalizedTag = suppliedTags[index]?.Trim().ToLowerInvariant();
            if (string.IsNullOrEmpty(normalizedTag) || normalizedTag.Length > TagMaxLength)
            {
                invalidTagIndexes.Add(index.ToString());
                continue;
            }

            if (!normalizedTags.Contains(normalizedTag, StringComparer.OrdinalIgnoreCase))
            {
                normalizedTags.Add(normalizedTag);
            }
        }

        if (invalidTagIndexes.Count > 0)
        {
            errors["tags"] =
                [$"Tags must be non-empty and cannot exceed {TagMaxLength} characters."];
        }

        normalizedTags.Sort(StringComparer.Ordinal);
        return new ValidatedEntry(
            koreanText,
            englishMeaning,
            romanization,
            pronunciationNotes,
            normalizedTags,
            errors);
    }

    private static void ValidateRequiredText(
        string? value,
        string field,
        string displayName,
        int maxLength,
        IDictionary<string, string[]> errors)
    {
        if (string.IsNullOrEmpty(value))
        {
            errors[field] = [$"{displayName} is required."];
        }
        else if (value.Length > maxLength)
        {
            errors[field] = [$"{displayName} cannot exceed {maxLength} characters."];
        }
    }

    private static IResult ValidationError(Dictionary<string, string[]> errors) =>
        Results.Json(
            new ApiError("Validation failed.", errors),
            statusCode: StatusCodes.Status400BadRequest);

    private static IResult NotFound() =>
        Results.Json(
            new ApiError("Entry not found."),
            statusCode: StatusCodes.Status404NotFound);

    private static IResult Duplicate() =>
        Results.Json(
            new ApiError(
                "A vocabulary entry with the same Korean text already exists."),
            statusCode: StatusCodes.Status409Conflict);

    private static EntryResponse ToResponse(Entry entry) =>
        new(
            entry.Id,
            entry.KoreanText,
            entry.EnglishMeaning,
            entry.Romanization,
            entry.PronunciationNotes ?? string.Empty,
            entry.Tags,
            entry.CreatedAt,
            entry.UpdatedAt);

    private sealed record ValidatedEntry(
        string? KoreanText,
        string? EnglishMeaning,
        string? Romanization,
        string? PronunciationNotes,
        IReadOnlyList<string> Tags,
        Dictionary<string, string[]> Errors);
}

public sealed record SaveEntryRequest(
    string? KoreanText,
    string? EnglishMeaning,
    string? Romanization,
    string? PronunciationNotes,
    IReadOnlyList<string?>? Tags);

public sealed record EntryResponse(
    long Id,
    string KoreanText,
    string EnglishMeaning,
    string Romanization,
    string PronunciationNotes,
    IReadOnlyList<string> Tags,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt);

public sealed record ApiError(
    string Error,
    IReadOnlyDictionary<string, string[]>? Errors = null);
