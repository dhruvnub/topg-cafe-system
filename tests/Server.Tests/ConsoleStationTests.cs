using Microsoft.EntityFrameworkCore;
using Xunit;

namespace TopG.Server.Tests;

public class ConsoleStationTests
{
    [Fact]
    public async Task Console_station_is_available_and_can_start_without_client_heartbeat()
    {
        using var h = new Harness();

        var create = await StationService.CreateAsync(h.Db, h.Billing, "PS5-01", "Console");
        Assert.True(create.Ok);
        Assert.Equal("Console", create.Data!.StationType);
        Assert.Equal("Available", create.Data!.Status);
        Assert.True(create.Data!.Online);

        var list = await StationService.GetAllAsync(h.Db);
        var ps5 = Assert.Single(list);
        Assert.Equal("PS5-01", ps5.Name);
        Assert.Equal("Console", ps5.StationType);
        Assert.Equal("Available", ps5.Status);

        // Even though Pc.Online is false (no Windows client heartbeat), counter can start a session.
        var start = await StationService.StartAsync(h.Db, h.Billing, h.Hub, "PS5-01", "Fixed", 60, "WalkIn", "Aarav");
        Assert.True(start.Ok);
        Assert.Equal(60, start.Data!.PurchasedMinutes);
        Assert.Equal(25m, start.Data!.Amount);
        Assert.Contains(h.Hub.Sent, m => m.Method == "StationState" && m.Target == "AdminDashboard");
    }

    [Fact]
    public async Task Console_fixed_session_supports_pause_add_time_and_stop_with_signalr_updates()
    {
        using var h = new Harness();
        await StationService.CreateAsync(h.Db, h.Billing, "SIM-01", "Console");

        var start = await StationService.StartAsync(h.Db, h.Billing, h.Hub, "SIM-01", "Fixed", 60, "WalkIn");
        Assert.True(start.Ok);
        Assert.Equal(25m, start.Data!.Amount);

        var pause = await StationService.PauseAsync(h.Db, h.Billing, "SIM-01");
        Assert.True(pause.Ok);
        Assert.NotNull(pause.Data!.PausedAt);

        var add = await StationService.AddTimeAsync(h.Db, h.Billing, "SIM-01", 30);
        Assert.True(add.Ok);
        Assert.Equal(90, add.Data!.PurchasedMinutes);
        Assert.Equal(37.5m, add.Data!.Amount);

        var resume = await StationService.ResumeAsync(h.Db, h.Billing, "SIM-01");
        Assert.True(resume.Ok);
        Assert.Null(resume.Data!.PausedAt);

        var stop = await StationService.StopAsync(h.Db, h.Billing, "SIM-01");
        Assert.True(stop.Ok);
        Assert.NotNull(stop.Data!.EndedAt);
        Assert.Equal(37.5m, stop.Data!.Amount);

        var dashUpdates = h.Hub.Sent.Where(m => m.Method == "StationState" && m.Target == "AdminDashboard").ToList();
        Assert.True(dashUpdates.Count >= 5);
        var finalDto = Assert.IsType<StationDto>(dashUpdates[^1].Args[0]);
        Assert.Equal("Available", finalDto.Status);
        Assert.Null(finalDto.Session);
    }

    [Fact]
    public async Task Console_open_session_bills_active_elapsed_minutes_excluding_paused_time()
    {
        using var h = new Harness();
        await StationService.CreateAsync(h.Db, h.Billing, "PS5-02", "Console");

        var start = await StationService.StartAsync(h.Db, h.Billing, h.Hub, "PS5-02", "Open", 0, "WalkIn");
        Assert.True(start.Ok);

        // Simulate 40.5 minutes since start, with 10 minutes paused -> 30.5 active minutes => 12.5m (30m block)
        start.Data!.StartedAt = DateTime.UtcNow.AddMinutes(-40.5);
        start.Data!.PausedSeconds = 600;
        await h.Db.SaveChangesAsync();

        // AddTime is only allowed on Fixed sessions.
        var badAdd = await StationService.AddTimeAsync(h.Db, h.Billing, "PS5-02", 15);
        Assert.False(badAdd.Ok);
        Assert.Equal(400, badAdd.StatusCode);

        var stop = await StationService.StopAsync(h.Db, h.Billing, "PS5-02");
        Assert.True(stop.Ok);
        Assert.Equal(12.5m, stop.Data!.Amount);
    }

    [Fact]
    public async Task Offline_pc_station_still_requires_client_heartbeat_before_starting()
    {
        using var h = new Harness();
        await StationService.CreateAsync(h.Db, h.Billing, "PC-09", "PC");

        var start = await StationService.StartAsync(h.Db, h.Billing, h.Hub, "PC-09", "Fixed", 60, "WalkIn");
        Assert.False(start.Ok);
        Assert.Equal(409, start.StatusCode);
    }

    [Fact]
    public async Task WakeOnLan_requires_valid_mac_and_succeeds_when_configured()
    {
        using var h = new Harness();
        await StationService.CreateAsync(h.Db, h.Billing, "PC-10", "PC", "AA:BB:CC:DD:EE:FF");
        await StationService.CreateAsync(h.Db, h.Billing, "PC-11", "PC");

        var noMac = await StationService.WakeOnLanAsync(h.Db, "PC-11");
        Assert.False(noMac.Ok);
        Assert.Equal(400, noMac.StatusCode);

        var ok = await StationService.WakeOnLanAsync(h.Db, "PC-10");
        Assert.True(ok.Ok);
    }
}
