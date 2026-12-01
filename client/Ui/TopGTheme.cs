using System.Globalization;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Imaging;

namespace TopG.Client;

/// <summary>
/// Shared Top G Gaming Cafe palette, WPF pack-resource loader, INR formatting, and non-activating HUD helpers.
/// </summary>
static class TopGTheme
{
    public static readonly CultureInfo InrCulture = CultureInfo.GetCultureInfo("en-IN");

    public static readonly SolidColorBrush Obsidian = Freeze(9, 10, 13);        // #090A0D
    public static readonly SolidColorBrush SlateCard = Freeze(18, 20, 26);      // #12141A
    public static readonly SolidColorBrush CardOverlay = Freeze(236, 18, 20, 26);
    public static readonly SolidColorBrush Elevated = Freeze(24, 27, 36);       // #181B24
    public static readonly SolidColorBrush Border = Freeze(34, 38, 50);         // #222632
    public static readonly SolidColorBrush Text = Freeze(243, 244, 246);        // #F3F4F6
    public static readonly SolidColorBrush Muted = Freeze(156, 163, 175);       // #9CA3AF
    public static readonly SolidColorBrush Orange = Freeze(255, 122, 0);        // #FF7A00
    public static readonly SolidColorBrush OrangeHover = Freeze(255, 146, 43);  // #FF922B
    public static readonly SolidColorBrush Emerald = Freeze(16, 185, 129);      // #10B981
    public static readonly SolidColorBrush Warning = Freeze(245, 158, 11);      // #F59E0B
    public static readonly SolidColorBrush Danger = Freeze(239, 68, 68);        // #EF4444

    static SolidColorBrush Freeze(byte r, byte g, byte b) => Freeze(255, r, g, b);
    static SolidColorBrush Freeze(byte a, byte r, byte g, byte b)
    {
        var brush = new SolidColorBrush(Color.FromArgb(a, r, g, b));
        brush.Freeze();
        return brush;
    }

    public static string FormatInr(decimal amount) => "\u20B9" + amount.ToString("N2", InrCulture);

    public static string FormatInrCompact(decimal amount)
        => amount == Math.Truncate(amount)
            ? "\u20B9" + amount.ToString("N0", InrCulture)
            : "\u20B9" + amount.ToString("N2", InrCulture);

    public static BitmapImage? LoadAsset(string fileName)
    {
        try
        {
            var bmp = new BitmapImage();
            bmp.BeginInit();
            bmp.CacheOption = BitmapCacheOption.OnLoad;
            bmp.UriSource = new Uri($"pack://application:,,,/Assets/{fileName}", UriKind.Absolute);
            bmp.EndInit();
            bmp.Freeze();
            return bmp;
        }
        catch { return null; }
    }

    public static Image CreateLogo(double height)
    {
        var img = new Image
        {
            Height = height,
            Stretch = Stretch.Uniform,
            Source = LoadAsset("topg_logo.png"),
            SnapsToDevicePixels = true
        };
        RenderOptions.SetBitmapScalingMode(img, BitmapScalingMode.HighQuality);
        return img;
    }

    public static Button PrimaryButton(string text, RoutedEventHandler onClick, double height = 38)
    {
        var b = new Button
        {
            Content = text,
            Height = height,
            Background = Orange,
            Foreground = Obsidian,
            BorderBrush = Orange,
            BorderThickness = new Thickness(1),
            FontWeight = FontWeights.Bold,
            FontSize = 14,
            Cursor = Cursors.Hand
        };
        b.MouseEnter += (_, _) => b.Background = OrangeHover;
        b.MouseLeave += (_, _) => b.Background = Orange;
        b.Click += onClick;
        return b;
    }

    public static Button SecondaryButton(string text, RoutedEventHandler onClick, double height = 32)
    {
        var b = new Button
        {
            Content = text,
            Height = height,
            Padding = new Thickness(10, 0, 10, 0),
            Background = Elevated,
            Foreground = Text,
            BorderBrush = Border,
            BorderThickness = new Thickness(1),
            FontWeight = FontWeights.SemiBold,
            FontSize = 12,
            Cursor = Cursors.Hand
        };
        b.Click += onClick;
        return b;
    }

    public static void StyleInput(Control c, double height = 36, double fontSize = 15)
    {
        c.Height = height;
        c.FontSize = fontSize;
        c.Padding = new Thickness(10, 5, 10, 5);
        c.Background = Obsidian;
        c.Foreground = Text;
        c.BorderBrush = Border;
        c.BorderThickness = new Thickness(1);
    }

    /// <summary>Wraps a TextBox with a crisp watermark placeholder that hides as soon as text is entered.</summary>
    public static UIElement WithPlaceholder(TextBox tb, string placeholder)
    {
        var hint = new TextBlock
        {
            Text = placeholder,
            Foreground = Muted,
            FontSize = 13,
            Margin = new Thickness(12, 0, 12, 0),
            VerticalAlignment = VerticalAlignment.Center,
            IsHitTestVisible = false,
            Visibility = string.IsNullOrEmpty(tb.Text) ? Visibility.Visible : Visibility.Collapsed
        };
        void Sync() => hint.Visibility = string.IsNullOrEmpty(tb.Text) ? Visibility.Visible : Visibility.Collapsed;
        tb.TextChanged += (_, _) => Sync();
        var grid = new Grid();
        grid.Children.Add(tb);
        grid.Children.Add(hint);
        return grid;
    }

    const int GWL_EXSTYLE = -20;
    const int WS_EX_TOOLWINDOW = 0x00000080;
    const int WS_EX_NOACTIVATE = 0x08000000;

    [DllImport("user32.dll")]
    static extern int GetWindowLong(IntPtr hwnd, int index);

    [DllImport("user32.dll")]
    static extern int SetWindowLong(IntPtr hwnd, int index, int newStyle);

    /// <summary>Marks an overlay window WS_EX_NOACTIVATE so showing or clicking it never minimizes fullscreen games.</summary>
    public static void ApplyNoActivate(Window w)
    {
        w.ShowActivated = false;
        w.SourceInitialized += (_, _) =>
        {
            var hwnd = new WindowInteropHelper(w).Handle;
            if (hwnd != IntPtr.Zero)
                SetWindowLong(hwnd, GWL_EXSTYLE, GetWindowLong(hwnd, GWL_EXSTYLE) | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW);
        };
    }
}
