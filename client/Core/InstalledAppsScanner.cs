using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using Microsoft.Win32;

namespace TopG.Client;

sealed class DiscoveredApp
{
    public string Id { get; init; } = "";
    public string Title { get; init; } = "";
    public string Category { get; init; } = "Apps"; // Games | Apps | Mouse & Gear
    public string Subtitle { get; init; } = "";
    public string LaunchTarget { get; init; } = "";
    public string Arguments { get; init; } = "";
    public string WorkingDir { get; init; } = "";
    public string IconPath { get; init; } = "";
    public ImageSource? Icon { get; set; }
    public string? IconDataUri { get; set; }
    public List<string> ProcessNames { get; init; } = new();
}

sealed class LauncherConfig
{
    public List<string> hidePatterns { get; set; } = new();
    public List<PinnedAppConfig> pinnedApps { get; set; } = new();
}

sealed class PinnedAppConfig
{
    public string title { get; set; } = "";
    public string category { get; set; } = "Games";
    public string subtitle { get; set; } = "";
    public string exePath { get; set; } = "";
    public string args { get; set; } = "";
    public string uri { get; set; } = "";
    public string iconPath { get; set; } = "";
    public List<string> processNames { get; set; } = new();
}

/// <summary>
/// Auto-discovers installed games (Steam VDF/ACF, Riot, Epic, Start Menu .lnk),
/// desktop apps, and peripheral/mouse software with native Windows icons/thumbnails.
/// </summary>
static class InstalledAppsScanner
{
    static readonly string[] PeripheralKeywords =
    {
        "logitech g hub", "lghub", "razer synapse", "razer central", "steelseries gg",
        "corsair icue", "icue", "glorious core", "hyperx ngenuity", "ngenuity",
        "atk hub", "vgn hub", "vxe", "pulsar", "wooting", "finalmouse"
    };

    static readonly string[] GameKeywords =
    {
        "valorant", "counter-strike", "cs2", "dota", "apex", "league of legends",
        "fortnite", "overwatch", "pubg", "rocket league", "gta", "grand theft auto",
        "elden ring", "cyberpunk", "minecraft", "roblox", "call of duty", "warzone",
        "fifa", "fc 24", "fc 25", "rainbow six", "marvel rivals", "hearthstone"
    };

    static readonly string[] ExcludedSteamAppIds = { "228980", "1070560", "1391110", "1628350", "1826330" };

    public static List<DiscoveredApp> ScanAll()
    {
        var cfg = LoadConfig();
        var hide = cfg.hidePatterns
            .Where(x => !string.IsNullOrWhiteSpace(x))
            .Select(x => x.Trim().ToLowerInvariant())
            .ToList();

        var results = new List<DiscoveredApp>();
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        void Add(DiscoveredApp app)
        {
            if (string.IsNullOrWhiteSpace(app.Title) || string.IsNullOrWhiteSpace(app.LaunchTarget)) return;
            var lowerTitle = app.Title.ToLowerInvariant();
            if (hide.Any(h => lowerTitle.Contains(h, StringComparison.Ordinal))) return;
            var key = $"{app.Category}|{NormalizeKey(app.Title)}";
            if (!seen.Add(key)) return;
            results.Add(app);
        }

        // 1. Pinned apps from launcher-config.json (highest priority)
        foreach (var pin in cfg.pinnedApps)
        {
            var target = !string.IsNullOrWhiteSpace(pin.exePath)
                ? Environment.ExpandEnvironmentVariables(pin.exePath)
                : pin.uri;
            if (string.IsNullOrWhiteSpace(target)) continue;
            var iconSrc = !string.IsNullOrWhiteSpace(pin.iconPath)
                ? Environment.ExpandEnvironmentVariables(pin.iconPath)
                : target;
            var procList = pin.processNames.Count > 0
                ? pin.processNames
                : (File.Exists(target) ? new List<string> { Path.GetFileNameWithoutExtension(target) } : new List<string>());
            Add(new DiscoveredApp
            {
                Id = "pin-" + NormalizeKey(pin.title),
                Title = pin.title.Trim(),
                Category = NormalizeCategory(pin.category),
                Subtitle = string.IsNullOrWhiteSpace(pin.subtitle) ? "Pinned" : pin.subtitle.Trim(),
                LaunchTarget = target,
                Arguments = Environment.ExpandEnvironmentVariables(pin.args ?? ""),
                IconPath = iconSrc,
                ProcessNames = procList
            });
        }

        // 2. Steam games (libraryfolders.vdf + appmanifest_*.acf)
        foreach (var g in ScanSteamGames()) Add(g);

        // 3. Riot Games (Valorant, League of Legends, Riot Client)
        foreach (var g in ScanRiotGames()) Add(g);

        // 4. Epic Games manifests
        foreach (var g in ScanEpicGames()) Add(g);

        // 5. Peripheral / Mouse software (direct paths + uninstall registry)
        foreach (var p in ScanPeripheralSoftware()) Add(p);

        // 6. Start Menu (.lnk shortcuts for Apps, Games, and Mouse & Gear)
        foreach (var s in ScanStartMenuShortcuts()) Add(s);

        // Extract icons cleanly on the current thread before returning
        var ordered = results
            .OrderBy(a => a.Category == "Games" ? 0 : a.Category == "Mouse & Gear" ? 1 : 2)
            .ThenBy(a => a.Title, StringComparer.OrdinalIgnoreCase)
            .ToList();

        return ordered;
    }

