using KoreanLearning.Api.Models;

namespace KoreanLearning.Api.Data;

public interface IEntryRepository
{
    Task<Entry> CreateAsync(CreateEntry entry, CancellationToken cancellationToken = default);

    Task<Entry?> GetAsync(long id, CancellationToken cancellationToken = default);

    Task<IReadOnlyList<Entry>> ListAsync(
        EntryFilter? filter = null,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<string>> ListTagsAsync(
        CancellationToken cancellationToken = default);

    Task<Entry?> UpdateAsync(
        long id,
        UpdateEntry entry,
        CancellationToken cancellationToken = default);

    Task<bool> DeleteAsync(long id, CancellationToken cancellationToken = default);
}
