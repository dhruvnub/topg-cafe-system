using System.Net;
using System.Net.Http.Json;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace TopG.Server.Tests;

public class ProductionHardeningTests
{
    [Fact]
    public void ConstantTimeEquals_validates_keys_without_empty_match()
    {
        Assert.True(Security.ConstantTimeEquals("topg-secret-key-123", "topg-secret-key-123"));
        Assert.False(Security.ConstantTimeEquals("topg-secret-key-123", "topg-secret-key-124"));
        Assert.False(Security.ConstantTimeEquals("short", "much-longer-secret"));
        Assert.False(Security.ConstantTimeEquals("", ""));
        Assert.False(Security.ConstantTimeEquals(null, "secret"));
        Assert.False(Security.ConstantTimeEquals("secret", null));
    }

    [Fact]
    public void Env_overrides_and_default_key_warning_check_work()
    {
        var prevAdmin = Environment.GetEnvironmentVariable("TOPG_ADMIN_KEY");
        var prevClient = Environment.GetEnvironmentVariable("TOPG_CLIENT_KEY");
        try
        {
            var opts = new CafeOptions { AdminKey = "CHANGE-ME-ADMIN", ClientKey = "CHANGE-ME-CLIENT" };
            Assert.True(Security.HasDefaultKeys(opts));

            Environment.SetEnvironmentVariable("TOPG_ADMIN_KEY", "prod-admin-999");
            Environment.SetEnvironmentVariable("TOPG_CLIENT_KEY", "prod-client-888");
            Security.ApplyEnvOverrides(opts);

            Assert.Equal("prod-admin-999", opts.AdminKey);
            Assert.Equal("prod-client-888", opts.ClientKey);
            Assert.False(Security.HasDefaultKeys(opts));
        }
        finally
        {
            Environment.SetEnvironmentVariable("TOPG_ADMIN_KEY", prevAdmin);
            Environment.SetEnvironmentVariable("TOPG_CLIENT_KEY", prevClient);
        }
    }

    [Fact]
    public async Task BackupService_takes_hot_vacuum_into_backup_and_retains_last_14()
    {
        var tempRoot = Path.Combine(Path.GetTempPath(), $"topg-backup-test-{Guid.NewGuid():N}");
        var dbPath = Path.Combine(tempRoot, "topg.db");
        var backupDir = Path.Combine(tempRoot, "backups");
        Directory.CreateDirectory(tempRoot);

        try
        {
            var services = new ServiceCollection();
            services.AddDbContext<AppDb>(o => o.UseSqlite($"Data Source={dbPath}"));
            await using var sp = services.BuildServiceProvider();

            using (var scope = sp.CreateScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<AppDb>();
                Schema.Upgrade(db);
                db.Pcs.Add(new Pc { Name = "PC-01", StationType = "PC", Online = true });
                db.Users.Add(new User { Username = "arjun", PasswordHash = "hash", Tier = "VIP", Wallet = 250m });
                await db.SaveChangesAsync();
            }

            var svc = new BackupService(sp.GetRequiredService<IServiceScopeFactory>(), backupDir);

            // Create 16 hot backups and confirm only the last 14 .db snapshots are retained.
            BackupInfo? latest = null;
            for (int i = 0; i < 16; i++)
            {
                latest = await svc.CreateBackupAsync();
                await Task.Delay(5);
            }

            Assert.NotNull(latest);
            var listed = svc.ListBackups();
            Assert.Equal(14, listed.Count);
            Assert.Equal(latest!.FileName, listed[0].FileName);
            Assert.True(listed[0].SizeBytes > 0);

            // Verify the hot backup snapshot is a valid standalone SQLite database containing our live rows.
            var snapshotPath = Path.Combine(backupDir, latest.FileName);
            var snapOpts = new DbContextOptionsBuilder<AppDb>().UseSqlite($"Data Source={snapshotPath}").Options;
            await using (var snapDb = new AppDb(snapOpts))
            {
                var pc = await snapDb.Pcs.SingleAsync();
                var user = await snapDb.Users.SingleAsync();
                Assert.Equal("PC-01", pc.Name);
                Assert.Equal("arjun", user.Username);
                Assert.Equal(250m, user.Wallet);
            }
        }
        finally
        {
            SqliteConnection.ClearAllPools();
            if (Directory.Exists(tempRoot)) Directory.Delete(tempRoot, recursive: true);
        }
    }

