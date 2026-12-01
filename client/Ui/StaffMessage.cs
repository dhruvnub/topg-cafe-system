using System.Windows;
using System.Windows.Controls;

namespace TopG.Client;

class StaffMessage : Window
{
    static int _n;
    public StaffMessage(string text)
    {
        Title = "Message from Top G Counter"; Width = 350; SizeToContent = SizeToContent.Height;
        Topmost = true; ShowInTaskbar = false; ResizeMode = ResizeMode.NoResize;
        Background = TopGTheme.SlateCard; Foreground = TopGTheme.Text;
        WindowStartupLocation = WindowStartupLocation.Manual;
        Left = (SystemParameters.WorkArea.Width - 350) / 2 + (_n % 5) * 30;
        Top = 120 + (_n % 5) * 30; _n++;
        var ok = TopGTheme.PrimaryButton("OK", (_, _) => Close(), 34);
        ok.Margin = new Thickness(0, 14, 0, 0);
        Content = new Border
        {
            BorderBrush = TopGTheme.Orange,
            BorderThickness = new Thickness(1),
            Padding = new Thickness(16),
            Child = new StackPanel
            {
                Children =
                {
                    new TextBlock { Text = text, Foreground = TopGTheme.Text, TextWrapping = TextWrapping.Wrap, FontSize = 14 },
                    ok
                }
            }
        };
    }
}
