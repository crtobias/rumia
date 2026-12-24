using System.Text.Json.Serialization;

namespace RumiaWidgets.Core;

public sealed record AgendaItem(
    [property: JsonPropertyName("id")] int Id,
    [property: JsonPropertyName("title")] string Title,
    [property: JsonPropertyName("day")] string Day,
    [property: JsonPropertyName("time")] string? Time,
    [property: JsonPropertyName("done")] bool Done,
    [property: JsonPropertyName("created_by")] string CreatedBy);
