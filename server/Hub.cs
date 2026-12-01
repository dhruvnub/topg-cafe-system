using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
namespace TopG.Server;

public class CafeHub : Hub
{
    readonly CafeOptions _o; readonly IServiceScopeFactory _sf; readonly Billing _billing;
    public CafeHub(CafeOptions o, IServiceScopeFactory sf, Billing b) { _o = o; _sf = sf; _billing = b; }

    public override async Task OnConnectedAsync()
    {
        var http = Context.GetHttpContext()!;
        string adminKey = http.Request.Query["adminKey"].ToString();
        if (Security.ConstantTimeEquals(adminKey, _o.AdminKey))
        {
            Context.Items["admin"] = true;
            await Groups.AddToGroupAsync(Context.ConnectionId, "AdminDashboard");
            await base.OnConnectedAsync();
            return;
        }

        string pc = http.Request.Query["pc"].ToString(), key = http.Request.Query["key"].ToString();
        if (!Security.ConstantTimeEquals(key, _o.ClientKey) || string.IsNullOrWhiteSpace(pc)) { Context.Abort(); return; }
        var addr = http.Connection.RemoteIpAddress;
        var ip = addr == null ? "" : (addr.IsIPv4MappedToIPv6 ? addr.MapToIPv4() : addr).ToString();
        if (ip == "::1") ip = "127.0.0.1";
        Context.Items["pc"] = pc;
        await Groups.AddToGroupAsync(Context.ConnectionId, pc);
        await SetOnline(pc, true, ip);
        using (var scope = _sf.CreateScope())
        {
            // If this PC already has a running session (client restarted), restore it.
            var db = scope.ServiceProvider.GetRequiredService<AppDb>();
            var s = await db.Sessions.FirstOrDefaultAsync(x => x.EndedAt == null && x.PcName == pc);
            if (s != null)
            {
                await Clients.Caller.SendAsync("StartSession", new { token = s.Token, mode = s.Mode, customer = s.Customer, tier = s.Tier, startedAt = Engine.Iso(s.StartedAt), purchasedMinutes = s.PurchasedMinutes });
                await _billing.Push(db, s);
                await _billing.PushTelemetryAsync(db, s);
            }
            await _billing.PushDashboard(db, pc);
        }
        await base.OnConnectedAsync();
    }

    public override async Task OnDisconnectedAsync(Exception? e)
    {
        if (Context.Items["pc"] is string pc)
        {
            await SetOnline(pc, false, null);
            using var scope = _sf.CreateScope();
            await _billing.PushDashboard(scope.ServiceProvider.GetRequiredService<AppDb>(), pc);
        }
        await base.OnDisconnectedAsync(e);
    }

    async Task SetOnline(string name, bool on, string? ip)
    {
        using var scope = _sf.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDb>();
        var pc = await db.Pcs.FirstOrDefaultAsync(p => p.Name == name);
        if (pc == null) { pc = new Pc { Name = name, StationType = "PC" }; db.Pcs.Add(pc); }
        pc.Online = on; pc.LastSeen = DateTime.UtcNow;
        if (ip != null) pc.IpAddress = ip;
        await db.SaveChangesAsync();
    }
}

public class Billing
{
    readonly IHubContext<CafeHub> _hub;
    public Billing(IHubContext<CafeHub> hub) { _hub = hub; }

    // Ends a session, settles the money, and (optionally) locks the PC.
    public async Task End(AppDb db, Session s, bool notify, string message = "")
    {
        if (s.EndedAt != null) return;
        var now = DateTime.UtcNow;
        s.EndedAt = s.PausedAt ?? now;
        var rules = await db.Rules.ToListAsync();
        var elapsed = Engine.Elapsed(s, now);
        if (s.Mode == "Open") s.Amount = Engine.Price(rules, s.Tier, elapsed);
        else if (s.Mode == "Wallet" && s.UserId != null)
        {
            var u = await db.Users.FindAsync(s.UserId.Value);
            if (u != null)
            {
                var pay = Math.Min(Engine.Price(rules, s.Tier, elapsed), u.Wallet);
                u.Wallet -= pay; s.Amount = pay;
            }
        }
        await db.SaveChangesAsync();
        if (notify)
        {
            var text = message;
            if (text.Length > 0) text += " Total: \u20B9" + s.Amount.ToString("0.00");
            await _hub.Clients.Group(s.PcName).SendAsync("Command", "Lock", text);
        }
    }

    // Computes accurate Used and Remaining ₹ values for Wallet, Fixed (ticket/prepaid), and Open sessions.
    public static (decimal usedInr, decimal? remainingInr) ComputeBalances(
        Session s,
        User? u,
        List<PricingRule> rules,
        DateTime now)
    {
        var el = Engine.Elapsed(s, now);
        if (s.Mode == "Fixed")
        {
            var used = s.PurchasedMinutes > 0
                ? Math.Round(s.Amount * (decimal)Math.Clamp(el / s.PurchasedMinutes, 0.0, 1.0), 2)
                : s.Amount;
            return (used, Math.Max(0m, s.Amount - used));
        }

        var rawUsed = Engine.Price(rules, s.Tier, el);
        if (s.Mode == "Wallet" && u != null)
        {
            var capped = Math.Min(rawUsed, u.Wallet);
            return (capped, Math.Max(0m, u.Wallet - capped));
        }

        return (rawUsed, null);
    }

