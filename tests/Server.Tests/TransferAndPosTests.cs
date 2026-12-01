using Microsoft.EntityFrameworkCore;
using Xunit;

namespace TopG.Server.Tests;

public class TransferAndPosTests
{
    [Fact]
    public async Task Available_pcs_filters_offline_busy_and_console_stations()
    {
        using var h = new Harness();
        h.Db.Pcs.AddRange(
            new Pc { Name = "PC-01", StationType = "PC", Online = true },
            new Pc { Name = "PC-02", StationType = "PC", Online = true },
            new Pc { Name = "PC-03", StationType = "PC", Online = false },
            new Pc { Name = "PS5-01", StationType = "Console", Online = false });
        h.Db.Sessions.Add(new Session { Token = "tok1", PcName = "PC-01", StartedAt = DateTime.UtcNow });
        await h.Db.SaveChangesAsync();

        var avail = await StationService.GetAvailablePcsAsync(h.Db, exclude: "PC-01");
        Assert.Single(avail);
        var json = System.Text.Json.JsonSerializer.Serialize(avail[0]);
        Assert.Contains("\"PC-02\"", json);
    }

    [Fact]
    public async Task Transfer_moves_session_balance_and_orders_atomically_and_locks_source()
    {
        using var h = new Harness();
        var user = new User { Username = "shadow_op", PasswordHash = "x", Tier = "Member", Wallet = 250m };
        h.Db.Users.Add(user);
        var pc1 = new Pc { Name = "PC-01", StationType = "PC", Online = true };
        var pc2 = new Pc { Name = "PC-02", StationType = "PC", Online = true };
        h.Db.Pcs.AddRange(pc1, pc2);
        var prod = new Product { Name = "Monster Energy", Category = "Drinks", Price = 120m, Stock = 5, Active = true };
        h.Db.Products.Add(prod);
        await h.Db.SaveChangesAsync();

        var startedAt = DateTime.UtcNow.AddMinutes(-20);
        var session = new Session
        {
            Token = "tok-transfer-1",
            PcName = "PC-01",
            UserId = user.Id,
            Customer = user.Username,
            Tier = user.Tier,
            Mode = "Wallet",
            StartedAt = startedAt
        };
        h.Db.Sessions.Add(session);
        await h.Db.SaveChangesAsync();

        var orderRes = await OrderService.PlaceOrderAsync(
            h.Db,
            h.Hub,
            "PC-01",
            new List<OrderItemInput> { new(prod.Id, 1) },
            "Cash",
            user,
            "Extra ice");
        Assert.True(orderRes.Ok);

        h.Hub.Sent.Clear();
        var res = await StationService.TransferAsync(h.Db, h.Billing, h.Hub, "PC-01", "PC-02", session.Token, clientOnlyPcTarget: true);
        Assert.True(res.Ok);

        var movedSession = await h.Db.Sessions.AsNoTracking().SingleAsync(s => s.Id == session.Id);
        Assert.Equal("PC-02", movedSession.PcName);
        Assert.Equal(user.Id, movedSession.UserId);
        Assert.Equal("Wallet", movedSession.Mode);

        var movedOrder = await h.Db.Orders.AsNoTracking().SingleAsync(o => o.Id == orderRes.Data!.Id);
        Assert.Equal("PC-02", movedOrder.StationName);
        Assert.Equal(pc2.Id, movedOrder.StationId);

        Assert.Contains(h.Hub.Sent, m => m.Target == "PC-01" && m.Method == "Command" && (string?)m.Args[0] == "Lock");
        Assert.Contains(h.Hub.Sent, m => m.Target == "PC-02" && m.Method == "StartSession");
        Assert.Contains(h.Hub.Sent, m => m.Target == "PC-02" && m.Method == "Telemetry");
        Assert.Contains(h.Hub.Sent, m => m.Target == "AdminDashboard" && m.Method == "OrderUpdated");
    }

    [Fact]
    public void Compute_balances_returns_used_and_remaining_for_wallet_and_fixed()
    {
        var rules = new List<PricingRule>
        {
            Engine.Rule("Member", 60, 60m),
            Engine.Rule("WalkIn", 60, 120m)
        };
        var now = new DateTime(2026, 1, 1, 12, 0, 0, DateTimeKind.Utc);
        var u = new User { Username = "vip", Tier = "Member", Wallet = 100m };

        var walletSess = new Session { Mode = "Wallet", Tier = "Member", UserId = 1, StartedAt = now.AddMinutes(-30) };
        var (wUsed, wRem) = Billing.ComputeBalances(walletSess, u, rules, now);
        Assert.Equal(30m, wUsed);
        Assert.Equal(70m, wRem);

        var fixedSess = new Session { Mode = "Fixed", Tier = "WalkIn", PurchasedMinutes = 60, Amount = 120m, StartedAt = now.AddMinutes(-15) };
        var (fUsed, fRem) = Billing.ComputeBalances(fixedSess, null, rules, now);
        Assert.Equal(30m, fUsed);
        Assert.Equal(90m, fRem);
    }

    [Fact]
    public async Task Broadcast_pos_items_pushes_active_inventory_to_all_clients()
    {
        using var h = new Harness();
        h.Db.Products.AddRange(
            new Product { Name = "Red Bull 250ml", Category = "Energy Drinks", Price = 125m, Stock = 12, Active = true },
            new Product { Name = "Archived Soda", Category = "Drinks", Price = 40m, Stock = 5, Active = false });
        await h.Db.SaveChangesAsync();

        await OrderService.BroadcastPosItemsAsync(h.Db, h.Hub);

        var sent = Assert.Single(h.Hub.Sent, m => m.Target == "*" && m.Method == "PosItems");
        var json = System.Text.Json.JsonSerializer.Serialize(sent.Args[0]);
        Assert.Contains("Red Bull 250ml", json);
        Assert.DoesNotContain("Archived Soda", json);
    }
}
