using System.Runtime.InteropServices;
using RumiaWidgets;

const uint LocalServer = 0x4;
const uint MultipleUse = 0x1;

WinRT.ComWrappersSupport.InitializeComWrappers();

if (args.Contains("-RegisterProcessAsComServer"))
{
    ComServer.Register(typeof(WidgetProvider).GUID, new WidgetProviderFactory<WidgetProvider>(), LocalServer, MultipleUse, out var cookie);
    WidgetProvider.EmptyWidgetListEvent.WaitOne();
    ComServer.Revoke(cookie);
}

internal static partial class ComServer
{
    [LibraryImport("ole32.dll", EntryPoint = "CoRegisterClassObject")]
    private static partial int CoRegisterClassObject(in Guid classId, IntPtr factory, uint context, uint flags, out uint cookie);

    [LibraryImport("ole32.dll", EntryPoint = "CoRevokeClassObject")]
    private static partial int CoRevokeClassObject(uint cookie);

    public static void Register(Guid classId, object factory, uint context, uint flags, out uint cookie)
    {
        var unknown = Marshal.GetIUnknownForObject(factory);
        Marshal.ThrowExceptionForHR(CoRegisterClassObject(classId, unknown, context, flags, out cookie));
    }

    public static void Revoke(uint cookie) => CoRevokeClassObject(cookie);
}
