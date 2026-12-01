using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

namespace TopG.Client;

/// <summary>
/// Single persistent WPF window hosting WebView2 for both the right-docked Lock Screen
/// (Topmost=true in kiosk mode with KeyBlocker) and the non-topmost full-screen Top G Home Screen
/// (Topmost=false, minimized + WebView2 suspended while games are running).
/// </summary>
sealed class MainWebWindow : Window
{
    const int HotkeyIdHome = 9001;
    const int WmHotkey = 0x0312;
    const uint VkF9 = 0x78;

    [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr hWnd, int id, uint fsModifiers, uint vk);
    [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr hWnd, int id);

    readonly WebView2 _web = new() { DefaultBackgroundColor = System.Drawing.Color.FromArgb(255, 9, 10, 13) };
    readonly TopGHostBridge _bridge;
    readonly string _pcName;
    readonly bool _test;
    readonly Func<string> _getStateJson;
    readonly Func<string> _getAppsJson;

    KeyBlocker? _blocker;
    HwndSource? _hwndSource;
    bool _isLocked = true;
    bool _allowClose;
    bool _webReady;
    bool _hotkeyRegistered;

    public event Action? Activity;
    public event Action<string>? MessagePosted;

    public MainWebWindow(
        TopGHostBridge bridge,
        string pcName,
        bool test,
        Func<string> getStateJson,
        Func<string> getAppsJson)
    {
        _bridge = bridge;
        _pcName = pcName;
        _test = test;
        _getStateJson = getStateJson;
        _getAppsJson = getAppsJson;

        Background = TopGTheme.Obsidian;
        UseLayoutRounding = true;
        SnapsToDevicePixels = true;

        var root = new Grid { Background = TopGTheme.Obsidian };
        root.Children.Add(_web);
        Content = root;

        ApplyWindowChromeForState(locked: true);

        Loaded += async (_, _) => await InitWebViewAsync();
        SourceInitialized += OnSourceInitialized;
        StateChanged += async (_, _) => await HandleWindowStateChangedAsync();
        Deactivated += async (_, _) => await HandleDeactivatedAsync();
        PreviewKeyDown += OnPreviewKeyDown;
        Closing += OnWindowClosing;
    }

    public void SetLockedMode()
    {
        _isLocked = true;
        UnregisterHomeHotkey();
        RestoreWebViewVisibility();
        ApplyWindowChromeForState(locked: true);
        if (!_test)
        {
            _blocker ??= new KeyBlocker();
        }
        Show();
        Activate();
    }

    public void SetHomeMode()
    {
        _isLocked = false;
        _blocker?.Dispose();
        _blocker = null;
        RestoreWebViewVisibility();
        ApplyWindowChromeForState(locked: false);
        RegisterHomeHotkey();
        Show();
        Activate();
    }

    public void BringToFront()
    {
        RestoreWebViewVisibility();
        if (WindowState == WindowState.Minimized)
            WindowState = _test ? WindowState.Normal : WindowState.Maximized;
        Topmost = !_isLocked ? false : !_test;
        Show();
        Activate();
    }

    public void MinimizeForLaunch()
    {
        if (_isLocked) return;
        WindowState = WindowState.Minimized;
        _ = SuspendWebViewAsync();
    }

    public void PostEvent(string type, object? data)
    {
        if (!_webReady || _web.CoreWebView2 == null) return;
        try
        {
            var payload = JsonSerializer.Serialize(new { type, data });
            _web.CoreWebView2.PostWebMessageAsJson(payload);
        }
        catch { }
    }

