using System.Text.Json;
using RumiaWidgets.Core;
using Xunit;

public class EntryParserTests
{
    [Theory]
    [InlineData("18:00 Llamar a Martín", "Llamar a Martín", "18:00")]
    [InlineData("9.30 Gimnasio", "Gimnasio", "09:30")]
    [InlineData("  Comprar pan ", "Comprar pan", null)]
    [InlineData("25:00 No es hora", "25:00 No es hora", null)]
    public void SplitsLeadingTime(string text, string title, string? time)
    {
        Assert.Equal((title, time), EntryParser.Parse(text));
    }
}

public class CardDataTests
{
    private static readonly DateTime Christmas = new(2026, 12, 24, 18, 0, 0);

    [Fact]
    public void CountsPendingAndMarksDone()
    {
        var items = new List<AgendaItem>
        {
            new(1, "Revisar widgets", "2026-12-24", "09:30", true, "app"),
            new(2, "Llamar a Martín", "2026-12-24", null, false, "claude"),
        };
        using var json = JsonDocument.Parse(CardData.Build(items, Christmas, "http://localhost:8000"));
        var root = json.RootElement;
        Assert.Equal("Jueves 24 de diciembre", root.GetProperty("date").GetString());
        Assert.Equal("1 pendiente", root.GetProperty("summary").GetString());
        Assert.Equal("", root.GetProperty("message").GetString());
        Assert.Equal("☑", root.GetProperty("items")[0].GetProperty("mark").GetString());
        Assert.True(root.GetProperty("items")[1].GetProperty("byClaude").GetBoolean());
    }

    [Fact]
    public void ExplainsWhenTheApiIsDown()
    {
        using var json = JsonDocument.Parse(CardData.Build(null, Christmas, "http://localhost:8000"));
        Assert.Contains("No encuentro Rumia", json.RootElement.GetProperty("message").GetString());
        Assert.Equal(0, json.RootElement.GetProperty("items").GetArrayLength());
    }

    [Fact]
    public void TemplateOnlyUsesFieldsTheDataHas()
    {
        var template = File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Templates", "hoy.json"));
        using var data = JsonDocument.Parse(CardData.Build([new(1, "x", "2026-12-24", null, false, "app")], Christmas, "u"));
        var fields = data.RootElement.EnumerateObject().Select(p => p.Name)
            .Concat(data.RootElement.GetProperty("items")[0].EnumerateObject().Select(p => p.Name)).ToHashSet();
        foreach (System.Text.RegularExpressions.Match match in System.Text.RegularExpressions.Regex.Matches(template, @"\$\{(\w+)"))
            Assert.Contains(match.Groups[1].Value, fields);
        JsonDocument.Parse(template).Dispose();
    }
}

public class AgendaClientIntegrationTests
{
    [Fact]
    public async Task AddsMarksAndReadsAgainstARealApi()
    {
        var apiUrl = Environment.GetEnvironmentVariable("RUMIA_API");
        if (string.IsNullOrEmpty(apiUrl)) return;
        var client = new AgendaClient(new HttpClient { BaseAddress = new Uri(apiUrl) });
        var today = DateTime.Now;
        Assert.True(await client.AddAsync("07:45 Prueba desde el widget de Windows", today));
        var added = (await client.TodayAsync(today))!.Single(item => item.Title == "Prueba desde el widget de Windows");
        Assert.Equal("07:45", added.Time);
        Assert.True(await client.SetDoneAsync(added.Id, true));
        Assert.True((await client.TodayAsync(today))!.Single(item => item.Id == added.Id).Done);
        await new HttpClient().DeleteAsync($"{apiUrl}/agenda/{added.Id}");
    }

    [Fact]
    public async Task ReturnsNullWhenTheApiIsDown()
    {
        var client = new AgendaClient(new HttpClient { BaseAddress = new Uri("http://127.0.0.1:9"), Timeout = TimeSpan.FromSeconds(2) });
        Assert.Null(await client.TodayAsync(DateTime.Now));
    }
}
