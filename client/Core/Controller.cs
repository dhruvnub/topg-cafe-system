using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Http.Json;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using System.Windows;
using System.Windows.Threading;
using Microsoft.AspNetCore.SignalR.Client;

namespace TopG.Client;

sealed class Controller
{
    static string Cfg(string k) => ClientConfig.Get(k);
    static bool Flag(string k) => ClientConfig.Flag(k);
    static void UI(Action a) => Application.Current.Dispatcher.BeginInvoke(a);

    string _server = ClientConfig.NormalizeServerUrl(Cfg("ServerUrl"));
    readonly string _key = Cfg("ClientKey");
    readonly int _idleShutdown = int.TryParse(Cfg("AutoShutDownInterval"), out var n) ? n : 0;
    readonly bool _canRegister = !string.Equals(Cfg("AccountCreationAllowed"), "False", StringComparison.OrdinalIgnoreCase);
    readonly bool _test = Flag("TestMode");
    readonly bool _trial = Flag("LockdownTrial");
    readonly bool _resetEnabled = !string.Equals(Cfg("ResetSessionEnabled"), "False", StringComparison.OrdinalIgnoreCase);
    readonly bool _resetInTest = Flag("ResetSessionInTestMode");
    readonly string _resetScript = string.IsNullOrWhiteSpace(Cfg("ResetSessionScript")) ? @"scripts\Reset-Session.ps1" : Cfg("ResetSessionScript").Trim();
    readonly string _resetArgs = Cfg("ResetSessionArgs").Trim();

    int _resetting;
    HttpClient _http = new();
    readonly DispatcherTimer _idle = new() { Interval = TimeSpan.FromSeconds(1) };
    readonly DispatcherTimer _sessionTick = new() { Interval = TimeSpan.FromSeconds(1) };
    string _pcName = "";
    int _idleSeconds;
    string _idleCountdown = "";
    string _statusMessage = "";
    bool _serverConnected;
    SessionInfo? _s;
    MainWebWindow? _win;
    TopGHostBridge? _bridge;
    TrayIcon? _tray;
    HubConnection? _hub;
    List<DiscoveredApp> _apps = new();
    string? _customWallpaperDataUri;

    public void Start()
    {
        _pcName = ResolveName();
        if (string.IsNullOrWhiteSpace(_server)) _server = "http://127.0.0.1:5000";
        _http = NewHttp(_server);
        RefreshWallpaperCache();

        if (!_test) Lockdown.Apply();
        if (_trial)
        {
            var t = new DispatcherTimer { Interval = TimeSpan.FromSeconds(120) };
            t.Tick += (_, _) => { Lockdown.Restore(); Environment.Exit(0); };
            t.Start();
        }

        _bridge = new TopGHostBridge(this);
        _win = new MainWebWindow(
            _bridge,
            _pcName,
            _test,
            GetBridgeStateJson,
            GetInstalledAppsJson);
        _win.Activity += NotifyUserActivity;

        _idle.Tick += (_, _) =>
        {
            if (_s != null || _trial || _test || _idleShutdown <= 0)
            {
                if (_idleCountdown.Length > 0)
                {
                    _idleCountdown = "";
                    _win?.PostEvent("countdown", "");
                }
                return;
            }
            _idleSeconds++;
            var left = Math.Max(0, _idleShutdown - _idleSeconds);
            _idleCountdown = $"Auto-shutdown in {left / 60:00}:{left % 60:00}";
            _win?.PostEvent("countdown", _idleCountdown);
            if (left == 0) Run("shutdown", "/s /t 0");
        };
        _idle.Start();

        _sessionTick.Tick += (_, _) => OnSessionTick();

        var act = new DispatcherTimer { Interval = TimeSpan.FromSeconds(10) };
        act.Tick += async (_, _) => await ReportActivity();
        act.Start();

        _win.SetLockedMode();
        _ = PreloadAppsAsync();
        _ = ConnectHub();
    }

