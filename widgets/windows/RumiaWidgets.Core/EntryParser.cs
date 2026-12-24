using System.Text.RegularExpressions;

namespace RumiaWidgets.Core;

public static partial class EntryParser
{
    [GeneratedRegex(@"^([01]?\d|2[0-3])[:.]([0-5]\d)\s+(.+)$")]
    private static partial Regex TimePrefix();

    public static (string Title, string? Time) Parse(string text)
    {
        var trimmed = text.Trim();
        var match = TimePrefix().Match(trimmed);
        if (!match.Success) return (trimmed, null);
        return (match.Groups[3].Value, $"{int.Parse(match.Groups[1].Value):00}:{match.Groups[2].Value}");
    }
}