    [Fact]
    public async Task DiscoveryService_answers_topg_broadcast_and_ignores_other_probes()
    {
        Assert.Equal("TOPG|5000", Encoding.ASCII.GetString(DiscoveryService.BuildReply(Encoding.ASCII.GetBytes("TOPG?"), 5000)!));
        Assert.Null(DiscoveryService.BuildReply(Encoding.ASCII.GetBytes("OTHER?"), 5000));

        using var serverUdp = new UdpClient(new IPEndPoint(IPAddress.Loopback, 0));
        var serverPort = ((IPEndPoint)serverUdp.Client.LocalEndPoint!).Port;
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(5));
        var loopTask = DiscoveryService.RunLoopAsync(serverUdp, 5000, cts.Token);

        using var clientUdp = new UdpClient(new IPEndPoint(IPAddress.Loopback, 0));
        clientUdp.Client.ReceiveTimeout = 2000;
        var target = new IPEndPoint(IPAddress.Loopback, serverPort);

        // Non-TOPG probe should be ignored; valid TOPG? probe should receive TOPG|5000.
        var other = Encoding.ASCII.GetBytes("OTHER?");
        await clientUdp.SendAsync(other, other.Length, target);
        var probe = Encoding.ASCII.GetBytes("TOPG?");
        await clientUdp.SendAsync(probe, probe.Length, target);

        var res = await clientUdp.ReceiveAsync(cts.Token);
        Assert.Equal("TOPG|5000", Encoding.ASCII.GetString(res.Buffer));