    static string ResolveName()
    {
        var n = Cfg("ClientName").Trim();
        if (n.Length > 0) return n.Replace(' ', '-');
        foreach (var ni in NetworkInterface.GetAllNetworkInterfaces().Where(i => i.OperationalStatus == OperationalStatus.Up))
            foreach (var ua in ni.GetIPProperties().UnicastAddresses.Where(a => a.Address.AddressFamily == AddressFamily.InterNetwork))
            {
                var b = ua.Address.GetAddressBytes();
                if (b[0] == 127 || b[0] == 169) continue;
                return $"PC-{Math.Max(1, b[3] - 100):D2}";
            }
        return Environment.MachineName;
    }

    HttpClient NewHttp(string url)
    {
        var clean = ClientConfig.NormalizeServerUrl(url);
        if (!Uri.TryCreate(clean, UriKind.Absolute, out var uri) || (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps))
            throw new InvalidOperationException($"Invalid ServerUrl in App.config: '{url}'. Expected e.g. http://127.0.0.1:5000");
        var h = new HttpClient { BaseAddress = uri, Timeout = TimeSpan.FromSeconds(10) };
        h.DefaultRequestHeaders.Add("X-Client-Key", _key);
        return h;
    }

    void SetServer(string url) { _server = ClientConfig.NormalizeServerUrl(url); _http = NewHttp(_server); }

    static async Task<string?> Discover()
    {
        try
        {
            using var udp = new UdpClient { EnableBroadcast = true };
            var msg = Encoding.ASCII.GetBytes("TOPG?");
            await udp.SendAsync(msg, msg.Length, new IPEndPoint(IPAddress.Broadcast, 5001));
            var task = udp.ReceiveAsync();
            if (await Task.WhenAny(task, Task.Delay(2500)) != task) return null;
            var r = task.Result;
            var text = Encoding.ASCII.GetString(r.Buffer);
            return text.StartsWith("TOPG|", StringComparison.Ordinal)
                   && int.TryParse(text[5..].Trim(), out var port)
                   && port is > 0 and <= 65535
                ? $"http://{r.RemoteEndPoint.Address}:{port}"
                : null;
        }
        catch { return null; }
    }

