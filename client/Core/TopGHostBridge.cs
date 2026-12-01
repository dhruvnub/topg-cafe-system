using System.Runtime.InteropServices;
using System.Text.Json;

namespace TopG.Client;

/// <summary>
/// COM-visible WebView2 host object exposed as window.chrome.webview.hostObjects.topg.
/// Fast synchronous methods return JSON immediately; network operations dispatch async
/// and emit { type: "rpc", op, ... } messages back to React via PostWebMessageAsJson.
/// </summary>
[ComVisible(true)]
[ClassInterface(ClassInterfaceType.AutoDual)]
public sealed class TopGHostBridge
{
    readonly Controller _controller;

    internal TopGHostBridge(Controller controller) => _controller = controller;

    static string Json(object obj) => JsonSerializer.Serialize(obj);

    public string getInitialState() => _controller.GetBridgeStateJson();

    public string getInstalledApps() => _controller.GetInstalledAppsJson();

    public string refreshApps() => _controller.RefreshAppsJson();

    public string launchApp(string id)
    {
        var ok = _controller.LaunchAppById(id);
        return Json(new { ok });
    }

    public string loginMember(string user, string pass)
    {
        _ = _controller.LoginAsync(user, pass);
        return Json(new { accepted = true });
    }

    public string registerMember(string username, string name, string pass)
    {
        _ = _controller.RegisterAsync(name, username, pass);
        return Json(new { accepted = true });
    }

    public string redeemTicket(string code)
    {
        _ = _controller.RedeemTicketAsync(code);
        return Json(new { accepted = true });
    }

    public string endSession()
    {
        _ = _controller.EndSession();
        return Json(new { accepted = true });
    }

    public string changePassword(string user, string oldPw, string newPw)
    {
        _ = _controller.ChangePasswordAsync(user, oldPw, newPw);
        return Json(new { accepted = true });
    }

    public string staffExit(string adminKey)
    {
        _ = _controller.TryExitAsync(adminKey);
        return Json(new { accepted = true });
    }

    public string getPosItems()
    {
        _ = _controller.GetPosItemsAsync();
        return Json(new { accepted = true });
    }

    public string placeOrder(string itemsJson, string paymentMethod, string note)
    {
        _ = _controller.PlaceOrderAsync(itemsJson, paymentMethod, note);
        return Json(new { accepted = true });
    }

    public string getAvailableStations()
    {
        _ = _controller.GetAvailableStationsAsync();
        return Json(new { accepted = true });
    }

    public string transferSession(string toPc)
    {
        _ = _controller.TransferSessionAsync(toPc);
        return Json(new { accepted = true });
    }

    public string getChatHistory()
    {
        _ = _controller.GetChatHistoryAsync();
        return Json(new { accepted = true });
    }

    public string sendChat(string text)
    {
        _ = _controller.SendChatAsync(text);
        return Json(new { accepted = true });
    }

    public string getMasterVolume()
    {
        var (volume, muted) = MasterAudio.GetVolume();
        return Json(new { volume, muted });
    }

    public string setMasterVolume(int volume, bool muted)
    {
        var (v, m) = MasterAudio.SetVolume(volume, muted);
        return Json(new { volume = v, muted = m });
    }

    public void exitTestMode() => _controller.ExitTestMode();

    public void notifyActivity() => _controller.NotifyUserActivity();
}