    public static void HydrateIcons(IEnumerable<DiscoveredApp> apps)
    {
        foreach (var app in apps)
        {
            if (app.Icon == null)
                app.Icon = ExtractIcon(app.IconPath) ?? ExtractIcon(app.LaunchTarget);

            if (app.IconDataUri == null && app.Icon is BitmapSource bmp)
                app.IconDataUri = BitmapSourceToPngDataUri(bmp);
        }
    }

    public static string? BitmapSourceToPngDataUri(BitmapSource source)
    {
        try
        {
            var encoder = new PngBitmapEncoder();
            encoder.Frames.Add(BitmapFrame.Create(source));
            using var ms = new MemoryStream();
            encoder.Save(ms);
            return "data:image/png;base64," + Convert.ToBase64String(ms.ToArray());
        }
        catch { return null; }
    }

    public static bool LaunchApp(DiscoveredApp app)
    {
        try
        {
            var workDir = !string.IsNullOrWhiteSpace(app.WorkingDir) && Directory.Exists(app.WorkingDir)
                ? app.WorkingDir
                : (File.Exists(app.LaunchTarget) ? Path.GetDirectoryName(app.LaunchTarget) ?? "" : "");

            Process.Start(new ProcessStartInfo
            {
                FileName = app.LaunchTarget,
                Arguments = app.Arguments ?? "",
                WorkingDirectory = workDir,
                UseShellExecute = true
            });
            return true;
        }
        catch
        {
            return false;
        }
    }

    static string NormalizeCategory(string? cat)
    {
        if (string.Equals(cat, "Games", StringComparison.OrdinalIgnoreCase)) return "Games";
        if (string.Equals(cat, "Mouse & Gear", StringComparison.OrdinalIgnoreCase)) return "Mouse & Gear";
        return "Apps";
    }

    static string NormalizeKey(string s) => new(s.Where(char.IsLetterOrDigit).Select(char.ToLowerInvariant).ToArray());