    // ----- wallpaper -----
    static string WallpaperPath => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "TopG", "wallpaper.img");

    void RefreshWallpaperCache()
    {
        try
        {
            if (!File.Exists(WallpaperPath)) { _customWallpaperDataUri = null; return; }
            var bytes = File.ReadAllBytes(WallpaperPath);
            if (bytes.Length == 0) { _customWallpaperDataUri = null; return; }
            var mime = bytes.Length >= 3 && bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF
                ? "image/jpeg"
                : bytes.Length >= 4 && bytes[0] == 0x52 && bytes[1] == 0x49 && bytes[2] == 0x46 && bytes[3] == 0x46
                    ? "image/webp"
                    : "image/png";
            _customWallpaperDataUri = $"data:{mime};base64,{Convert.ToBase64String(bytes)}";
        }
        catch { _customWallpaperDataUri = null; }
    }

    async Task SyncWallpaper()
    {
        try
        {
            var r = await _http.GetAsync("/api/wallpaper");
            Directory.CreateDirectory(Path.GetDirectoryName(WallpaperPath)!);
            if (r.IsSuccessStatusCode) await File.WriteAllBytesAsync(WallpaperPath, await r.Content.ReadAsByteArrayAsync());
            else if (r.StatusCode == HttpStatusCode.NotFound && File.Exists(WallpaperPath)) File.Delete(WallpaperPath);
            else return;
            RefreshWallpaperCache();
            UI(() => PushState());
        }
        catch { }
    }

    // ----- SignalR hub -----
    void BuildHub()
    {
        _hub = new HubConnectionBuilder()
            .WithUrl($"{_server}/hub?pc={Uri.EscapeDataString(_pcName)}&key={Uri.EscapeDataString(_key)}")
            .WithAutomaticReconnect(new InfiniteRetry()).Build();
        _hub.On<string, string>("Command", (cmd, text) => UI(() => OnCommand(cmd, text)));
        _hub.On<StartMsg>("StartSession", m => UI(() => BeginSession(m)));
        _hub.On<double, double, double, bool>("State", (rem, el, amt, paused) => UI(() => ApplyState(rem, el, amt, paused)));
        _hub.On<TelemetryMsg>("Telemetry", t => UI(() => ApplyTelemetry(t)));
        _hub.On<JsonElement>("PosItems", items => UI(() => OnPosItemsUpdated(items)));
        _hub.On("Wallpaper", () => { _ = SyncWallpaper(); });
        _hub.On<string>("Chat", text => UI(() => ReceiveChat(text)));
        _hub.Reconnected += connId => { UI(() => { _serverConnected = true; PushState(); }); _ = GetPosItemsAsync(); return Task.CompletedTask; };
        _hub.Reconnecting += ex => { UI(() => { _serverConnected = false; PushState(); }); _ = WatchReconnect(); return Task.CompletedTask; };
    }

    async Task WatchReconnect()
    {
        await Task.Delay(20000);
        if (_hub == null || _hub.State == HubConnectionState.Connected) return;
        var url = await Discover();
        if (url != null && url != _server)
        {
            try { await _hub.StopAsync(); } catch { }
            SetServer(url);
            await ConnectHub();
        }
    }

    async Task ConnectHub()
    {
        if (string.IsNullOrWhiteSpace(Cfg("ServerUrl")))
        {
            var u = await Discover();
            if (u != null) SetServer(u);
        }
        int fails = 0;
        while (true)
        {
            try
            {
                BuildHub();
                await _hub!.StartAsync();
                UI(() => { _serverConnected = true; PushState(); });
                _ = SyncWallpaper();
                _ = GetPosItemsAsync();
                return;
            }
            catch
            {
                UI(() => { _serverConnected = false; PushState(); });
                if (++fails >= 3)
                {
                    fails = 0;
                    var u = await Discover();
                    if (u != null && u != _server) SetServer(u);
                }
                await Task.Delay(5000);
            }
        }
    }

    void OnCommand(string cmd, string text)
    {
        switch (cmd)
        {
            case "Lock":
                EndLocal(triggerReset: true, status: text);
                break;
            case "Shutdown": Run("shutdown", "/s /t 0"); break;
            case "Restart": Run("shutdown", "/r /t 0"); break;
            case "Message":
                if (_win != null && !_win.IsSuspended) _win.PostEvent("toast", new { text, tone = "info" });
                new StaffMessage(text).Show();
                break;
        }
    }

    static void Run(string file, string args) => Process.Start(new ProcessStartInfo(file, args) { CreateNoWindow = true, UseShellExecute = false });

    // ----- apps scanner -----
    async Task PreloadAppsAsync()
    {
        var scanned = await Task.Run(() => InstalledAppsScanner.ScanAll());
        UI(() =>
        {
            InstalledAppsScanner.HydrateIcons(scanned);
            _apps = scanned;
            _win?.PostRawMessage(new { type = "apps", data = BuildAppsDto(_apps) });
        });
    }

    public string RefreshAppsJson()
    {
        var scanned = InstalledAppsScanner.ScanAll();
        InstalledAppsScanner.HydrateIcons(scanned);
        _apps = scanned;
        var dto = BuildAppsDto(_apps);
        _win?.PostRawMessage(new { type = "apps", data = dto });
        return JsonSerializer.Serialize(dto);
    }

    public string GetInstalledAppsJson()
    {
        if (_apps.Count == 0)
        {
            var scanned = InstalledAppsScanner.ScanAll();
            InstalledAppsScanner.HydrateIcons(scanned);
            _apps = scanned;
        }
        return JsonSerializer.Serialize(BuildAppsDto(_apps));
    }

    static object[] BuildAppsDto(List<DiscoveredApp> apps)
    {
        HashSet<string> running;
        try { running = Process.GetProcesses().Select(p => p.ProcessName).ToHashSet(StringComparer.OrdinalIgnoreCase); }
        catch { running = new HashSet<string>(StringComparer.OrdinalIgnoreCase); }

        return apps.Select(a => new
        {
            id = a.Id,
            title = a.Title,
            category = a.Category,
            subtitle = a.Subtitle,
            iconDataUri = a.IconDataUri ?? "",
            isRunning = a.ProcessNames.Any(pn => running.Contains(pn))
        }).ToArray();
    }

    public bool LaunchAppById(string id)
    {
        var app = _apps.FirstOrDefault(a => string.Equals(a.Id, id, StringComparison.OrdinalIgnoreCase));
        if (app == null) return false;
        var ok = InstalledAppsScanner.LaunchApp(app);
        if (ok) UI(() => _win?.MinimizeForLaunch());
        return ok;
    }

    // ----- sessions -----
    void BeginSession(StartMsg m)
    {
        var started = DateTime.TryParse(m.startedAt, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var dt)
            ? dt.ToUniversalTime()
            : DateTime.UtcNow;
        var s = new SessionInfo
        {
            Token = m.token,
            Mode = m.mode,
            Customer = m.customer,
            Tier = m.tier,
            StartedAt = started,
            Purchased = m.purchasedMinutes
        };
        s.Elapsed = Math.Max(0, (DateTime.UtcNow - started).TotalMinutes);
        s.Remaining = m.mode == "Open" ? -1 : m.mode == "Fixed" ? Math.Max(0, m.purchasedMinutes - s.Elapsed) : double.NaN;
        OpenWidget(s);
    }

    void ApplyState(double rem, double el, double amt, bool paused)
    {
        if (_s == null) return;
        _s.Elapsed = el;
        if (_s.Mode == "Fixed")
        {
            var total = (decimal)amt;
            var used = _s.Purchased > 0
                ? Math.Round(total * (decimal)Math.Clamp(el / _s.Purchased, 0.0, 1.0), 2)
                : total;
            _s.Amount = used;
            _s.RemainingBalance = Math.Max(0m, total - used);
        }
        else
        {
            _s.Amount = (decimal)amt;
        }
        _s.Paused = paused;
        _s.SyncedAt = DateTime.UtcNow;
        _s.Remaining = _s.Mode == "Open" ? -1 : rem;
        PushSessionTick();
    }

    void ApplyTelemetry(TelemetryMsg t)
    {
        if (_s == null) return;
        _s.Mode = t.mode;
        _s.Customer = t.customer;
        _s.Tier = t.tier;
        _s.Purchased = t.purchasedMinutes;
        _s.Elapsed = t.elapsedMinutes;
        _s.Amount = t.usedBalanceInr;
        _s.RemainingBalance = t.remainingBalanceInr;
        _s.Paused = t.paused;
        _s.SyncedAt = DateTime.UtcNow;
        _s.Remaining = t.mode == "Open" ? -1 : (t.remainingMinutes ?? double.NaN);
        PushSessionTick();
    }

    void OpenWidget(SessionInfo s)
    {
        _s = s;
        _statusMessage = "";
        _tray?.Dispose();
        _tray = new TrayIcon(
            onOpenHome: () => UI(() => { _win?.BringToFront(); PushState(); }),
            onEndSession: () => _ = EndSession());

        _sessionTick.Start();
        _win?.SetHomeMode();
        PushState();
        OnSessionTick();
        _ = GetChatHistoryAsync();
        _ = GetPosItemsAsync();
    }

    void OnSessionTick()
    {
        if (_s == null) { _sessionTick.Stop(); return; }
        var timerStr = FormatSessionTimer(_s, out _);
        _tray?.UpdateTooltip($"Top G {_pcName} \u2022 {timerStr}" + (_s.Paused ? " (Paused)" : ""));
        if (_win != null && !_win.IsSuspended)
        {
            PushSessionTick();
            if (DateTime.UtcNow.Second % 3 == 0 && _apps.Count > 0)
                _win.PostEvent("running", GetRunningAppIds());
        }
    }

    string[] GetRunningAppIds()
    {
        try
        {
            var running = Process.GetProcesses().Select(p => p.ProcessName).ToHashSet(StringComparer.OrdinalIgnoreCase);
            return _apps.Where(a => a.ProcessNames.Any(pn => running.Contains(pn))).Select(a => a.Id).ToArray();
        }
        catch { return Array.Empty<string>(); }
    }

    public async Task EndSession()
    {
        var t = _s?.Token;
        decimal? amt = null;
        if (t != null)
        {
            try
            {
                var r = await _http.PostAsJsonAsync("/api/session/end", new { token = t });
                if (r.IsSuccessStatusCode) amt = (await r.Content.ReadFromJsonAsync<EndResp>())?.amount ?? 0m;
            }
            catch { }
        }

        var finalStatus = amt != null
            ? "Session ended. Total: \u20B9" + amt.Value.ToString("N2", CultureInfo.GetCultureInfo("en-IN"))
            : "";

        await UIAsync(() =>
        {
            EndLocal(triggerReset: true, status: finalStatus);
            _win?.PostRawMessage(new { type = "rpc", op = "endSession", ok = true, amount = amt ?? 0m, message = finalStatus });
        });
    }

    void EndLocal(bool triggerReset = true, string status = "")
    {
        _s = null;
        _sessionTick.Stop();
        _tray?.Dispose();
        _tray = null;
        _idleSeconds = 0;
        if (!string.IsNullOrWhiteSpace(status)) _statusMessage = status;
        _win?.SetLockedMode();
        PushState();
        if (triggerReset) _ = RunPostSessionCleanupAsync();
    }

    static Task UIAsync(Action action)
        => Application.Current.Dispatcher.InvokeAsync(action).Task;

    string? ResolveResetScriptPath()
    {
        if (Path.IsPathRooted(_resetScript)) return File.Exists(_resetScript) ? _resetScript : null;
        var inBase = Path.Combine(AppContext.BaseDirectory, _resetScript);
        if (File.Exists(inBase)) return inBase;
        var inRepo = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "..", _resetScript));
        return File.Exists(inRepo) ? inRepo : null;
    }

    async Task RunPostSessionCleanupAsync()
    {
        if (!_resetEnabled || (_test && !_resetInTest)) return;
        if (Interlocked.Exchange(ref _resetting, 1) == 1) return;
        try
        {
            var script = ResolveResetScriptPath();
            if (script == null) return;
            var args = $"-NoProfile -NonInteractive -ExecutionPolicy Bypass -File \"{script}\"";
            if (_resetArgs.Length > 0) args += " " + _resetArgs;
            var psi = new ProcessStartInfo("powershell.exe", args)
            {
                CreateNoWindow = true,
                UseShellExecute = false,
                WorkingDirectory = Path.GetDirectoryName(script) ?? AppContext.BaseDirectory
            };
            using var proc = Process.Start(psi);
            if (proc != null) await proc.WaitForExitAsync();
        }
        catch { }
        finally { Interlocked.Exchange(ref _resetting, 0); }
    }

    // ----- chat -----
    void ReceiveChat(string text)
    {
        if (_s == null) return;
        _win?.PostEvent("chat", new
        {
            id = DateTime.UtcNow.Ticks,
            pc = _pcName,
            fromStaff = true,
            text,
            at = DateTime.UtcNow.ToString("o")
        });
    }

    public async Task GetChatHistoryAsync()
    {
        try
        {
            var r = await _http.GetAsync($"/api/chat?pcName={Uri.EscapeDataString(_pcName)}");
            if (!r.IsSuccessStatusCode)
            {
                EmitRpc("getChatHistory", false, "Could not load chat history.");
                return;
            }
            var raw = await r.Content.ReadAsStringAsync();
            var list = JsonSerializer.Deserialize<JsonElement>(raw);
            EmitRpc("getChatHistory", true, data: list);
        }
        catch
        {
            EmitRpc("getChatHistory", false, "Cannot reach server.");
        }
    }

    public async Task SendChatAsync(string text)
    {
        var clean = (text ?? "").Trim();
        if (clean.Length == 0)
        {
            EmitRpc("sendChat", false, "Message cannot be empty.");
            return;
        }
        try
        {
            var r = await _http.PostAsJsonAsync("/api/chat", new { pcName = _pcName, text = clean });
            if (!r.IsSuccessStatusCode)
            {
                EmitRpc("sendChat", false, (await r.Content.ReadAsStringAsync()).Trim());
                return;
            }
            var raw = await r.Content.ReadAsStringAsync();
            var msg = JsonSerializer.Deserialize<JsonElement>(raw);
            EmitRpc("sendChat", true, data: msg);
        }
        catch
        {
            EmitRpc("sendChat", false, "Cannot reach server.");
        }
    }

    // ----- POS / F&B Orders -----
    void OnPosItemsUpdated(JsonElement items)
    {
        _win?.PostRawMessage(new { type = "posItems", data = items });
    }

    public async Task GetPosItemsAsync()
    {
        try
        {
            var r = await _http.GetAsync("/api/pos/items");
            if (!r.IsSuccessStatusCode)
            {
                EmitRpc("getPosItems", false, "Failed to load snacks menu.");
                return;
            }
            var raw = await r.Content.ReadAsStringAsync();
            var items = JsonSerializer.Deserialize<JsonElement>(raw);
            EmitRpc("getPosItems", true, data: items);
            UI(() => _win?.PostRawMessage(new { type = "posItems", data = items }));
        }
        catch
        {
            EmitRpc("getPosItems", false, "Cannot reach server.");
        }
    }

    public async Task PlaceOrderAsync(string itemsJson, string paymentMethod, string note)
    {
        try
        {
            var items = JsonSerializer.Deserialize<JsonElement>(string.IsNullOrWhiteSpace(itemsJson) ? "[]" : itemsJson);
            var payload = new
            {
                stationName = _pcName,
                items,
                paymentMethod = string.IsNullOrWhiteSpace(paymentMethod) ? "Cash" : paymentMethod.Trim(),
                note = (note ?? "").Trim(),
                sessionToken = _s?.Token ?? ""
            };
            var r = await _http.PostAsJsonAsync("/api/portal/order", payload);
            if (!r.IsSuccessStatusCode)
            {
                var err = (await r.Content.ReadAsStringAsync()).Trim();
                EmitRpc("placeOrder", false, string.IsNullOrEmpty(err) ? "Order failed." : err);
                return;
            }
            var raw = await r.Content.ReadAsStringAsync();
            var dto = JsonSerializer.Deserialize<JsonElement>(raw);
            EmitRpc("placeOrder", true, message: "Order sent to counter!", data: dto);
        }
        catch
        {
            EmitRpc("placeOrder", false, "Cannot reach server.");
        }
    }

    // ----- Self-service PC-to-PC Transfer -----
    public async Task GetAvailableStationsAsync()
    {
        try
        {
            var r = await _http.GetAsync($"/api/stations/available?exclude={Uri.EscapeDataString(_pcName)}");
            if (!r.IsSuccessStatusCode)
            {
                EmitRpc("getAvailableStations", false, "Could not fetch available PCs.");
                return;
            }
            var raw = await r.Content.ReadAsStringAsync();
            var list = JsonSerializer.Deserialize<JsonElement>(raw);
            EmitRpc("getAvailableStations", true, data: list);
        }
        catch
        {
            EmitRpc("getAvailableStations", false, "Cannot reach server.");
        }
    }

    public async Task TransferSessionAsync(string toPc)
    {
        var target = (toPc ?? "").Trim();
        if (target.Length == 0)
        {
            EmitRpc("transferSession", false, "Choose a destination PC.");
            return;
        }
        try
        {
            var r = await _http.PostAsJsonAsync("/api/sessions/transfer", new
            {
                fromPc = _pcName,
                toPc = target,
                token = _s?.Token ?? ""
            });
            if (!r.IsSuccessStatusCode)
            {
                var err = (await r.Content.ReadAsStringAsync()).Trim();
                EmitRpc("transferSession", false, string.IsNullOrEmpty(err) ? "Transfer failed." : err);
                return;
            }
            EmitRpc("transferSession", true, message: $"Moved session to {target}.", data: new { to = target });
        }
        catch
        {
            EmitRpc("transferSession", false, "Cannot reach server.");
        }
    }

    // ----- activity -----
    async Task ReportActivity()
    {
        if (_s == null) return;
        try
        {
            var (app, title) = Fg.Get();
            if (app.StartsWith("TopG", StringComparison.OrdinalIgnoreCase)) return;
            await _http.PostAsJsonAsync("/api/activity", new { pcName = _pcName, app, title });
        }
        catch { }
    }

    // ----- bridge state & auth -----
    public void NotifyUserActivity() => _idleSeconds = 0;

    public void ExitTestMode()
    {
        if (!_test) return;
        UI(() =>
        {
            _tray?.Dispose();
            _tray = null;
            _win?.AllowClose();
            Application.Current.Shutdown();
        });
    }

    public string GetBridgeStateJson() => JsonSerializer.Serialize(BuildStateDto());

    object BuildStateDto() => new
    {
        view = _s == null ? "locked" : "home",
        pcName = _pcName,
        canRegister = _canRegister,
        testMode = _test,
        serverConnected = _serverConnected,
        idleCountdown = _idleCountdown,
        statusMessage = _statusMessage,
        wallpaperUrl = _customWallpaperDataUri ?? "/assets/topg_wallpaper.png",
        logoUrl = "/assets/topg_logo.png",
        session = BuildSessionDto()
    };

    object? BuildSessionDto()
    {
        if (_s == null) return null;
        var timerText = FormatSessionTimer(_s, out var lowTime);
        return new
        {
            token = _s.Token,
            mode = _s.Mode,
            customer = _s.Customer,
            tier = _s.Tier,
            purchasedMinutes = _s.Purchased,
            remainingMinutes = double.IsNaN(_s.Remaining) ? (double?)null : _s.Remaining,
            elapsedMinutes = _s.Elapsed,
            amountInr = _s.Amount,
            remainingBalanceInr = _s.RemainingBalance,
            paused = _s.Paused,
            lowTime,
            timerText
        };
    }

    static string FormatSessionTimer(SessionInfo s, out bool lowTime)
    {
        var d = s.Paused ? 0 : (DateTime.UtcNow - s.SyncedAt).TotalMinutes;
        lowTime = false;
        if (s.Mode == "Open") return "OPEN " + Fmt(s.Elapsed + d);
        if (double.IsNaN(s.Remaining)) return "--:--:--";
        var rem = Math.Max(0, s.Remaining - d);
        lowTime = !s.Paused && rem <= 5.0;
        return Fmt(rem);
    }

    static string Fmt(double minutes)
    {
        var t = TimeSpan.FromMinutes(Math.Max(0, minutes));
        return $"{(int)t.TotalHours:00}:{t.Minutes:00}:{t.Seconds:00}";
    }

    void PushState() => _win?.PostEvent("state", BuildStateDto());
    void PushSessionTick() => _win?.PostEvent("tick", BuildSessionDto());

    void EmitRpc(string op, bool ok, string? error = null, string? message = null, object? data = null)
        => UI(() => _win?.PostRawMessage(new { type = "rpc", op, ok, error, message, data }));

    public async Task RedeemTicketAsync(string code)
    {
        var clean = (code ?? "").Trim().ToUpperInvariant();
        if (clean.Length == 0)
        {
            EmitRpc("redeemTicket", false, "Enter your 6-digit ticket code.");
            return;
        }
        try
        {
            var r = await _http.PostAsJsonAsync("/api/client/redeem-ticket", new { code = clean, pcName = _pcName });
            if (!r.IsSuccessStatusCode)
            {
                var err = (await r.Content.ReadAsStringAsync()).Trim();
                EmitRpc("redeemTicket", false, string.IsNullOrEmpty(err) ? "Invalid ticket code." : err);
                return;
            }
            var res = (await r.Content.ReadFromJsonAsync<TicketRedeemResp>())!;
            await UIAsync(() =>
            {
                OpenWidget(new SessionInfo
                {
                    Token = res.token,
                    Mode = "Fixed",
                    Customer = res.username,
                    Tier = "WalkIn",
                    Purchased = res.minutes,
                    Remaining = res.balanceMinutes,
                    Amount = 0m,
                    RemainingBalance = res.amountInr
                });
            });
            EmitRpc("redeemTicket", true, message: $"Ticket {res.code} activated.");
        }
        catch
        {
            EmitRpc("redeemTicket", false, "Cannot reach server.");
        }
    }

    public async Task TryExitAsync(string adminKey)
    {
        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Get, "/api/admin/pcs");
            req.Headers.Add("X-Admin-Key", adminKey ?? "");
            var r = await _http.SendAsync(req);
            if (!r.IsSuccessStatusCode)
            {
                EmitRpc("staffExit", false, "Wrong admin key, or server unreachable.");
                return;
            }
            EmitRpc("staffExit", true);
            Lockdown.Restore();
            await UIAsync(() =>
            {
                _tray?.Dispose();
                _win?.AllowClose();
                Environment.Exit(0);
            });
        }
        catch
        {
            EmitRpc("staffExit", false, "Wrong admin key, or server unreachable.");
        }
    }

    public async Task RegisterAsync(string fullName, string u, string p)
    {
        var username = (u ?? "").Trim();
        if (string.IsNullOrWhiteSpace(username))
        {
            EmitRpc("registerMember", false, "Please choose a username.");
            return;
        }
        try
        {
            var r = await _http.PostAsJsonAsync("/api/register", new { username, password = p ?? "", fullName = (fullName ?? "").Trim() });
            if (r.IsSuccessStatusCode)
            {
                EmitRpc("registerMember", true, message: "Account created. You can log in now.", data: new { username });
            }
            else
            {
                var err = (await r.Content.ReadAsStringAsync()).Trim();
                EmitRpc("registerMember", false, string.IsNullOrEmpty(err) ? "Registration failed." : err);
            }
        }
        catch
        {
            EmitRpc("registerMember", false, "Cannot reach server.");
        }
    }

    public async Task LoginAsync(string u, string p)
    {
        try
        {
            var r = await _http.PostAsJsonAsync("/api/session/start", new { username = (u ?? "").Trim(), password = p ?? "", pcName = _pcName });
            if (!r.IsSuccessStatusCode)
            {
                var err = (await r.Content.ReadAsStringAsync()).Trim();
                EmitRpc("loginMember", false, string.IsNullOrEmpty(err) ? "Invalid credentials." : err);
                return;
            }
            var s = (await r.Content.ReadFromJsonAsync<StartResp>())!;
            await UIAsync(() =>
            {
                OpenWidget(new SessionInfo
                {
                    Token = s.token,
                    Mode = "Wallet",
                    Customer = s.username,
                    Tier = string.IsNullOrWhiteSpace(s.tier) ? "Member" : s.tier,
                    Remaining = s.balanceMinutes,
                    Amount = 0m,
                    RemainingBalance = s.walletBalance
                });
            });
            EmitRpc("loginMember", true);
        }
        catch
        {
            EmitRpc("loginMember", false, "Cannot reach server.");
        }
    }

    public async Task ChangePasswordAsync(string user, string oldPw, string newPw)
    {
        try
        {
            var r = await _http.PostAsJsonAsync("/api/change-password", new { username = user, oldPassword = oldPw, newPassword = newPw });
            if (r.IsSuccessStatusCode)
                EmitRpc("changePassword", true, message: "Password changed.");
            else
                EmitRpc("changePassword", false, (await r.Content.ReadAsStringAsync()).Trim());
        }
        catch
        {
            EmitRpc("changePassword", false, "Cannot reach server.");
        }
    }
}