    public void PostRawMessage(object payload)
    {
        if (!_webReady || _web.CoreWebView2 == null) return;
        try
        {
            _web.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(payload));
        }
        catch { }
    }

    public bool IsSuspended => _web.Visibility != Visibility.Visible || WindowState == WindowState.Minimized;

    public void AllowClose()
    {
        _allowClose = true;
        _blocker?.Dispose();
        _blocker = null;
        UnregisterHomeHotkey();
        Close();
    }

    void ApplyWindowChromeForState(bool locked)
    {
        if (_test)
        {
            Title = locked ? $"Top G Client — {_pcName} (TEST MODE)" : $"Top G Home — {_pcName} (TEST MODE)";
            if (Width < 960 || double.IsNaN(Width)) Width = 1280;
            if (Height < 640 || double.IsNaN(Height)) Height = 800;
            MinWidth = 960;
            MinHeight = 640;
            WindowStyle = WindowStyle.SingleBorderWindow;
            ResizeMode = ResizeMode.CanResize;
            ShowInTaskbar = true;
            Topmost = false;
            WindowStartupLocation = WindowStartupLocation.CenterScreen;
            if (WindowState == WindowState.Minimized) WindowState = WindowState.Normal;
        }
        else
        {
            Title = $"Top G — {_pcName}";
            WindowStyle = WindowStyle.None;
            ResizeMode = ResizeMode.NoResize;
            WindowState = WindowState.Maximized;
            ShowInTaskbar = !locked;
            Topmost = locked;
            if (locked) _blocker ??= new KeyBlocker();
        }
    }

    async Task InitWebViewAsync()
    {
        try
        {
            var userDataDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "TopG", "WebView2");
            Directory.CreateDirectory(userDataDir);

            var env = await CoreWebView2Environment.CreateAsync(null, userDataDir);
            await _web.EnsureCoreWebView2Async(env);

            var core = _web.CoreWebView2;
            core.Settings.AreDevToolsEnabled = _test;
            core.Settings.AreDefaultContextMenusEnabled = _test;
            core.Settings.AreBrowserAcceleratorKeysEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsZoomControlEnabled = false;
            core.Settings.IsBuiltInErrorPageEnabled = false;

            var wwwrootDir = ResolveWwwrootDir();
            core.SetVirtualHostNameToFolderMapping(
                "topg.local",
                wwwrootDir,
                CoreWebView2HostResourceAccessKind.Allow);

            core.AddHostObjectToScript("topg", _bridge);

            core.NewWindowRequested += (_, e) => e.Handled = true;
            core.WebMessageReceived += (_, e) =>
            {
                Activity?.Invoke();
                MessagePosted?.Invoke(e.WebMessageAsJson);
            };
            core.NavigationCompleted += (_, _) =>
            {
                _webReady = true;
                try
                {
                    core.PostWebMessageAsJson($"{{\"type\":\"state\",\"data\":{_getStateJson()}}}");
                    core.PostWebMessageAsJson($"{{\"type\":\"apps\",\"data\":{_getAppsJson()}}}");
                }
                catch { }
            };

            core.Navigate("https://topg.local/index.html");
        }
        catch (Exception ex)
        {
            Program.LogError("WebView2 initialization failed", ex);
            MessageBox.Show(
                $"WebView2 initialization failed.\n\nEnsure Microsoft Edge WebView2 Runtime is installed and Ui/wwwroot/ exists.\n\n{ex}",
                "TopG Client Error",
                MessageBoxButton.OK,
                MessageBoxImage.Error);
        }
    }

    static string ResolveWwwrootDir()
    {
        var candidates = new[]
        {
            Path.Combine(AppContext.BaseDirectory, "Ui", "wwwroot"),
            Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "Ui", "wwwroot"))
        };
        foreach (var dir in candidates)
        {
            if (File.Exists(Path.Combine(dir, "index.html"))) return dir;
        }
        throw new DirectoryNotFoundException(
            $"Could not find Ui/wwwroot/index.html in:\n{string.Join("\n", candidates)}");
    }

    void RestoreWebViewVisibility()
    {
        if (_web.Visibility != Visibility.Visible)
            _web.Visibility = Visibility.Visible;
    }

    async Task SuspendWebViewAsync()
    {
        if (_isLocked || _web.CoreWebView2 == null) return;
        try
        {
            _web.Visibility = Visibility.Hidden;
            await _web.CoreWebView2.TrySuspendAsync();
        }
        catch { }
    }

    async Task HandleWindowStateChangedAsync()
    {
        if (WindowState == WindowState.Minimized && !_isLocked)
        {
            await SuspendWebViewAsync();
        }
        else if (WindowState != WindowState.Minimized)
        {
            RestoreWebViewVisibility();
        }
    }

    async Task HandleDeactivatedAsync()
    {
        if (_isLocked && !_test && !Dialog.IsOpen)
        {
            Topmost = true;
            Activate();
            return;
        }

        if (!_isLocked && WindowState == WindowState.Minimized)
        {
            await SuspendWebViewAsync();
        }
    }

    void OnSourceInitialized(object? sender, EventArgs e)
    {
        _hwndSource = PresentationSource.FromVisual(this) as HwndSource;
        _hwndSource?.AddHook(WndProc);
    }

    IntPtr WndProc(IntPtr hwnd, int msg, IntPtr wParam, IntPtr lParam, ref bool handled)
    {
        if (msg == WmHotkey && wParam.ToInt32() == HotkeyIdHome && !_isLocked)
        {
            BringToFront();
            handled = true;
        }
        return IntPtr.Zero;
    }

    void RegisterHomeHotkey()
    {
        if (_hotkeyRegistered || _hwndSource == null) return;
        try { _hotkeyRegistered = RegisterHotKey(_hwndSource.Handle, HotkeyIdHome, 0, VkF9); } catch { }
    }

    void UnregisterHomeHotkey()
    {
        if (!_hotkeyRegistered || _hwndSource == null) return;
        try { UnregisterHotKey(_hwndSource.Handle, HotkeyIdHome); } catch { }
        _hotkeyRegistered = false;
    }

    void OnPreviewKeyDown(object sender, KeyEventArgs e)
    {
        Activity?.Invoke();
        if (_test && e.Key == Key.Q && Keyboard.Modifiers == (ModifierKeys.Control | ModifierKeys.Shift))
        {
            _allowClose = true;
            Application.Current.Shutdown();
            return;
        }
        if (_isLocked && e.Key == Key.F12 && Keyboard.Modifiers == (ModifierKeys.Control | ModifierKeys.Shift))
        {
            PostEvent("openStaffExit", null);
            e.Handled = true;
        }
    }

    void OnWindowClosing(object? sender, CancelEventArgs e)
    {
        if (_allowClose)
        {
            UnregisterHomeHotkey();
            _blocker?.Dispose();
            _blocker = null;
            return;
        }

        if (_test && !_isLocked)
        {
            // In TestMode on Home screen, minimize cleanly to tray instead of breaking session unless Ctrl+Shift+Q is pressed
            e.Cancel = true;
            MinimizeForLaunch();
            return;
        }

        if (_test && _isLocked)
        {
            Application.Current.Shutdown();
            return;
        }

        e.Cancel = true;
    }
}
