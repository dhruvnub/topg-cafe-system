<#
.SYNOPSIS
    Top G Gaming Cafe post-session cleanup script.
.DESCRIPTION
    Gracefully closes game launchers and browsers, clears Steam/Riot/Discord login caches,
    wipes Chrome/Edge profiles and Downloads/Desktop files, and resets Windows default audio
    output and monitor refresh rate. Supports -WhatIf and reset-session.config.json overrides.
#>
[CmdletBinding(SupportsShouldProcess = $true)]
param(
    [string]$ConfigPath = "",
    [string[]]$ProcessesToClose,
    [Nullable[bool]]$ClearSteamSession,
    [Nullable[bool]]$ClearRiotSession,
    [Nullable[bool]]$ClearDiscordSession,
    [Nullable[bool]]$WipeChromeProfiles,
    [Nullable[bool]]$WipeEdgeProfiles,
    [Nullable[bool]]$WipeDownloads,
    [Nullable[bool]]$WipeDesktop,
    [string[]]$PreserveDesktopExtensions,
    [string[]]$PreserveDesktopNames,
    [Nullable[bool]]$ResetAudioOutput,
    [string]$DefaultAudioDevice,
    [Nullable[int]]$DefaultVolumePercent,
    [Nullable[bool]]$ResetRefreshRate,
    [Nullable[int]]$DefaultRefreshRateHz
)

$ErrorActionPreference = "Continue"
if ([string]::IsNullOrWhiteSpace($ConfigPath)) {
    $ConfigPath = Join-Path $PSScriptRoot "reset-session.config.json"
}

$logDir = Join-Path $env:LOCALAPPDATA "TopG"
New-Item -ItemType Directory -Force -Path $logDir -ErrorAction SilentlyContinue | Out-Null
$logFile = Join-Path $logDir "reset-session.log"

function Write-Log([string]$Message) {
    $line = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $Message"
    try { Add-Content -Path $logFile -Value $line -ErrorAction SilentlyContinue } catch {}
    Write-Verbose $line
}

# Load defaults from config file if present, then apply explicit parameter overrides.
$cfg = [ordered]@{
    ProcessesToClose          = @("steam","steamwebhelper","RiotClientServices","RiotClientUx","VALORANT-Win64-Shipping","VALORANT","cs2","EpicGamesLauncher","EpicWebHelper","Battle.net","Discord","chrome","msedge","brave","firefox","opera")
    ClearSteamSession         = $true
    ClearRiotSession          = $true
    ClearDiscordSession       = $true
    WipeChromeProfiles        = $true
    WipeEdgeProfiles          = $true
    WipeDownloads             = $true
    WipeDesktop               = $true
    PreserveDesktopExtensions = @(".lnk", ".url")
    PreserveDesktopNames      = @()
    ResetAudioOutput          = $true
    DefaultAudioDevice        = ""
    DefaultVolumePercent      = 70
    ResetRefreshRate          = $true
    DefaultRefreshRateHz      = 0
}

if (Test-Path $ConfigPath) {
    try {
        $json = Get-Content $ConfigPath -Raw | ConvertFrom-Json
        foreach ($prop in $json.PSObject.Properties) {
            if ($cfg.Contains($prop.Name) -and $null -ne $prop.Value) {
                $cfg[$prop.Name] = $prop.Value
            }
        }
    } catch {
        Write-Log "WARN: Failed to parse $ConfigPath : $($_.Exception.Message)"
    }
}

