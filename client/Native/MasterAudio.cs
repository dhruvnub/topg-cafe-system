using System.Runtime.InteropServices;

namespace TopG.Client;

/// <summary>
/// Controls the Windows default audio render endpoint master volume and mute state via CoreAudio COM.
/// </summary>
static class MasterAudio
{
    static readonly Guid ClsidMMDeviceEnumerator = new("BCDE0395-E52F-467C-8E3D-C4579291692E");
    static readonly Guid IidIAudioEndpointVolume = new("5CDF2C82-841E-4546-9722-0CF74078229A");

    public static (int volume, bool muted) GetVolume()
    {
        IAudioEndpointVolume? vol = null;
        try
        {
            vol = GetEndpointVolume();
            if (vol == null) return (100, false);
            vol.GetMasterVolumeLevelScalar(out float level);
            vol.GetMute(out bool muted);
            return (Math.Clamp((int)Math.Round(level * 100f), 0, 100), muted);
        }
        catch
        {
            return (100, false);
        }
        finally
        {
            if (vol != null && Marshal.IsComObject(vol)) Marshal.ReleaseComObject(vol);
        }
    }

    public static (int volume, bool muted) SetVolume(int percent, bool? mute = null)
    {
        var clamped = Math.Clamp(percent, 0, 100);
        IAudioEndpointVolume? vol = null;
        try
        {
            vol = GetEndpointVolume();
            if (vol == null) return (clamped, mute ?? false);
            var ctx = Guid.Empty;
            vol.SetMasterVolumeLevelScalar(clamped / 100f, ref ctx);
            if (mute.HasValue) vol.SetMute(mute.Value, ref ctx);
            vol.GetMute(out bool mutedNow);
            return (clamped, mutedNow);
        }
        catch
        {
            return (clamped, mute ?? false);
        }
        finally
        {
            if (vol != null && Marshal.IsComObject(vol)) Marshal.ReleaseComObject(vol);
        }
    }

    static IAudioEndpointVolume? GetEndpointVolume()
    {
        var enumType = Type.GetTypeFromCLSID(ClsidMMDeviceEnumerator);
        if (enumType == null) return null;
        var enumerator = (IMMDeviceEnumerator?)Activator.CreateInstance(enumType);
        if (enumerator == null) return null;
        try
        {
            // eRender = 0, eMultimedia = 1
            if (enumerator.GetDefaultAudioEndpoint(0, 1, out var device) != 0 || device == null)
                return null;
            try
            {
                var iid = IidIAudioEndpointVolume;
                if (device.Activate(ref iid, 23 /*CLSCTX_ALL*/, IntPtr.Zero, out var obj) != 0)
                    return null;
                return obj as IAudioEndpointVolume;
            }
            finally
            {
                if (Marshal.IsComObject(device)) Marshal.ReleaseComObject(device);
            }
        }
        finally
        {
            if (Marshal.IsComObject(enumerator)) Marshal.ReleaseComObject(enumerator);
        }
    }

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceEnumerator
    {
        int EnumAudioEndpoints(int dataFlow, uint dwStateMask, out IntPtr ppDevices);
        [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppEndpoint);
    }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDevice
    {
        [PreserveSig] int Activate(ref Guid iid, uint dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
    }

    [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioEndpointVolume
    {
        int RegisterControlChangeNotify(IntPtr pNotify);
        int UnregisterControlChangeNotify(IntPtr pNotify);
        int GetChannelCount(out uint pnChannelCount);
        int SetMasterVolumeLevel(float fLevelDB, ref Guid pguidEventContext);
        [PreserveSig] int SetMasterVolumeLevelScalar(float fLevel, ref Guid pguidEventContext);
        int GetMasterVolumeLevel(out float pfLevelDB);
        [PreserveSig] int GetMasterVolumeLevelScalar(out float pfLevel);
        int SetChannelVolumeLevel(uint nChannel, float fLevelDB, ref Guid pguidEventContext);
        int SetChannelVolumeLevelScalar(uint nChannel, float fLevel, ref Guid pguidEventContext);
        int GetChannelVolumeLevel(uint nChannel, out float pfLevelDB);
        int GetChannelVolumeLevelScalar(uint nChannel, out float pfLevel);
        [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, ref Guid pguidEventContext);
        [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool pbMute);
    }
}
