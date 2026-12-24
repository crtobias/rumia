using System.Runtime.InteropServices;
using System.Text.Json;
using Microsoft.Windows.Widgets.Providers;
using RumiaWidgets.Core;

namespace RumiaWidgets;

[ComVisible(true), ComDefaultInterface(typeof(IWidgetProvider)), Guid("C8B6AA33-AF4F-4CBE-8853-A7A8FDBBDABC")]
internal sealed class WidgetProvider : IWidgetProvider
{
    private const string TodayDefinition = "Rumia_Hoy";
    private static readonly TimeSpan RefreshEvery = TimeSpan.FromMinutes(1);
    private static readonly ManualResetEvent NoWidgetsLeft = new(false);
    private static readonly string ApiUrl = Environment.GetEnvironmentVariable("RUMIA_API") ?? "http://localhost:8000";
    private static readonly string Template = File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Templates", "hoy.json"));

    private readonly Dictionary<string, bool> activeWidgets = [];
    private readonly AgendaClient agenda = new(new HttpClient { BaseAddress = new Uri(ApiUrl), Timeout = TimeSpan.FromSeconds(5) });
    private readonly Timer refresher;

    public WidgetProvider()
    {
        foreach (var info in WidgetManager.GetDefault().GetWidgetInfos())
            activeWidgets[info.WidgetContext.Id] = info.WidgetContext.IsActive;
        refresher = new Timer(_ => RefreshActive(), null, RefreshEvery, RefreshEvery);
    }

    public static WaitHandle EmptyWidgetListEvent => NoWidgetsLeft;

    public void CreateWidget(WidgetContext widgetContext)
    {
        if (widgetContext.DefinitionId != TodayDefinition) return;
        lock (activeWidgets) activeWidgets[widgetContext.Id] = true;
        _ = PushAsync(widgetContext.Id);
    }

    public void DeleteWidget(string widgetId, string customState)
    {
        lock (activeWidgets)
        {
            activeWidgets.Remove(widgetId);
            if (activeWidgets.Count == 0) NoWidgetsLeft.Set();
        }
    }

    public void OnActionInvoked(WidgetActionInvokedArgs actionInvokedArgs)
    {
        _ = HandleActionAsync(actionInvokedArgs.WidgetContext.Id, actionInvokedArgs.Verb, actionInvokedArgs.Data);
    }

    public void OnWidgetContextChanged(WidgetContextChangedArgs contextChangedArgs)
    {
        _ = PushAsync(contextChangedArgs.WidgetContext.Id);
    }

    public void Activate(WidgetContext widgetContext)
    {
        lock (activeWidgets) activeWidgets[widgetContext.Id] = true;
        _ = PushAsync(widgetContext.Id);
    }

    public void Deactivate(string widgetId)
    {
        lock (activeWidgets) activeWidgets[widgetId] = false;
    }

    private async Task HandleActionAsync(string widgetId, string verb, string data)
    {
        using var json = JsonDocument.Parse(string.IsNullOrWhiteSpace(data) ? "{}" : data);
        var root = json.RootElement;
        if (verb == "add" && root.TryGetProperty("entry", out var entry))
            await agenda.AddAsync(entry.GetString() ?? "", DateTime.Now);
        if (verb == "toggle" && root.TryGetProperty("id", out var id))
            await agenda.SetDoneAsync(ReadInt(id), !ReadBool(root, "done"));
        await PushAsync(widgetId);
    }

    private static int ReadInt(JsonElement value) => value.ValueKind == JsonValueKind.Number ? value.GetInt32() : int.Parse(value.GetString() ?? "0");

    private static bool ReadBool(JsonElement root, string name) =>
        root.TryGetProperty(name, out var value) && (value.ValueKind == JsonValueKind.True || string.Equals(value.ToString(), "true", StringComparison.OrdinalIgnoreCase));

    private void RefreshActive()
    {
        string[] ids;
        lock (activeWidgets) ids = activeWidgets.Where(pair => pair.Value).Select(pair => pair.Key).ToArray();
        foreach (var id in ids) _ = PushAsync(id);
    }

    private async Task PushAsync(string widgetId)
    {
        var items = await agenda.TodayAsync(DateTime.Now);
        WidgetManager.GetDefault().UpdateWidget(new WidgetUpdateRequestOptions(widgetId)
        {
            Template = Template,
            Data = CardData.Build(items, DateTime.Now, ApiUrl),
        });
    }
}