if ($PSBoundParameters.ContainsKey('ProcessesToClose'))          { $cfg.ProcessesToClose = $ProcessesToClose }
if ($PSBoundParameters.ContainsKey('ClearSteamSession'))         { $cfg.ClearSteamSession = [bool]$ClearSteamSession }
if ($PSBoundParameters.ContainsKey('ClearRiotSession'))          { $cfg.ClearRiotSession = [bool]$ClearRiotSession }
if ($PSBoundParameters.ContainsKey('ClearDiscordSession'))       { $cfg.ClearDiscordSession = [bool]$ClearDiscordSession }
if ($PSBoundParameters.ContainsKey('WipeChromeProfiles'))        { $cfg.WipeChromeProfiles = [bool]$WipeChromeProfiles }
if ($PSBoundParameters.ContainsKey('WipeEdgeProfiles'))          { $cfg.WipeEdgeProfiles = [bool]$WipeEdgeProfiles }
if ($PSBoundParameters.ContainsKey('WipeDownloads'))             { $cfg.WipeDownloads = [bool]$WipeDownloads }
if ($PSBoundParameters.ContainsKey('WipeDesktop'))               { $cfg.WipeDesktop = [bool]$WipeDesktop }
if ($PSBoundParameters.ContainsKey('PreserveDesktopExtensions')) { $cfg.PreserveDesktopExtensions = $PreserveDesktopExtensions }
if ($PSBoundParameters.ContainsKey('PreserveDesktopNames'))      { $cfg.PreserveDesktopNames = $PreserveDesktopNames }
if ($PSBoundParameters.ContainsKey('ResetAudioOutput'))          { $cfg.ResetAudioOutput = [bool]$ResetAudioOutput }
if ($PSBoundParameters.ContainsKey('DefaultAudioDevice'))        { $cfg.DefaultAudioDevice = $DefaultAudioDevice }
if ($PSBoundParameters.ContainsKey('DefaultVolumePercent'))      { $cfg.DefaultVolumePercent = [int]$DefaultVolumePercent }
if ($PSBoundParameters.ContainsKey('ResetRefreshRate'))          { $cfg.ResetRefreshRate = [bool]$ResetRefreshRate }
if ($PSBoundParameters.ContainsKey('DefaultRefreshRateHz'))      { $cfg.DefaultRefreshRateHz = [int]$DefaultRefreshRateHz }

function Remove-SafePath([string]$Path) {
    if ([string]::IsNullOrWhiteSpace($Path) -or -not (Test-Path $Path)) { return }
    if ($PSCmdlet.ShouldProcess($Path, "Remove")) {
        try {
            Remove-Item -Path $Path -Recurse -Force -ErrorAction SilentlyContinue
            Write-Log "Removed: $Path"
        } catch {
            Write-Log "WARN: Failed removing $Path : $($_.Exception.Message)"
        }
    }
}

Write-Log "=== Starting post-session reset ==="

# 1. Gracefully close game launchers and browsers, force-kill only if still open after grace period.
$running = @(Get-Process -Name $cfg.ProcessesToClose -ErrorAction SilentlyContinue)
if ($running.Count -gt 0) {
    foreach ($p in $running) {
        if ($PSCmdlet.ShouldProcess("$($p.ProcessName) ($($p.Id))", "CloseMainWindow")) {
            try { [void]$p.CloseMainWindow() } catch {}
        }
    }
    if (-not $WhatIfPreference) { Start-Sleep -Milliseconds 1500 }
    foreach ($p in (Get-Process -Name $cfg.ProcessesToClose -ErrorAction SilentlyContinue)) {
        if ($PSCmdlet.ShouldProcess("$($p.ProcessName) ($($p.Id))", "Stop-Process")) {
            try { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue; Write-Log "Closed process: $($p.ProcessName)" } catch {}
        }
    }
}

# 2. Clear Steam local login session caches
if ($cfg.ClearSteamSession) {
    $steamRoots = @(
        "C:\Program Files (x86)\Steam",
        "C:\Program Files\Steam",
        (Join-Path $env:LOCALAPPDATA "Steam")
    ) | Select-Object -Unique
    foreach ($root in $steamRoots) {
        if (-not (Test-Path $root)) { continue }
        Remove-SafePath (Join-Path $root "config\loginusers.vdf")
        Remove-SafePath (Join-Path $root "config\config.vdf")
        Remove-SafePath (Join-Path $root "appcache\httpcache")
        Get-ChildItem -Path $root -Filter "ssfn*" -Force -ErrorAction SilentlyContinue | ForEach-Object { Remove-SafePath $_.FullName }
    }
    if ($PSCmdlet.ShouldProcess("HKCU:\Software\Valve\Steam", "Clear AutoLoginUser")) {
        try {
            if (Test-Path "HKCU:\Software\Valve\Steam") {
                Set-ItemProperty -Path "HKCU:\Software\Valve\Steam" -Name "AutoLoginUser" -Value "" -ErrorAction SilentlyContinue
                Set-ItemProperty -Path "HKCU:\Software\Valve\Steam" -Name "RememberPassword" -Value 0 -ErrorAction SilentlyContinue
                Write-Log "Cleared Steam registry auto-login"
            }
        } catch {}
    }
}

