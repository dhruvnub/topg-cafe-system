using System.Drawing;
using System.IO;
using System.Windows;
using Forms = System.Windows.Forms;

namespace TopG.Client;

/// <summary>
/// Subtle Windows system tray icon displaying live remaining session time on hover,
/// with quick Open Home Screen and End Session actions.
/// </summary>
sealed class TrayIcon : IDisposable
{
    readonly Forms.NotifyIcon _icon;
    readonly Icon? _ownedIcon;

    public TrayIcon(Action onOpenHome, Action onEndSession)
    {
        _ownedIcon = LoadTrayIcon();
        var menu = new Forms.ContextMenuStrip();
        menu.Items.Add("Open Top G Home", null, (_, _) => onOpenHome());
        menu.Items.Add("End Session", null, (_, _) => onEndSession());

        _icon = new Forms.NotifyIcon
        {
            Icon = _ownedIcon ?? SystemIcons.Application,
            Text = "Top G Cafe",
            ContextMenuStrip = menu,
            Visible = true
        };
        _icon.DoubleClick += (_, _) => onOpenHome();
    }

    public void UpdateTooltip(string text)
    {
        // NotifyIcon.Text enforces a 63-character maximum on Windows.
        var safe = text.Length <= 63 ? text : text[..63];
        if (_icon.Text != safe) _icon.Text = safe;
    }

    static Icon? LoadTrayIcon()
    {
        try
        {
            var sri = Application.GetResourceStream(new Uri("pack://application:,,,/Assets/topg_logo.png", UriKind.Absolute));
            if (sri?.Stream == null) return null;
            using var stream = sri.Stream;
            using var bmp = new Bitmap(stream);
            using var small = new Bitmap(bmp, new System.Drawing.Size(32, 32));
            return Icon.FromHandle(small.GetHicon());
        }
        catch { return null; }
    }

    public void Dispose()
    {
        _icon.Visible = false;
        _icon.Dispose();
        _ownedIcon?.Dispose();
    }
}
