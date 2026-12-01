using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;

namespace TopG.Client;

class ChatWindow : Window
{
    public event Func<string, Task>? SendRequested;
    readonly StackPanel _list = new();
    readonly ScrollViewer _sv;
    readonly TextBox _box = new() { VerticalContentAlignment = VerticalAlignment.Center };

    public ChatWindow()
    {
        Title = "Top G Counter Chat"; Width = 330; Height = 390; Topmost = true; ShowInTaskbar = false;
        Background = TopGTheme.SlateCard; Foreground = TopGTheme.Text;
        WindowStartupLocation = WindowStartupLocation.Manual;
        Left = SystemParameters.WorkArea.Right - 350; Top = 180;
        _sv = new ScrollViewer { Content = _list, VerticalScrollBarVisibility = ScrollBarVisibility.Auto, Background = TopGTheme.Obsidian };
        TopGTheme.StyleInput(_box, height: 34, fontSize: 13);
        var send = TopGTheme.PrimaryButton("Send", async (_, _) => await Send(), 34);
        send.Width = 68;
        send.Margin = new Thickness(6, 0, 0, 0);
        _box.KeyDown += async (_, e) => { if (e.Key == Key.Enter) await Send(); };
        var bottom = new DockPanel { Margin = new Thickness(8) };
        DockPanel.SetDock(send, Dock.Right);
        bottom.Children.Add(send); bottom.Children.Add(_box);
        var root = new Grid();
        root.RowDefinitions.Add(new RowDefinition());
        root.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        Grid.SetRow(bottom, 1);
        root.Children.Add(_sv); root.Children.Add(bottom);
        Content = root;
        Loaded += (_, _) => _box.Focus();
    }

    async Task Send()
    {
        var t = _box.Text.Trim();
        if (t.Length == 0) return;
        _box.Clear(); Add("You", t);
        if (SendRequested != null) await SendRequested(t);
    }

    public void Add(string who, string text)
    {
        _list.Children.Add(new TextBlock
        {
            Text = who + ": " + text,
            Foreground = who == "Staff" ? TopGTheme.Orange : TopGTheme.Text,
            TextWrapping = TextWrapping.Wrap,
            Margin = new Thickness(10, 5, 10, 5)
        });
        _sv.ScrollToEnd();
    }

    public void Reset() { _list.Children.Clear(); Hide(); }
    protected override void OnClosing(System.ComponentModel.CancelEventArgs e) { e.Cancel = true; Hide(); }
}