    static LauncherConfig LoadConfig()
    {
        var candidates = new[]
        {
            Path.Combine(AppContext.BaseDirectory, "launcher-config.json"),
            Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "launcher-config.json"))
        };
        foreach (var path in candidates)
        {
            if (!File.Exists(path)) continue;
            try
            {
                var cfg = JsonSerializer.Deserialize<LauncherConfig>(File.ReadAllText(path));
                if (cfg != null) return cfg;
            }
            catch { }
        }
        return new LauncherConfig();
    }

    static string? FindSteamRoot()
    {
        var regPaths = new[]
        {
            Registry.GetValue(@"HKEY_LOCAL_MACHINE\SOFTWARE\WOW6432Node\Valve\Steam", "InstallPath", null) as string,
            Registry.GetValue(@"HKEY_LOCAL_MACHINE\SOFTWARE\Valve\Steam", "InstallPath", null) as string,
            Registry.GetValue(@"HKEY_CURRENT_USER\Software\Valve\Steam", "SteamPath", null) as string
        };
        foreach (var p in regPaths.Concat(new[] { @"C:\Program Files (x86)\Steam", @"C:\Program Files\Steam" }))
        {
            if (!string.IsNullOrWhiteSpace(p) && Directory.Exists(p)) return p.Replace('/', '\\');
        }
        return null;
    }

    static IEnumerable<DiscoveredApp> ScanSteamGames()
    {
        var root = FindSteamRoot();
        if (root == null) yield break;

        var libs = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { root };
        var vdfPath = Path.Combine(root, "steamapps", "libraryfolders.vdf");
        if (File.Exists(vdfPath))
        {
            try
            {
                var text = File.ReadAllText(vdfPath);
                foreach (Match m in Regex.Matches(text, "\"path\"\\s+\"([^\"]+)\""))
                {
                    var lib = m.Groups[1].Value.Replace("\\\\", "\\");
                    if (Directory.Exists(lib)) libs.Add(lib);
                }
            }
            catch { }
        }

        foreach (var lib in libs)
        {
            var steamApps = Path.Combine(lib, "steamapps");
            if (!Directory.Exists(steamApps)) continue;
            foreach (var acf in Directory.EnumerateFiles(steamApps, "appmanifest_*.acf"))
            {
                string? appId = null, name = null, installDir = null;
                try
                {
                    var raw = File.ReadAllText(acf);
                    appId = Regex.Match(raw, "\"appid\"\\s+\"(\\d+)\"").Groups[1].Value;
                    name = Regex.Match(raw, "\"name\"\\s+\"([^\"]+)\"").Groups[1].Value;
                    installDir = Regex.Match(raw, "\"installdir\"\\s+\"([^\"]+)\"").Groups[1].Value;
                }
                catch { continue; }

                if (string.IsNullOrWhiteSpace(appId) || string.IsNullOrWhiteSpace(name)) continue;
                if (ExcludedSteamAppIds.Contains(appId) || name.Contains("Proton", StringComparison.OrdinalIgnoreCase) || name.Contains("Redistributable", StringComparison.OrdinalIgnoreCase))
                    continue;

                var gameDir = !string.IsNullOrWhiteSpace(installDir) ? Path.Combine(steamApps, "common", installDir) : "";
                var exe = FindPrimaryExe(gameDir);
                var steamIcon = FindSteamIconFile(root, appId);
                var procList = exe != null ? new List<string> { Path.GetFileNameWithoutExtension(exe) } : new List<string>();

                yield return new DiscoveredApp
                {
                    Id = "steam-" + appId,
                    Title = name,
                    Category = "Games",
                    Subtitle = "Steam",
                    LaunchTarget = $"steam://rungameid/{appId}",
                    IconPath = exe ?? steamIcon ?? Path.Combine(root, "steam.exe"),
                    ProcessNames = procList
                };
            }
        }
    }

    static string? FindSteamIconFile(string steamRoot, string appId)
    {
        var cacheDir = Path.Combine(steamRoot, "appcache", "librarycache");
        if (!Directory.Exists(cacheDir)) return null;
        var ico = Path.Combine(cacheDir, $"{appId}_icon.jpg");
        if (File.Exists(ico)) return ico;
        return null;
    }

    static string? FindPrimaryExe(string dir)
    {
        if (string.IsNullOrWhiteSpace(dir) || !Directory.Exists(dir)) return null;
        try
        {
            var exes = Directory.EnumerateFiles(dir, "*.exe", SearchOption.AllDirectories)
                .Where(p =>
                {
                    var n = Path.GetFileNameWithoutExtension(p).ToLowerInvariant();
                    return !n.Contains("unins") && !n.Contains("crash") && !n.Contains("redist") && !n.Contains("setup") && !n.Contains("dxsetup") && !n.Contains("vc_redist");
                })
                .Select(p => new FileInfo(p))
                .OrderBy(fi => fi.DirectoryName?.Length ?? 999)
                .ThenByDescending(fi => fi.Length)
                .FirstOrDefault();
            return exes?.FullName;
        }
        catch { return null; }
    }

    static IEnumerable<DiscoveredApp> ScanRiotGames()
    {
        var riotCandidates = new[]
        {
            @"C:\Riot Games\Riot Client\RiotClientServices.exe",
            @"D:\Riot Games\Riot Client\RiotClientServices.exe",
            @"E:\Riot Games\Riot Client\RiotClientServices.exe"
        };
        var riotClient = riotCandidates.FirstOrDefault(File.Exists);
        if (riotClient == null) yield break;

        var known = new (string Title, string Folder, string ExeRel, string Product, string[] Procs)[]
        {
            ("VALORANT", "VALORANT", @"live\VALORANT.exe", "valorant", new[] { "VALORANT-Win64-Shipping", "VALORANT" }),
            ("League of Legends", "League of Legends", "LeagueClient.exe", "league_of_legends", new[] { "LeagueClient", "League of Legends" })
        };

        var rootDir = Path.GetDirectoryName(Path.GetDirectoryName(riotClient)) ?? @"C:\Riot Games";
        foreach (var k in known)
        {
            var gameExe = Path.Combine(rootDir, k.Folder, k.ExeRel);
            if (!File.Exists(gameExe)) continue;
            yield return new DiscoveredApp
            {
                Id = "riot-" + k.Product,
                Title = k.Title,
                Category = "Games",
                Subtitle = "Riot Games",
                LaunchTarget = riotClient,
                Arguments = $"--launch-product={k.Product} --launch-patchline=live",
                IconPath = gameExe,
                ProcessNames = k.Procs.ToList()
            };
        }
    }

    static IEnumerable<DiscoveredApp> ScanEpicGames()
    {
        var manifestsDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), "Epic", "EpicGamesLauncher", "Data", "Manifests");
        if (!Directory.Exists(manifestsDir)) yield break;

        foreach (var itemFile in Directory.EnumerateFiles(manifestsDir, "*.item"))
        {
            DiscoveredApp? found = null;
            JsonDocument? doc = null;
            try
            {
                doc = JsonDocument.Parse(File.ReadAllText(itemFile));
                var r = doc.RootElement;
                var name = r.TryGetProperty("DisplayName", out var dn) ? dn.GetString() : null;
                var loc = r.TryGetProperty("InstallLocation", out var il) ? il.GetString() : null;
                var relExe = r.TryGetProperty("LaunchExecutable", out var le) ? le.GetString() : null;
                var ns = r.TryGetProperty("CatalogNamespace", out var cn) ? cn.GetString() : null;
                var cid = r.TryGetProperty("CatalogItemId", out var ci) ? ci.GetString() : null;
                var appName = r.TryGetProperty("AppName", out var an) ? an.GetString() : null;
                if (!string.IsNullOrWhiteSpace(name) && !string.IsNullOrWhiteSpace(loc))
                {
                    var fullExe = !string.IsNullOrWhiteSpace(relExe) ? Path.Combine(loc, relExe) : FindPrimaryExe(loc);
                    var uri = (!string.IsNullOrWhiteSpace(ns) && !string.IsNullOrWhiteSpace(cid) && !string.IsNullOrWhiteSpace(appName))
                        ? $"com.epicgames.launcher://apps/{ns}%3A{cid}%3A{appName}?action=launch&silent=true"
                        : (fullExe ?? "");
                    if (!string.IsNullOrWhiteSpace(uri))
                    {
                        found = new DiscoveredApp
                        {
                            Id = "epic-" + NormalizeKey(name),
                            Title = name,
                            Category = "Games",
                            Subtitle = "Epic Games",
                            LaunchTarget = uri,
                            IconPath = File.Exists(fullExe) ? fullExe! : "",
                            ProcessNames = File.Exists(fullExe) ? new List<string> { Path.GetFileNameWithoutExtension(fullExe)! } : new List<string>()
                        };
                    }
                }
            }
            catch { }
            finally { doc?.Dispose(); }
            if (found != null) yield return found;
        }
    }

    static IEnumerable<DiscoveredApp> ScanPeripheralSoftware()
    {
        var local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        var pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
        var pf86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);

        var known = new (string Title, string Sub, string[] Paths)[]
        {
            ("Logitech G HUB", "Mouse & Gear", new[] { Path.Combine(pf, @"LGHUB\lghub.exe"), Path.Combine(pf, @"LGHUB\system_tray\lghub_system_tray.exe") }),
            ("Razer Synapse", "Mouse & Gear", new[] { Path.Combine(pf86, @"Razer\Synapse3\WPFUI\Framework\Razer Synapse 3 Host\Razer Synapse 3.exe"), Path.Combine(pf, @"Razer\RazerAppEngine\RazerAppEngine.exe") }),
            ("SteelSeries GG", "Mouse & Gear", new[] { Path.Combine(pf, @"SteelSeries\GG\SteelSeriesGG.exe") }),
            ("Corsair iCUE", "Mouse & Gear", new[] { Path.Combine(pf, @"Corsair\Corsair iCUE5 Software\iCUE.exe"), Path.Combine(pf86, @"Corsair\CORSAIR iCUE Software\iCUE.exe") }),
            ("Glorious Core", "Mouse & Gear", new[] { Path.Combine(pf, @"Glorious Core\Glorious Core.exe"), Path.Combine(local, @"Programs\glorious-core\Glorious Core.exe") }),
            ("HyperX NGENUITY", "Mouse & Gear", new[] { Path.Combine(pf, @"HyperX\NGENUITY\NGENUITY2.exe") }),
            ("ATK HUB", "Mouse & Gear", new[] { Path.Combine(pf, @"ATK HUB\ATK HUB.exe"), Path.Combine(local, @"Programs\ATK HUB\ATK HUB.exe") }),
            ("VGN HUB", "Mouse & Gear", new[] { Path.Combine(pf, @"VGN HUB\VGN HUB.exe"), Path.Combine(local, @"Programs\VGN HUB\VGN HUB.exe") }),
            ("Pulsar Fusion", "Mouse & Gear", new[] { Path.Combine(pf, @"Pulsar\Pulsar Fusion\Pulsar Fusion.exe"), Path.Combine(pf86, @"Pulsar\Pulsar.exe") })
        };

        foreach (var k in known)
        {
            var exe = k.Paths.FirstOrDefault(File.Exists);
            if (exe == null) continue;
            yield return new DiscoveredApp
            {
                Id = "gear-" + NormalizeKey(k.Title),
                Title = k.Title,
                Category = "Mouse & Gear",
                Subtitle = k.Sub,
                LaunchTarget = exe,
                IconPath = exe,
                ProcessNames = new List<string> { Path.GetFileNameWithoutExtension(exe) }
            };
        }
    }

    static IEnumerable<DiscoveredApp> ScanStartMenuShortcuts()
    {
        var dirs = new[]
        {
            Environment.GetFolderPath(Environment.SpecialFolder.CommonPrograms),
            Environment.GetFolderPath(Environment.SpecialFolder.Programs)
        }.Where(d => !string.IsNullOrWhiteSpace(d) && Directory.Exists(d)).Distinct(StringComparer.OrdinalIgnoreCase);

        foreach (var root in dirs)
        {
            IEnumerable<string> links;
            try { links = Directory.EnumerateFiles(root, "*.lnk", SearchOption.AllDirectories); }
            catch { continue; }

            foreach (var lnk in links)
            {
                var name = Path.GetFileNameWithoutExtension(lnk);
                if (string.IsNullOrWhiteSpace(name)) continue;

                var info = ResolveShortcut(lnk);
                var target = info.target;
                if (string.IsNullOrWhiteSpace(target) || !File.Exists(target)) continue;
                var ext = Path.GetExtension(target);
                if (!string.Equals(ext, ".exe", StringComparison.OrdinalIgnoreCase)) continue;

                var lower = (name + " " + target).ToLowerInvariant();
                if (lower.Contains(@"\windows\system32") || lower.Contains(@"\windows\syswow64")) continue;

                string category = PeripheralKeywords.Any(k => lower.Contains(k))
                    ? "Mouse & Gear"
                    : GameKeywords.Any(k => lower.Contains(k))
                        ? "Games"
                        : "Apps";

                yield return new DiscoveredApp
                {
                    Id = "lnk-" + NormalizeKey(name),
                    Title = name,
                    Category = category,
                    Subtitle = category == "Mouse & Gear" ? "Mouse & Gear" : category == "Games" ? "Game" : "Application",
                    LaunchTarget = target,
                    Arguments = info.args,
                    WorkingDir = info.workDir,
                    IconPath = !string.IsNullOrWhiteSpace(info.iconPath) && File.Exists(info.iconPath) ? info.iconPath : lnk,
                    ProcessNames = new List<string> { Path.GetFileNameWithoutExtension(target) }
                };
            }
        }
    }

    // --- Windows Shell Link (.lnk) COM resolution ---
    [ComImport, Guid("00021401-0000-0000-C000-000000000046")]
    class ShellLink { }

    [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("000214F9-0000-0000-C000-000000000046")]
    interface IShellLinkW
    {
        void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pszFile, int cchMaxPath, IntPtr pfd, uint fFlags);
        void GetIDList(out IntPtr ppidl);
        void SetIDList(IntPtr pidl);
        void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pszName, int cchMaxName);
        void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string pszName);
        void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pszDir, int cchMaxPath);
        void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string pszDir);
        void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pszArgs, int cchMaxPath);
        void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string pszArgs);
        void GetHotkey(out short pwHotkey);
        void SetHotkey(short wHotkey);
        void GetShowCmd(out int piShowCmd);
        void SetShowCmd(int iShowCmd);
        void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pszIconPath, int cchIconPath, out int piIcon);
        void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string pszIconPath, int iIcon);
        void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string pszPathRel, uint dwReserved);
        void Resolve(IntPtr hwnd, uint fFlags);
        void SetPath([MarshalAs(UnmanagedType.LPWStr)] string pszFile);
    }

    [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("0000010b-0000-0000-C000-000000000046")]
    interface IPersistFile
    {
        void GetClassID(out Guid pClassID);
        [PreserveSig] int IsDirty();
        void Load([MarshalAs(UnmanagedType.LPWStr)] string pszFileName, int dwMode);
        void Save([MarshalAs(UnmanagedType.LPWStr)] string pszFileName, [MarshalAs(UnmanagedType.Bool)] bool fRemember);
        void SaveCompleted([MarshalAs(UnmanagedType.LPWStr)] string pszFileName);
        void GetCurFile([MarshalAs(UnmanagedType.LPWStr)] out string ppszFileName);
    }

    static (string target, string args, string workDir, string iconPath) ResolveShortcut(string lnkPath)
    {
        try
        {
            var link = (IShellLinkW)new ShellLink();
            ((IPersistFile)link).Load(lnkPath, 0);
            var sbPath = new StringBuilder(1024);
            var sbArgs = new StringBuilder(1024);
            var sbDir = new StringBuilder(1024);
            var sbIcon = new StringBuilder(1024);
            link.GetPath(sbPath, sbPath.Capacity, IntPtr.Zero, 0);
            link.GetArguments(sbArgs, sbArgs.Capacity);
            link.GetWorkingDirectory(sbDir, sbDir.Capacity);
            link.GetIconLocation(sbIcon, sbIcon.Capacity, out _);
            return (
                Environment.ExpandEnvironmentVariables(sbPath.ToString()),
                Environment.ExpandEnvironmentVariables(sbArgs.ToString()),
                Environment.ExpandEnvironmentVariables(sbDir.ToString()),
                Environment.ExpandEnvironmentVariables(sbIcon.ToString())
            );
        }
        catch { return ("", "", "", ""); }
    }

    // --- Native high-resolution Windows Shell thumbnail / icon extraction ---
    [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b")]
    interface IShellItemImageFactory
    {
        [PreserveSig] int GetImage(SIZE size, int flags, out IntPtr phbm);
    }

    [StructLayout(LayoutKind.Sequential)]
    struct SIZE { public int cx; public int cy; }

    [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = true)]
    static extern int SHCreateItemFromParsingName(string pszPath, IntPtr pbc, ref Guid riid, out IShellItemImageFactory ppv);

    [DllImport("gdi32.dll")]
    static extern bool DeleteObject(IntPtr hObject);

    public static ImageSource? ExtractIcon(string? path)
    {
        if (string.IsNullOrWhiteSpace(path) || !File.Exists(path)) return null;

        // If a JPG/PNG cover thumbnail was provided (e.g. Steam librarycache or custom thumbnail), load it directly.
        var ext = Path.GetExtension(path).ToLowerInvariant();
        if (ext is ".png" or ".jpg" or ".jpeg" or ".webp")
        {
            try
            {
                var bmp = new BitmapImage();
                bmp.BeginInit(); bmp.CacheOption = BitmapCacheOption.OnLoad; bmp.DecodePixelWidth = 128; bmp.UriSource = new Uri(path); bmp.EndInit(); bmp.Freeze();
                return bmp;
            }
            catch { }
        }

        // High-res 128x128 Shell icon / thumbnail
        try
        {
            var guid = new Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b");
            if (SHCreateItemFromParsingName(path, IntPtr.Zero, ref guid, out var factory) == 0 && factory != null)
            {
                if (factory.GetImage(new SIZE { cx = 128, cy = 128 }, 0x04 /*SIIGBF_BIGGERSIZEOK*/, out var hbm) == 0 && hbm != IntPtr.Zero)
                {
                    try
                    {
                        var src = Imaging.CreateBitmapSourceFromHBitmap(hbm, IntPtr.Zero, Int32Rect.Empty, BitmapSizeOptions.FromEmptyOptions());
                        src.Freeze();
                        return src;
                    }
                    finally { DeleteObject(hbm); }
                }
            }
        }
        catch { }

        // Fallback to ExtractAssociatedIcon
        try
        {
            using var ico = Icon.ExtractAssociatedIcon(path);
            if (ico != null)
            {
                var src = Imaging.CreateBitmapSourceFromHIcon(ico.Handle, Int32Rect.Empty, BitmapSizeOptions.FromEmptyOptions());
                src.Freeze();
                return src;
            }
        }
        catch { }

        return null;
    }
}
