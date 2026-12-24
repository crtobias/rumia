using System.Globalization;
using System.Text.Json;

namespace RumiaWidgets.Core;

public static class CardData
{
    private static readonly CultureInfo Spanish = CultureInfo.GetCultureInfo("es-AR");

    public static string Build(IReadOnlyList<AgendaItem>? items, DateTime now, string apiUrl)
    {
        var date = now.ToString("dddd d 'de' MMMM", Spanish);
        var pending = items?.Count(item => !item.Done) ?? 0;
        var data = new
        {
            date = char.ToUpper(date[0], Spanish) + date[1..],
            summary = items is null ? "" : pending == 0 ? "Todo hecho" : $"{pending} pendiente{(pending == 1 ? "" : "s")}",
            message = items is null
                ? $"No encuentro Rumia en {apiUrl}. ¿Está corriendo?"
                : items.Count == 0 ? "Nada para hoy. Escribí abajo o pedíselo a Claude." : "",
            items = (items ?? []).Select(item => new
            {
                id = item.Id,
                title = item.Title,
                time = item.Time ?? "",
                done = item.Done,
                mark = item.Done ? "☑" : "☐",
                byClaude = item.CreatedBy == "claude",
            }),
        };
        return JsonSerializer.Serialize(data);
    }
}