        cts.Cancel();
        await loopTask;
    }

    [Fact]
    public async Task Http_pipeline_enforces_headers_health_backup_endpoints_rate_limits_and_safe_500()
    {
        var tempRoot = Path.Combine(Path.GetTempPath(), $"topg-http-test-{Guid.NewGuid():N}");
        var dbPath = Path.Combine(tempRoot, "topg.db");
        var backupDir = Path.Combine(tempRoot, "backups");
        Directory.CreateDirectory(tempRoot);

        var prevAdmin = Environment.GetEnvironmentVariable("TOPG_ADMIN_KEY");
        var prevClient = Environment.GetEnvironmentVariable("TOPG_CLIENT_KEY");
        Environment.SetEnvironmentVariable("TOPG_ADMIN_KEY", "test-admin-key-xyz");
        Environment.SetEnvironmentVariable("TOPG_CLIENT_KEY", "test-client-key-abc");

        try
        {
            await using var app = Program.BuildApp(
                new[] { "--urls=http://127.0.0.1:0" },
                dbPathOverride: dbPath,
                backupDirOverride: backupDir,
                enableHostedServices: false);

            app.MapGet("/api/test-boom", (Func<IResult>)(() => throw new InvalidOperationException("sensitive-internal-detail")));

            await app.StartAsync();
            var baseUrl = app.Urls.First();

            using (var scope = app.Services.CreateScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<AppDb>();
                db.Pcs.Add(new Pc { Name = "PC-01", StationType = "PC", Online = true });
                db.Pcs.Add(new Pc { Name = "PS5-01", StationType = "Console", Online = false });
                db.Sessions.Add(new Session { Token = "tok1", PcName = "PC-01", Mode = "Open", StartedAt = DateTime.UtcNow });
                await db.SaveChangesAsync();
            }

            using var http = new HttpClient { BaseAddress = new Uri(baseUrl) };

            // 1. /health & security headers
            var healthResp = await http.GetAsync("/health");
            Assert.Equal(HttpStatusCode.OK, healthResp.StatusCode);
            Assert.Equal("nosniff", healthResp.Headers.GetValues("X-Content-Type-Options").Single());
            Assert.Equal("SAMEORIGIN", healthResp.Headers.GetValues("X-Frame-Options").Single());
            Assert.Equal("no-referrer", healthResp.Headers.GetValues("Referrer-Policy").Single());

            using var healthJson = JsonDocument.Parse(await healthResp.Content.ReadAsStringAsync());
            var root = healthJson.RootElement;
            Assert.True(root.GetProperty("ok").GetBoolean());
            Assert.Equal("TopG.Server", root.GetProperty("service").GetString());
            Assert.Equal("sqlite-wal", root.GetProperty("db").GetString());
            Assert.True(root.GetProperty("uptimeSec").GetInt64() >= 0);
            Assert.Equal(2, root.GetProperty("onlineStations").GetInt32());
            Assert.Equal(1, root.GetProperty("activeSessions").GetInt32());

            // 2. Safe 500 error handler without leaking exception details
            var boomResp = await http.GetAsync("/api/test-boom");
            Assert.Equal(HttpStatusCode.InternalServerError, boomResp.StatusCode);
            Assert.Equal("nosniff", boomResp.Headers.GetValues("X-Content-Type-Options").Single());
            var boomBody = await boomResp.Content.ReadAsStringAsync();
            Assert.DoesNotContain("sensitive-internal-detail", boomBody);
            Assert.DoesNotContain("InvalidOperationException", boomBody);
            Assert.Contains("Internal server error.", boomBody);

            // 3. Manual admin backup endpoints with TOPG_ADMIN_KEY override
            using var createBackupReq = new HttpRequestMessage(HttpMethod.Post, "/api/admin/backup");
            createBackupReq.Headers.Add("X-Admin-Key", "test-admin-key-xyz");
            var createBackupResp = await http.SendAsync(createBackupReq);
            Assert.Equal(HttpStatusCode.OK, createBackupResp.StatusCode);
            var createdInfo = await createBackupResp.Content.ReadFromJsonAsync<BackupInfo>();
            Assert.NotNull(createdInfo);
            Assert.EndsWith(".db", createdInfo!.FileName);

            using var listBackupReq = new HttpRequestMessage(HttpMethod.Get, "/api/admin/backups");
            listBackupReq.Headers.Add("X-Admin-Key", "test-admin-key-xyz");
            var listBackupResp = await http.SendAsync(listBackupReq);
            Assert.Equal(HttpStatusCode.OK, listBackupResp.StatusCode);
            var listed = await listBackupResp.Content.ReadFromJsonAsync<List<BackupInfo>>();
            Assert.Single(listed!);
            Assert.Equal(createdInfo.FileName, listed![0].FileName);

            // 4. Rate limiting on failed /api/admin/*, /api/session/start, and /api/client/redeem-ticket
            for (int i = 0; i < 10; i++)
            {
                using var badAdmin = new HttpRequestMessage(HttpMethod.Get, "/api/admin/pcs");
                badAdmin.Headers.Add("X-Admin-Key", "wrong-key");
                var r = await http.SendAsync(badAdmin);
                Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode);
            }
            using (var throttledAdmin = new HttpRequestMessage(HttpMethod.Get, "/api/admin/pcs"))
            {
                throttledAdmin.Headers.Add("X-Admin-Key", "wrong-key");
                var r = await http.SendAsync(throttledAdmin);
                Assert.Equal(HttpStatusCode.TooManyRequests, r.StatusCode);
            }

            for (int i = 0; i < 10; i++)
            {
                using var badStart = new HttpRequestMessage(HttpMethod.Post, "/api/session/start");
                badStart.Headers.Add("X-Client-Key", "test-client-key-abc");
                badStart.Content = JsonContent.Create(new { username = "nobody", password = "bad", pcName = "PC-01" });
                var r = await http.SendAsync(badStart);
                Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode);
            }
            using (var throttledStart = new HttpRequestMessage(HttpMethod.Post, "/api/session/start"))
            {
                throttledStart.Headers.Add("X-Client-Key", "test-client-key-abc");
                throttledStart.Content = JsonContent.Create(new { username = "nobody", password = "bad", pcName = "PC-01" });
                var r = await http.SendAsync(throttledStart);
                Assert.Equal(HttpStatusCode.TooManyRequests, r.StatusCode);
            }

            for (int i = 0; i < 10; i++)
            {
                using var badTicket = new HttpRequestMessage(HttpMethod.Post, "/api/client/redeem-ticket");
                badTicket.Headers.Add("X-Client-Key", "test-client-key-abc");
                badTicket.Content = JsonContent.Create(new { code = "TG0000", pcName = "PC-01" });
                var r = await http.SendAsync(badTicket);
                Assert.Equal(HttpStatusCode.NotFound, r.StatusCode);
            }
            using (var throttledTicket = new HttpRequestMessage(HttpMethod.Post, "/api/client/redeem-ticket"))
            {
                throttledTicket.Headers.Add("X-Client-Key", "test-client-key-abc");
                throttledTicket.Content = JsonContent.Create(new { code = "TG0000", pcName = "PC-01" });
                var r = await http.SendAsync(throttledTicket);
                Assert.Equal(HttpStatusCode.TooManyRequests, r.StatusCode);
            }

            await app.StopAsync();
        }
        finally
        {
            Environment.SetEnvironmentVariable("TOPG_ADMIN_KEY", prevAdmin);
            Environment.SetEnvironmentVariable("TOPG_CLIENT_KEY", prevClient);
            SqliteConnection.ClearAllPools();
            if (Directory.Exists(tempRoot)) Directory.Delete(tempRoot, recursive: true);
        }
    }
}
