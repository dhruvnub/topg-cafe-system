using Microsoft.EntityFrameworkCore;
using Xunit;

namespace TopG.Server.Tests;

public class TicketTests
{
    [Fact]
    public async Task Generate_creates_six_char_alphanumeric_unused_tickets()
    {
        using var h = new Harness();

        var res = await TicketService.GenerateAsync(h.Db, minutes: 60, amountInr: 120m, count: 3);

        Assert.True(res.Ok);
        Assert.Equal(3, res.Data!.Count);
        foreach (var t in res.Data!)
        {
            Assert.Equal(6, t.Code.Length);
            Assert.StartsWith("TG", t.Code);
            Assert.All(t.Code, c => Assert.True(char.IsLetterOrDigit(c) && (!char.IsLetter(c) || char.IsUpper(c))));
            Assert.Equal(60, t.Minutes);
            Assert.Equal(120m, t.AmountInr);
            Assert.Equal("Unused", t.Status);
        }
        Assert.Equal(3, res.Data!.Select(t => t.Code).Distinct().Count());
    }

    [Fact]
    public async Task Redeem_unlocks_pc_starts_prepaid_session_and_blocks_double_redemption()
    {
        using var h = new Harness();
        var pc = new Pc { Name = "PC-01", StationType = "PC", Online = true };
        h.Db.Pcs.Add(pc);
        await h.Db.SaveChangesAsync();

        var gen = await TicketService.GenerateAsync(h.Db, minutes: 90, amountInr: 150m, count: 1);
        var code = gen.Data![0].Code;

        var first = await TicketService.RedeemAsync(h.Db, h.Billing, h.Hub, code, "PC-01");
        Assert.True(first.Ok);
        Assert.Equal(90, first.Data!.Minutes);
        Assert.Equal(150m, first.Data!.AmountInr);
        Assert.Equal(pc.Id, first.Data!.StationId);

        var ticket = await h.Db.Tickets.SingleAsync(t => t.Code == code);
        Assert.Equal("Redeemed", ticket.Status);
        Assert.NotNull(ticket.RedeemedAt);
        Assert.Equal(pc.Id, ticket.RedeemedByStationId);

        var startMsg = Assert.Single(h.Hub.Sent, m => m.Method == "StartSession" && m.Target == "PC-01");
        Assert.NotNull(startMsg);
        Assert.Contains(h.Hub.Sent, m => m.Method == "State" && m.Target == "PC-01");
        Assert.Contains(h.Hub.Sent, m => m.Method == "StationState" && m.Target == "AdminDashboard");

        // Second redemption attempt (lowercase + whitespace) on another free PC must fail.
        h.Db.Pcs.Add(new Pc { Name = "PC-02", StationType = "PC", Online = true });
        await h.Db.SaveChangesAsync();

        var second = await TicketService.RedeemAsync(h.Db, h.Billing, h.Hub, "  " + code.ToLowerInvariant() + " ", "PC-02");
        Assert.False(second.Ok);
        Assert.Equal(409, second.StatusCode);
        Assert.Equal(1, await h.Db.Sessions.CountAsync());
    }

    [Fact]
    public async Task Concurrent_redemption_allows_only_one_winner()
    {
        var dbFile = Path.Combine(Path.GetTempPath(), $"topg-ticket-race-{Guid.NewGuid():N}.db");
        try
        {
            var opts = new DbContextOptionsBuilder<AppDb>().UseSqlite($"Data Source={dbFile}").Options;
            using (var init = new AppDb(opts))
            {
                Schema.Upgrade(init);
                init.Rules.AddRange(Harness.DefaultRules());
                init.Pcs.AddRange(
                    new Pc { Name = "PC-01", StationType = "PC", Online = true },
                    new Pc { Name = "PC-02", StationType = "PC", Online = true });
                init.Tickets.Add(new Ticket { Code = "TG4829", Minutes = 60, AmountInr = 100m, Status = "Unused" });
                await init.SaveChangesAsync();
            }

            var hub = new FakeHub();
            var billing = new Billing(hub);
            var gate = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);

            async Task<ServiceResult<RedeemResult>> Attempt(string pcName)
            {
                using var db = new AppDb(opts);
                await gate.Task;
                return await TicketService.RedeemAsync(db, billing, hub, "TG4829", pcName);
            }

            var t1 = Task.Run(() => Attempt("PC-01"));
            var t2 = Task.Run(() => Attempt("PC-02"));
            gate.SetResult();
            var results = await Task.WhenAll(t1, t2);

            Assert.Single(results, r => r.Ok);
            Assert.Single(results, r => !r.Ok && r.StatusCode == 409);

            using var verify = new AppDb(opts);
            Assert.Equal(1, await verify.Sessions.CountAsync());
            var saved = await verify.Tickets.SingleAsync(t => t.Code == "TG4829");
            Assert.Equal("Redeemed", saved.Status);
        }
        finally
        {
            Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
            if (File.Exists(dbFile)) File.Delete(dbFile);
            if (File.Exists(dbFile + "-wal")) File.Delete(dbFile + "-wal");
            if (File.Exists(dbFile + "-shm")) File.Delete(dbFile + "-shm");
        }
    }

    [Fact]
    public async Task Voided_ticket_cannot_be_redeemed_and_redeemed_ticket_cannot_be_voided()
    {
        using var h = new Harness();
        h.Db.Pcs.Add(new Pc { Name = "PC-01", StationType = "PC", Online = true });
        await h.Db.SaveChangesAsync();

        var gen = await TicketService.GenerateAsync(h.Db, minutes: 30, amountInr: 60m, count: 2);
        var voidCode = gen.Data![0].Code;
        var useCode = gen.Data![1].Code;

        var voidRes = await TicketService.VoidAsync(h.Db, voidCode);
        Assert.True(voidRes.Ok);
        Assert.Equal("Expired", voidRes.Data!.Status);

        var redeemVoid = await TicketService.RedeemAsync(h.Db, h.Billing, h.Hub, voidCode, "PC-01");
        Assert.False(redeemVoid.Ok);
        Assert.Equal(409, redeemVoid.StatusCode);

        var redeemOk = await TicketService.RedeemAsync(h.Db, h.Billing, h.Hub, useCode, "PC-01");
        Assert.True(redeemOk.Ok);

        var voidRedeemed = await TicketService.VoidAsync(h.Db, useCode);
        Assert.False(voidRedeemed.Ok);
        Assert.Equal(409, voidRedeemed.StatusCode);
    }

    [Fact]
    public async Task Busy_station_does_not_burn_ticket()
    {
        using var h = new Harness();
        h.Db.Pcs.Add(new Pc { Name = "PC-01", StationType = "PC", Online = true });
        h.Db.Sessions.Add(new Session { Token = "active1", PcName = "PC-01", Mode = "Open", StartedAt = DateTime.UtcNow });
        h.Db.Tickets.Add(new Ticket { Code = "TG9911", Minutes = 60, AmountInr = 80m, Status = "Unused" });
        await h.Db.SaveChangesAsync();

        var res = await TicketService.RedeemAsync(h.Db, h.Billing, h.Hub, "TG9911", "PC-01");

        Assert.False(res.Ok);
        Assert.Equal(409, res.StatusCode);
        var ticket = await h.Db.Tickets.SingleAsync(t => t.Code == "TG9911");
        Assert.Equal("Unused", ticket.Status);
        Assert.Null(ticket.RedeemedAt);
    }
}
