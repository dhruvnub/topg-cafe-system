using System.Net;
using System.Net.Sockets;
using System.Text;
namespace TopG.Server;

// Answers "TOPG?" broadcasts on UDP 5001 so clients can find the server without typing its IP.
public class DiscoveryService : BackgroundService
{
    readonly int _port;
    readonly int _listenPort;

    public DiscoveryService(IConfiguration cfg) : this(cfg, 5001) { }

    public DiscoveryService(IConfiguration cfg, int listenPort)
    {
        var first = (cfg["Urls"] ?? "http://0.0.0.0:5000").Split(';')[0].TrimEnd('/');
        _port = int.TryParse(first[(first.LastIndexOf(':') + 1)..], out var p) ? p : 5000;
        _listenPort = listenPort;
    }

    public static byte[]? BuildReply(byte[] request, int port)
        => Encoding.ASCII.GetString(request).StartsWith("TOPG?", StringComparison.Ordinal)
            ? Encoding.ASCII.GetBytes("TOPG|" + port)
            : null;

    public static async Task RunLoopAsync(UdpClient udp, int port, CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            try
            {
                var r = await udp.ReceiveAsync(ct);
                var reply = BuildReply(r.Buffer, port);
                if (reply != null)
                    await udp.SendAsync(reply, reply.Length, r.RemoteEndPoint);
            }
            catch (OperationCanceledException) { break; }
            catch (Exception ex) { Console.Error.WriteLine(ex.Message); await Task.Delay(1000, ct); }
        }
    }

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        UdpClient udp;
        try { udp = new UdpClient(new IPEndPoint(IPAddress.Any, _listenPort)); }
        catch (Exception ex) { Console.Error.WriteLine("Discovery disabled: " + ex.Message); return; }
        using (udp)
        {
            await RunLoopAsync(udp, _port, ct);
        }
    }
}