    // Sends the live state of a session to its PC: minutes left (-1 = open time), minutes used, amount so far, paused?
    public async Task Push(AppDb db, Session s)
    {
        var rules = await db.Rules.AsNoTracking().ToListAsync();
        User? u = s.UserId == null ? null : await db.Users.FindAsync(s.UserId.Value);
        var now = DateTime.UtcNow; var el = Engine.Elapsed(s, now);
        var rem = Engine.Remaining(s, u, rules, now);
        var amount = s.Mode == "Fixed" ? s.Amount : Engine.Price(rules, s.Tier, el);
        await _hub.Clients.Group(s.PcName).SendAsync("State", rem ?? -1.0, el, (double)amount, s.PausedAt != null);
    }

    /// <summary>Sends structured telemetry including used and remaining ₹ balances to the client Home Screen.</summary>
    public async Task PushTelemetryAsync(AppDb db, Session s)
    {
        var rules = await db.Rules.AsNoTracking().ToListAsync();
        User? u = s.UserId == null ? null : await db.Users.AsNoTracking().FirstOrDefaultAsync(x => x.Id == s.UserId.Value);
        var now = DateTime.UtcNow;
        var el = Engine.Elapsed(s, now);
        var rem = Engine.Remaining(s, u, rules, now);
        var (usedInr, remainingInr) = ComputeBalances(s, u, rules, now);
        await _hub.Clients.Group(s.PcName).SendAsync("Telemetry", new
        {
            token = s.Token,
            mode = s.Mode,
            customer = s.Customer,
            tier = s.Tier,
            purchasedMinutes = s.PurchasedMinutes,
            remainingMinutes = rem,
            elapsedMinutes = el,
            usedBalanceInr = usedInr,
            remainingBalanceInr = remainingInr,
            paused = s.PausedAt != null
        });
    }

    /// <summary>Sends a live station snapshot update to connected counter staff dashboards.</summary>
    public async Task PushDashboard(AppDb db, string stationName)
    {
        var pc = await db.Pcs.AsNoTracking().FirstOrDefaultAsync(p => p.Name == stationName);
        if (pc == null) return;
        var s = await db.Sessions.AsNoTracking().FirstOrDefaultAsync(x => x.EndedAt == null && x.PcName == stationName);
        var rules = await db.Rules.AsNoTracking().ToListAsync();
        var users = s?.UserId is int uid
            ? await db.Users.AsNoTracking().Where(u => u.Id == uid).ToDictionaryAsync(u => u.Id)
            : new Dictionary<int, User>();
        var dto = StationService.BuildDto(pc, s, users, rules, DateTime.UtcNow);
        await _hub.Clients.Group("AdminDashboard").SendAsync("StationState", dto);
    }
}

// Ticks every second to update live dashboard timers (PC & Console), push PC state, and auto-end expired sessions.
public class BillingService : BackgroundService
{
    readonly IServiceScopeFactory _sf; readonly IHubContext<CafeHub> _hub; readonly Billing _billing; int _n;
    public BillingService(IServiceScopeFactory sf, IHubContext<CafeHub> hub, Billing b) { _sf = sf; _hub = hub; _billing = b; }

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            await Task.Delay(TimeSpan.FromSeconds(1), ct);
            try
            {
                using var scope = _sf.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDb>();
                var active = await db.Sessions.Where(x => x.EndedAt == null).ToListAsync(ct);
                if (active.Count > 0)
                {
                    var rules = await db.Rules.AsNoTracking().ToListAsync(ct);
                    var users = await db.Users.AsNoTracking().ToDictionaryAsync(u => u.Id, ct);
                    var now = DateTime.UtcNow;
                    bool pushPcState = _n % 3 == 0;
                    foreach (var s in active)
                    {
                        var u = s.UserId == null ? null : users.GetValueOrDefault(s.UserId.Value);
                        var rem = Engine.Remaining(s, u, rules, now);
                        if (rem != null && rem <= 0 && s.PausedAt == null)
                        {
                            await _billing.End(db, s, true, "Your time has run out.");
                            await _billing.PushDashboard(db, s.PcName);
                            continue;
                        }
                        if (pushPcState)
                        {
                            await _billing.Push(db, s);
                            await _billing.PushTelemetryAsync(db, s);
                        }
                        await _billing.PushDashboard(db, s.PcName);
                    }
                }
                if (++_n % 3600 == 0)   // about once an hour: delete activity history older than 14 days
                {
                    var cutoff = DateTime.UtcNow.AddDays(-14);
                    db.Activities.RemoveRange(await db.Activities.Where(a => a.At < cutoff).ToListAsync(ct));
                    await db.SaveChangesAsync(ct);
                }
            }
            catch (Exception ex) { Console.Error.WriteLine(ex); }
        }
    }
}

