using System.Windows;
using System.Windows.Controls;

namespace TopG.Client;

static class Dialog
{
    public static bool IsOpen;
    public static string[]? Ask(Window? owner, string title, params (string label, bool secret)[] fields)
    {
        var panel = new StackPanel { Margin = new Thickness(18) };
        var boxes = new List<Control>();
        foreach (var f in fields)
        {
            panel.Children.Add(new TextBlock { Text = f.label, Foreground = TopGTheme.Muted, FontSize = 12, Margin = new Thickness(0, 6, 0, 3) });
            Control c = f.secret ? new PasswordBox() : new TextBox();
            TopGTheme.StyleInput(c, height: 34, fontSize: 14);
            boxes.Add(c);
            panel.Children.Add(c);
        }
        string[]? result = null;
        Window? w = null;
        var ok = TopGTheme.PrimaryButton("OK", (_, _) =>
        {
            result = boxes.Select(b => b is PasswordBox p ? p.Password : ((TextBox)b).Text).ToArray();
            w?.Close();
        }, 34);
        ok.IsDefault = true;
        ok.Margin = new Thickness(0, 14, 0, 0);
        panel.Children.Add(ok);
        w = new Window
        {
            Title = title,
            Width = 340,
            SizeToContent = SizeToContent.Height,
            Topmost = true,
            ResizeMode = ResizeMode.NoResize,
            ShowInTaskbar = false,
            Background = TopGTheme.SlateCard,
            Foreground = TopGTheme.Text,
            Content = panel,
            WindowStartupLocation = owner != null ? WindowStartupLocation.CenterOwner : WindowStartupLocation.CenterScreen
        };
        if (owner != null) w.Owner = owner;
        w.Loaded += (_, _) => boxes[0].Focus();
        IsOpen = true;
        w.ShowDialog();
        IsOpen = false;
        return result;
    }
}
