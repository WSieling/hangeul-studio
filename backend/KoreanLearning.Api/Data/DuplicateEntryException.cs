namespace KoreanLearning.Api.Data;

public sealed class DuplicateEntryException : InvalidOperationException
{
    public DuplicateEntryException()
        : base("A vocabulary entry with the same Korean text already exists.")
    {
    }
}
