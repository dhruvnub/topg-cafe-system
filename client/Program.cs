using System.Collections.Specialized;
using System.Configuration;
using System.IO;
using System.Windows;

namespace TopG.Client;

/// <summary>
/// Loads App.config settings reliably for both dotnet run and published builds,
/// with environment variable overrides for production deployments.
/// </summary>
static class ClientConfig
{
    static readonly Dictionary<string, string> EnvOverrides = new(StringComparer.OrdinalIgnoreCase)
    {
        ["ServerUrl"] = "TOPG_SERVER_URL",
        ["ClientKey"] = "TOPG_CLIENT_KEY",
        ["ClientName"] = "TOPG_CLIENT_NAME"
    };

    static readonly Lazy<NameValueCollection> Settings = new(LoadSettings);

    static NameValueCollection LoadSettings()
    {
        try
        {
            var appSettings = ConfigurationManager.AppSettings;
            if (appSettings != null && appSettings.Count > 0) return appSettings;

            var candidates = new[]
            {
                AppDomain.CurrentDomain.GetData("APP_CONFIG_FILE")?.ToString(),
                Path.Combine(AppContext.BaseDirectory, "TopG.Client.dll.config"),
                Path.Combine(AppContext.BaseDirectory, "TopG.Client.exe.config"),
                Path.Combine(AppContext.BaseDirectory, "App.config"),
                Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "App.config"))
            };

            foreach (var path in candidates.Where(p => !string.IsNullOrWhiteSpace(p) && File.Exists(p)).Distinct(StringComparer.OrdinalIgnoreCase))
            {
                var map = new ExeConfigurationFileMap { ExeConfigFilename = path };
                var cfg = ConfigurationManager.OpenMappedExeConfiguration(map, ConfigurationUserLevel.None);
                var nvc = new NameValueCollection();
                foreach (KeyValueConfigurationElement item in cfg.AppSettings.Settings)
                    nvc[item.Key] = item.Value;
                if (nvc.Count > 0) return nvc;
            }
        }
        catch (Exception ex)
        {
            throw new InvalidOperationException("Failed to load client App.config settings: " + ex.Message, ex);
        }
        return new NameValueCollection();
    }

    public static string Get(string key)
    {
        if (EnvOverrides.TryGetValue(key, out var envVar))
        {
            var envValue = Environment.GetEnvironmentVariable(envVar);
            if (!string.IsNullOrWhiteSpace(envValue))
                return envValue.Trim();
        }
        return Settings.Value[key] ?? "";
    }

    public static bool Flag(string key) => string.Equals(Get(key).Trim(), "True", StringComparison.OrdinalIgnoreCase);

    public static bool SafeFlag(string key, bool fallback = false)
    {
        try { return Flag(key); }
        catch { return fallback; }
    }

    public static string NormalizeServerUrl(string raw)
    {
        var s = (raw ?? "").Trim();
        // Recover cleanly if a markdown link like [http://127.0.0.1:5000](http://127.0.0.1:5000) was pasted.
        if (s.StartsWith("[") && s.Contains("](") && s.EndsWith(")"))
        {
            var idx = s.IndexOf("](", StringComparison.Ordinal);
            s = s[(idx + 2)..^1].Trim();
        }
        return s.TrimEnd('/');
    }
}

static class Program
{
    const long MaxLogBytes = 1024 * 1024; // 1 MiB rotation cap
    static readonly object LogLock = new();

    static string LogDir => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "TopG", "logs");

    static string LogPath => Path.Combine(LogDir, "client.log");

    [STAThread]
    static void Main()
    {
        AppDomain.CurrentDomain.UnhandledException += (_, e) =>
            ReportFatal("Unhandled startup/runtime error", e.ExceptionObject as Exception ?? new Exception(e.ExceptionObject?.ToString() ?? "Unknown error"));

        TaskScheduler.UnobservedTaskException += (_, e) =>
        {
            LogError("Unobserved task error", e.Exception);
            e.SetObserved();
        };

        Mutex? single = null;
        bool first;
        try
        {
            single = new Mutex(true, @"Global\TopG_Client_SingleInstance", out first);
        }
        catch (UnauthorizedAccessException)
        {
            first = false;
        }

        using var singleGuard = single;
        if (!first)
        {
            LogInfo("TopG Client launch skipped: another instance is already running.");
            if (ClientConfig.SafeFlag("TestMode"))
                MessageBox.Show("TopG Client is already running.", "TopG Client", MessageBoxButton.OK, MessageBoxImage.Information);
            return;
        }

        LogInfo($"TopG Client starting (BaseDirectory={AppContext.BaseDirectory}).");
        Application.ResourceAssembly ??= typeof(Program).Assembly;

        try
        {
            var app = new Application { ShutdownMode = ShutdownMode.OnExplicitShutdown };
            app.DispatcherUnhandledException += (_, e) =>
            {
                e.Handled = true;
                ReportFatal("TopG Client UI / XAML error", e.Exception);
                app.Shutdown(1);
            };

            app.Startup += (_, _) =>
            {
                try
                {
                    var ctrl = new Controller();
                    ctrl.Start();
                }
                catch (Exception ex)
                {
                    ReportFatal("TopG Client failed to start", ex);
                    app.Shutdown(1);
                }
            };

            app.Run();
        }
        catch (Exception ex)
        {
            ReportFatal("TopG Client startup exception", ex);
        }
    }

    internal static void LogInfo(string message) => WriteLog("INFO", message);

    internal static void LogError(string title, Exception ex)
    {
        WriteLog("ERROR", $"{title}: {ex}");
        try { Console.Error.WriteLine($"{title}: {ex}"); } catch { }
    }

    static void WriteLog(string level, string message)
    {
        try
        {
            lock (LogLock)
            {
                Directory.CreateDirectory(LogDir);
                if (File.Exists(LogPath) && new FileInfo(LogPath).Length >= MaxLogBytes)
                {
                    var archivePath = Path.Combine(LogDir, "client.log.1");
                    File.Move(LogPath, archivePath, overwrite: true);
                }

                var line = $"[{DateTimeOffset.Now:yyyy-MM-dd HH:mm:ss.fff zzz}] [{level}] {message}{Environment.NewLine}";
                File.AppendAllText(LogPath, line);
            }
        }
        catch { }
    }

    static void ReportFatal(string title, Exception ex)
    {
        LogError(title, ex);
        try
        {
            MessageBox.Show(
                $"{title}:\n\n{ex.Message}\n\nCheck App.config and %LOCALAPPDATA%\\TopG\\logs\\client.log for details.",
                "TopG Client Error",
                MessageBoxButton.OK,
                MessageBoxImage.Error);
        }
        catch { }
    }
}