# 3. Clear Riot Games / Valorant local login session caches
if ($cfg.ClearRiotSession) {
    $riotData = Join-Path $env:LOCALAPPDATA "Riot Games\Riot Client\Data"
    foreach ($sub in @("RiotGamesPrivateSettings.yaml", "RiotClientPrivateSettings.yaml", "Cookies", "Cache", "GPUCache")) {
        Remove-SafePath (Join-Path $riotData $sub)
    }
}

# 4. Clear Discord local session caches
if ($cfg.ClearDiscordSession) {
    foreach ($flavor in @("discord", "discordptb", "discordcanary")) {
        $base = Join-Path $env:APPDATA $flavor
        if (-not (Test-Path $base)) { continue }
        foreach ($sub in @("Local Storage", "Session Storage", "Network\Cookies", "Network\Cookies-journal", "Cache", "Code Cache", "GPUCache")) {
            Remove-SafePath (Join-Path $base $sub)
        }
    }
}

# 5. Wipe Chrome and Edge user profiles
function Clear-BrowserProfiles([string]$UserDataRoot) {
    if (-not (Test-Path $UserDataRoot)) { return }
    Remove-SafePath (Join-Path $UserDataRoot "Local State")
    Get-ChildItem -Path $UserDataRoot -Directory -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -eq "Default" -or $_.Name -like "Profile *" -or $_.Name -eq "Guest Profile" } |
        ForEach-Object { Remove-SafePath $_.FullName }
}

if ($cfg.WipeChromeProfiles) { Clear-BrowserProfiles (Join-Path $env:LOCALAPPDATA "Google\Chrome\User Data") }
if ($cfg.WipeEdgeProfiles)   { Clear-BrowserProfiles (Join-Path $env:LOCALAPPDATA "Microsoft\Edge\User Data") }

# 6. Wipe Downloads and Desktop files
if ($cfg.WipeDownloads) {
    $dl = Join-Path ([Environment]::GetFolderPath('UserProfile')) "Downloads"
    if (Test-Path $dl) {
        Get-ChildItem -Path $dl -Force -ErrorAction SilentlyContinue | ForEach-Object { Remove-SafePath $_.FullName }
    }
}

if ($cfg.WipeDesktop) {
    $desk = [Environment]::GetFolderPath('Desktop')
    if (Test-Path $desk) {
        $exts = @($cfg.PreserveDesktopExtensions | ForEach-Object { $_.ToLowerInvariant() })
        $names = @($cfg.PreserveDesktopNames | ForEach-Object { $_.ToLowerInvariant() })
        Get-ChildItem -Path $desk -Force -ErrorAction SilentlyContinue | ForEach-Object {
            $ext = $_.Extension.ToLowerInvariant()
            $nm = $_.Name.ToLowerInvariant()
            if (($exts -contains $ext) -or ($names -contains $nm)) { return }
            Remove-SafePath $_.FullName
        }
    }
}

