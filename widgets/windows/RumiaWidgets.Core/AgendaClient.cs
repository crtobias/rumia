using System.Net.Http.Json;

namespace RumiaWidgets.Core;

public sealed class AgendaClient(HttpClient http)
{
    public static string IsoDay(DateTime date) => date.ToString("yyyy-MM-dd");

    public async Task<IReadOnlyList<AgendaItem>?> TodayAsync(DateTime today)
    {
        try
        {
            var day = IsoDay(today);
            return await http.GetFromJsonAsync<List<AgendaItem>>($"/agenda?start={day}&end={day}");
        }
        catch (HttpRequestException)
        {
            return null;
        }
        catch (TaskCanceledException)
        {
            return null;
        }
    }

    public async Task<bool> AddAsync(string entry, DateTime today)
    {
        var (title, time) = EntryParser.Parse(entry);
        if (title.Length == 0) return false;
        var response = await SafeSend(() => http.PostAsJsonAsync("/agenda", new { title, time, day = IsoDay(today) }));
        return response?.IsSuccessStatusCode ?? false;
    }

    public async Task<bool> SetDoneAsync(int id, bool done)
    {
        var response = await SafeSend(() => http.PatchAsJsonAsync($"/agenda/{id}", new { done }));
        return response?.IsSuccessStatusCode ?? false;
    }

    private static async Task<HttpResponseMessage?> SafeSend(Func<Task<HttpResponseMessage>> send)
    {
        try
        {
            return await send();
        }
        catch (HttpRequestException)
        {
            return null;
        }
        catch (TaskCanceledException)
        {
            return null;
        }
    }
}