# 7. Reset Windows default audio output & monitor refresh rate (native Win32/COM, zero external tools)
if ($cfg.ResetAudioOutput -or $cfg.ResetRefreshRate) {
    $nativeCode = @"
using System;
using System.Runtime.InteropServices;

public static class TopGSystemReset
{
    // --- Monitor Refresh Rate (user32.dll) ---
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]
    public struct DEVMODE
    {
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmDeviceName;
        public short dmSpecVersion;
        public short dmDriverVersion;
        public short dmSize;
        public short dmDriverExtra;
        public int dmFields;
        public int dmPositionX;
        public int dmPositionY;
        public int dmDisplayOrientation;
        public int dmDisplayFixedOutput;
        public short dmColor;
        public short dmDuplex;
        public short dmYResolution;
        public short dmTTOption;
        public short dmCollate;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmFormName;
        public short dmLogPixels;
        public int dmBitsPerPel;
        public int dmPelsWidth;
        public int dmPelsHeight;
        public int dmDisplayFlags;
        public int dmDisplayFrequency;
        public int dmICMMethod;
        public int dmICMIntent;
        public int dmMediaType;
        public int dmDitherType;
        public int dmReserved1;
        public int dmReserved2;
        public int dmPanningWidth;
        public int dmPanningHeight;
    }

    const int ENUM_CURRENT_SETTINGS = -1;
    const int DM_DISPLAYFREQUENCY = 0x00400000;
    const int CDS_UPDATEREGISTRY = 0x01;

    [DllImport("user32.dll", CharSet = CharSet.Ansi)]
    static extern bool EnumDisplaySettings(string lpszDeviceName, int iModeNum, ref DEVMODE lpDevMode);

    [DllImport("user32.dll", CharSet = CharSet.Ansi)]
    static extern int ChangeDisplaySettingsEx(string lpszDeviceName, ref DEVMODE lpDevMode, IntPtr hwnd, int dwflags, IntPtr lParam);

    public static string ResetRefreshRate(int targetHz)
    {
        var cur = new DEVMODE { dmSize = (short)Marshal.SizeOf(typeof(DEVMODE)) };
        if (!EnumDisplaySettings(null, ENUM_CURRENT_SETTINGS, ref cur)) return "EnumDisplaySettings failed";

        int bestHz = targetHz;
        if (bestHz <= 0)
        {
            var probe = new DEVMODE { dmSize = (short)Marshal.SizeOf(typeof(DEVMODE)) };
            for (int i = 0; EnumDisplaySettings(null, i, ref probe); i++)
            {
                if (probe.dmPelsWidth == cur.dmPelsWidth && probe.dmPelsHeight == cur.dmPelsHeight && probe.dmBitsPerPel == cur.dmBitsPerPel)
                {
                    if (probe.dmDisplayFrequency > bestHz) bestHz = probe.dmDisplayFrequency;
                }
            }
        }
        if (bestHz <= 0 || bestHz == cur.dmDisplayFrequency) return "Already at " + cur.dmDisplayFrequency + "Hz";
        cur.dmDisplayFrequency = bestHz;
        cur.dmFields = DM_DISPLAYFREQUENCY;
        int rc = ChangeDisplaySettingsEx(null, ref cur, IntPtr.Zero, CDS_UPDATEREGISTRY, IntPtr.Zero);
        return rc == 0 ? "Set to " + bestHz + "Hz" : "ChangeDisplaySettingsEx returned " + rc;
    }

    // --- Default Audio Output & Volume (CoreAudio COM) ---
    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    class MMDeviceEnumeratorCom { }

    [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceEnumerator
    {
        int EnumAudioEndpoints(int dataFlow, int dwStateMask, out IMMDeviceCollection ppDevices);
        int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppEndpoint);
        int GetDevice([MarshalAs(UnmanagedType.LPWStr)] string pwstrId, out IMMDevice ppDevice);
        int RegisterEndpointNotificationCallback(IntPtr pClient);
        int UnregisterEndpointNotificationCallback(IntPtr pClient);
    }

    [Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceCollection
    {
        int GetCount(out uint pcDevices);
        int Item(uint nDevice, out IMMDevice ppDevice);
    }

    [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDevice
    {
        int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
        int OpenPropertyStore(int stgmAccess, out IPropertyStore ppProperties);
        int GetId([MarshalAs(UnmanagedType.LPWStr)] out string ppstrId);
        int GetState(out int pdwState);
    }

    [Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPropertyStore
    {
        int GetCount(out uint cProps);
        int GetAt(uint iProp, out PROPERTYKEY pkey);
        int GetValue(ref PROPERTYKEY key, out PROPVARIANT pv);
        int SetValue(ref PROPERTYKEY key, ref PROPVARIANT propvar);
        int Commit();
    }

    [StructLayout(LayoutKind.Sequential)]
    struct PROPERTYKEY { public Guid fmtid; public uint pid; }

    [StructLayout(LayoutKind.Explicit)]
    struct PROPVARIANT
    {
        [FieldOffset(0)] public ushort vt;
        [FieldOffset(8)] public IntPtr pwszVal;
    }

    [Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioEndpointVolume
    {
        int RegisterControlChangeNotify(IntPtr pNotify);
        int UnregisterControlChangeNotify(IntPtr pNotify);
        int GetChannelCount(out uint pnChannelCount);
        int SetMasterVolumeLevel(float fLevelDB, ref Guid pguidEventContext);
        int SetMasterVolumeLevelScalar(float fLevel, ref Guid pguidEventContext);
        int GetMasterVolumeLevel(out float pfLevelDB);
        int GetMasterVolumeLevelScalar(out float pfLevel);
        int SetChannelVolumeLevel(uint nChannel, float fLevelDB, ref Guid pguidEventContext);
        int SetChannelVolumeLevelScalar(uint nChannel, float fLevel, ref Guid pguidEventContext);
        int GetChannelVolumeLevel(uint nChannel, out float pfLevelDB);
        int GetChannelVolumeLevelScalar(uint nChannel, out float pfLevel);
        int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, ref Guid pguidEventContext);
    }

    [ComImport, Guid("870AF99C-171D-4F9E-AF0D-E63DF40C2BC9")]
    class PolicyConfigClientCom { }

    [Guid("F8679F50-850A-41CF-9C72-430F290290C8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPolicyConfig
    {
        int GetMixFormat(string a, IntPtr b);
        int GetDeviceFormat(string a, int b, IntPtr c);
        int ResetDeviceFormat(string a);
        int SetDeviceFormat(string a, IntPtr b, IntPtr c);
        int GetProcessingPeriod(string a, int b, IntPtr c, IntPtr d);
        int SetProcessingPeriod(string a, IntPtr b);
        int GetShareMode(string a, IntPtr b);
        int SetShareMode(string a, IntPtr b);
        int GetPropertyValue(string a, IntPtr b, IntPtr c);
        int SetPropertyValue(string a, IntPtr b, IntPtr c);
        int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string wszDeviceId, int role);
        int SetEndpointVisibility(string a, int b);
    }

    static readonly PROPERTYKEY PKEY_FriendlyName = new PROPERTYKEY { fmtid = new Guid("A45C254E-DF1C-4EFD-8020-67D146A850E0"), pid = 14 };

    public static string ResetAudio(string preferredDeviceName, int volumePercent)
    {
        var enumerator = (IMMDeviceEnumerator)new MMDeviceEnumeratorCom();
        IMMDevice target = null;
        string matchedName = "";

        if (!string.IsNullOrWhiteSpace(preferredDeviceName))
        {
            enumerator.EnumAudioEndpoints(0 /*eRender*/, 1 /*ACTIVE*/, out var col);
            col.GetCount(out uint count);
            for (uint i = 0; i < count; i++)
            {
                col.Item(i, out var dev);
                dev.OpenPropertyStore(0, out var store);
                var pk = PKEY_FriendlyName;
                store.GetValue(ref pk, out var pv);
                string name = pv.vt == 31 ? (Marshal.PtrToStringUni(pv.pwszVal) ?? "") : "";
                if (name.IndexOf(preferredDeviceName, StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    target = dev;
                    matchedName = name;
                    break;
                }
            }
            if (target != null)
            {
                target.GetId(out string id);
                var policy = (IPolicyConfig)new PolicyConfigClientCom();
                policy.SetDefaultEndpoint(id, 0); // eConsole
                policy.SetDefaultEndpoint(id, 1); // eMultimedia
                policy.SetDefaultEndpoint(id, 2); // eCommunications
            }
        }

        if (target == null) enumerator.GetDefaultAudioEndpoint(0, 0, out target);
        if (target != null && volumePercent >= 0 && volumePercent <= 100)
        {
            var iid = typeof(IAudioEndpointVolume).GUID;
            target.Activate(ref iid, 23, IntPtr.Zero, out object obj);
            var vol = (IAudioEndpointVolume)obj;
            var ctx = Guid.Empty;
            vol.SetMute(false, ref ctx);
            vol.SetMasterVolumeLevelScalar(volumePercent / 100f, ref ctx);
        }
        return string.IsNullOrEmpty(matchedName) ? "Default endpoint unmuted & volume set to " + volumePercent + "%" : "Set default audio to " + matchedName;
    }
}
"@

    if (-not ("TopGSystemReset" -as [type])) {
        try { Add-Type -TypeDefinition $nativeCode -ErrorAction Stop }
        catch { Write-Log "WARN: Add-Type failed: $($_.Exception.Message)" }
    }

    if ("TopGSystemReset" -as [type]) {
        if ($cfg.ResetAudioOutput -and $PSCmdlet.ShouldProcess("Audio Output", "Reset default device and volume")) {
            try { Write-Log ("Audio: " + [TopGSystemReset]::ResetAudio([string]$cfg.DefaultAudioDevice, [int]$cfg.DefaultVolumePercent)) }
            catch { Write-Log "WARN: Audio reset failed: $($_.Exception.Message)" }
        }
        if ($cfg.ResetRefreshRate -and $PSCmdlet.ShouldProcess("Display Monitor", "Reset refresh rate")) {
            try { Write-Log ("Display: " + [TopGSystemReset]::ResetRefreshRate([int]$cfg.DefaultRefreshRateHz)) }
            catch { Write-Log "WARN: Refresh rate reset failed: $($_.Exception.Message)" }
        }
    }
}

Write-Log "=== Post-session reset complete ==="
