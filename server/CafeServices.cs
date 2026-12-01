using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;

namespace TopG.Server;

public static class PaymentMethods
{
    public static string? Normalize(string? method, bool allowWallet = true)
    {
        if (string.IsNullOrWhiteSpace(method)) return "Cash";
        var m = method.Trim();
        if (string.Equals(m, "Cash", StringComparison.OrdinalIgnoreCase)) return "Cash";
        if (string.Equals(m, "UPI", StringComparison.OrdinalIgnoreCase)) return "UPI";
        if (allowWallet && string.Equals(m, "Wallet", StringComparison.OrdinalIgnoreCase)) return "Wallet";
        return null;
    }
}

public sealed record ServiceResult<T>(int StatusCode, string? Error = null, T? Data = default)
{
    public bool Ok => StatusCode >= 200 && StatusCode < 300;
}

public sealed record TicketDto(
    int Id,
    string Code,
    int Minutes,
    decimal AmountInr,
    string PaymentMethod,
    string Status,
    string CreatedAt,
    string? RedeemedAt,
    string? VoidedAt,
    int? RedeemedByStationId,
    string? StationName);

public sealed record RedeemResult(
    string Token,
    double BalanceMinutes,
    string Username,
    string Code,
    int Minutes,
    decimal AmountInr,
    int? StationId,
    string PcName);

public sealed record StationSessionDto(
    string Customer,
    string Tier,
    string Mode,
    string StartedAt,
    int Purchased,
    double Elapsed,
    double? Remaining,
    decimal Amount,
    bool Paused);

public sealed record StationDto(
    int Id,
    string Name,
    string StationType,
    string Ip,
    string MacAddress,
    bool Online,
    string Status,
    string? ActiveApp,
    string? ActiveTitle,
    StationSessionDto? Session);

/// <summary>
/// Manages prepaid voucher tickets: generation, listing, voiding, and atomic single-use redemption.
/// </summary>
public static class TicketService
{
    const string CodeChars = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
    public static readonly string[] ValidStatuses = { "Unused", "Redeemed", "Expired" };

    /// <summary>Generates a 6-character alphanumeric voucher code prefixed with TG (e.g. TG4829).</summary>
    public static string GenerateCode(Func<string, bool>? exists = null)
    {
        Span<char> buf = stackalloc char[6];
        buf[0] = 'T';
        buf[1] = 'G';
        for (int attempt = 0; attempt < 200; attempt++)
        {
            for (int i = 2; i < 6; i++)
                buf[i] = CodeChars[RandomNumberGenerator.GetInt32(CodeChars.Length)];
            var code = new string(buf);
            if (exists == null || !exists(code)) return code;
        }
        throw new InvalidOperationException("Could not generate a unique ticket code.");
    }

    public static TicketDto ToDto(Ticket t, string? stationName = null) => new(
        t.Id,
        t.Code,
        t.Minutes,
        t.AmountInr,
        t.PaymentMethod,
        t.Status,
        Engine.Iso(t.CreatedAt),
        Engine.Iso(t.RedeemedAt),
        Engine.Iso(t.VoidedAt),
        t.RedeemedByStationId,
        stationName);

    /// <summary>Generates one or more unused prepaid voucher tickets.</summary>
    public static async Task<ServiceResult<List<TicketDto>>> GenerateAsync(
        AppDb db,
        int minutes,
        decimal? amountInr,
        int count = 1,
        string? paymentMethod = null)
    {
        if (minutes <= 0) return new(400, "Duration must be greater than 0 minutes.");
        if (count < 1 || count > 100) return new(400, "Count must be between 1 and 100.");
        if (amountInr is < 0) return new(400, "Amount cannot be negative.");
        var method = PaymentMethods.Normalize(paymentMethod);
        if (method == null) return new(400, "PaymentMethod must be Cash, UPI, or Wallet.");

        var rules = await db.Rules.AsNoTracking().ToListAsync();
        var price = amountInr ?? Engine.Price(rules, "WalkIn", minutes);
        var existingCodes = (await db.Tickets.AsNoTracking().Select(t => t.Code).ToListAsync()).ToHashSet(StringComparer.OrdinalIgnoreCase);

        var now = DateTime.UtcNow;
        var created = new List<Ticket>(count);
        for (int i = 0; i < count; i++)
        {
            var code = GenerateCode(c => !existingCodes.Add(c));
            created.Add(new Ticket
            {
                Code = code,
                Minutes = minutes,
                AmountInr = price,
                PaymentMethod = method,
                Status = "Unused",
                CreatedAt = now
            });
        }

        db.Tickets.AddRange(created);
        await db.SaveChangesAsync();
        return new(200, null, created.Select(t => ToDto(t)).ToList());
    }

    /// <summary>Lists voucher tickets ordered newest-first, optionally filtered by status.</summary>
    public static async Task<List<TicketDto>> ListAsync(AppDb db, string? status = null)
    {
        var query = db.Tickets.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(status))
        {
            var norm = status.Trim();
            query = query.Where(t => t.Status == norm);
        }
        var tickets = await query.OrderByDescending(t => t.Id).ToListAsync();
        var stations = await db.Pcs.AsNoTracking().ToDictionaryAsync(p => p.Id, p => p.Name);
        return tickets.Select(t => ToDto(t, t.RedeemedByStationId is int sid ? stations.GetValueOrDefault(sid) : null)).ToList();
    }

    /// <summary>Voids an unused ticket by marking its status as Expired.</summary>
    public static async Task<ServiceResult<TicketDto>> VoidAsync(AppDb db, string idOrCode)
    {
        var raw = (idOrCode ?? "").Trim();
        if (raw.Length == 0) return new(400, "Ticket ID or code is required.");
        var norm = raw.ToUpperInvariant();
        Ticket? ticket = int.TryParse(raw, out var id)
            ? await db.Tickets.FirstOrDefaultAsync(t => t.Id == id || t.Code == norm)
            : await db.Tickets.FirstOrDefaultAsync(t => t.Code == norm);

        if (ticket == null) return new(404, "Ticket not found.");
        if (ticket.Status == "Redeemed") return new(409, "Cannot void a ticket that has already been redeemed.");

        if (ticket.Status == "Unused")
        {
            ticket.Status = "Expired";
            ticket.VoidedAt = DateTime.UtcNow;
            await db.SaveChangesAsync();
        }
        var stationName = ticket.RedeemedByStationId is int sid
            ? (await db.Pcs.AsNoTracking().FirstOrDefaultAsync(p => p.Id == sid))?.Name
            : null;
        return new(200, null, ToDto(ticket, stationName));
    }

    /// <summary>
    /// Atomically redeems an Unused voucher ticket, unlocks the station via SignalR, and starts a Fixed prepaid session.
    /// Protects against concurrent or repeated redemption via conditional database update.
    /// </summary>
    public static async Task<ServiceResult<RedeemResult>> RedeemAsync(
        AppDb db,
        Billing billing,
        IHubContext<CafeHub> hub,
        string? code,
        string? pcName,
        int? stationId = null)
    {
        var normCode = (code ?? "").Trim().ToUpperInvariant();
        if (normCode.Length == 0) return new(400, "Ticket code is required.");

        Pc? pc = null;
        string resolvedPcName;
        int? resolvedStationId;

        if (stationId != null)
        {
            pc = await db.Pcs.AsNoTracking().FirstOrDefaultAsync(p => p.Id == stationId.Value);
            if (pc == null) return new(404, "Station not found.");
            resolvedPcName = pc.Name;
            resolvedStationId = pc.Id;
        }
        else if (!string.IsNullOrWhiteSpace(pcName))
        {
            resolvedPcName = pcName.Trim();
            pc = await db.Pcs.AsNoTracking().FirstOrDefaultAsync(p => p.Name == resolvedPcName);
            resolvedStationId = pc?.Id;
        }
        else
        {
            return new(400, "Station name or ID is required.");
        }

        var ticket = await db.Tickets.AsNoTracking().FirstOrDefaultAsync(t => t.Code == normCode);
        if (ticket == null) return new(404, "Ticket not found.");
        if (ticket.Status == "Redeemed") return new(409, "Ticket has already been redeemed.");
        if (ticket.Status == "Expired") return new(409, "Ticket has expired or been voided.");
        if (ticket.Status != "Unused") return new(409, "Ticket cannot be redeemed.");

        if (await db.Sessions.AsNoTracking().AnyAsync(s => s.EndedAt == null && s.PcName == resolvedPcName))
            return new(409, "PC is already in use.");

        var now = DateTime.UtcNow;
        var affected = await db.Tickets
            .Where(t => t.Id == ticket.Id && t.Status == "Unused" && !db.Sessions.Any(s => s.EndedAt == null && s.PcName == resolvedPcName))
            .ExecuteUpdateAsync(u => u
                .SetProperty(t => t.Status, "Redeemed")
                .SetProperty(t => t.RedeemedAt, now)
                .SetProperty(t => t.RedeemedByStationId, resolvedStationId));

        if (affected == 0)
        {
            if (await db.Sessions.AsNoTracking().AnyAsync(s => s.EndedAt == null && s.PcName == resolvedPcName))
                return new(409, "PC is already in use.");
            return new(409, "Ticket has already been redeemed.");
        }

        // Keep any tracked Ticket instance in the same DbContext synchronized with the atomic update.
        var tracked = db.ChangeTracker.Entries<Ticket>().FirstOrDefault(e => e.Entity.Id == ticket.Id);
        if (tracked != null) await tracked.ReloadAsync();

        var session = new Session
        {
            Token = Convert.ToHexString(RandomNumberGenerator.GetBytes(16)),
            PcName = resolvedPcName,
            UserId = null,
            Customer = $"Ticket {ticket.Code}",
            Tier = "WalkIn",
            Mode = "Fixed",
            StartedAt = now,
            PurchasedMinutes = ticket.Minutes,
            Amount = ticket.AmountInr
        };

        db.Sessions.Add(session);
        try
        {
            await db.SaveChangesAsync();
        }
        catch
        {
            await db.Tickets
                .Where(t => t.Id == ticket.Id && t.Status == "Redeemed")
                .ExecuteUpdateAsync(u => u
                    .SetProperty(t => t.Status, "Unused")
                    .SetProperty(t => t.RedeemedAt, (DateTime?)null)
                    .SetProperty(t => t.RedeemedByStationId, (int?)null));
            if (tracked != null) await tracked.ReloadAsync();
            throw;
        }

        await hub.Clients.Group(resolvedPcName).SendAsync("StartSession", new
        {
            token = session.Token,
            mode = session.Mode,
            customer = session.Customer,
            tier = session.Tier,
            startedAt = Engine.Iso(session.StartedAt),
            purchasedMinutes = session.PurchasedMinutes
        });
        await billing.Push(db, session);
        await billing.PushDashboard(db, resolvedPcName);

        return new(200, null, new RedeemResult(
            session.Token,
            ticket.Minutes,
            session.Customer,
            ticket.Code,
            ticket.Minutes,
            ticket.AmountInr,
            resolvedStationId,
            resolvedPcName));
    }
}

/// <summary>
/// Manages PC and Console stations and counter-driven session lifecycle operations.
/// </summary>
public static class StationService
{
    public static readonly string[] Tiers = { "WalkIn", "Member", "VIP" };

    public static string? NormalizeType(string? stationType)
    {
        if (string.IsNullOrWhiteSpace(stationType)) return "PC";
        var t = stationType.Trim();
        if (string.Equals(t, "PC", StringComparison.OrdinalIgnoreCase)) return "PC";
        if (string.Equals(t, "Console", StringComparison.OrdinalIgnoreCase)) return "Console";
        return null;
    }

    public static StationDto BuildDto(
        Pc p,
        Session? s,
        Dictionary<int, User> users,
        List<PricingRule> rules,
        DateTime now)
    {
        var isOnline = p.StationType == "Console" || p.Online;
        var status = !isOnline ? "Offline" : s == null ? "Available" : s.PausedAt != null ? "Paused" : "Occupied";
        StationSessionDto? sess = null;
        if (s != null)
        {
            var u = s.UserId == null ? null : users.GetValueOrDefault(s.UserId.Value);
            var el = Engine.Elapsed(s, now);
            sess = new StationSessionDto(
                s.Customer,
                s.Tier,
                s.Mode,
                Engine.Iso(s.StartedAt),
                s.PurchasedMinutes,
                el,
                Engine.Remaining(s, u, rules, now),
                s.Mode == "Fixed" ? s.Amount : Engine.Price(rules, s.Tier, el),
                s.PausedAt != null);
        }
        var act = s != null ? Extras.GetLatestActivity(p.Name) : null;
        return new StationDto(p.Id, p.Name, p.StationType, p.IpAddress, p.MacAddress, isOnline, status, act?.app, act?.title, sess);
    }

    public static async Task<List<StationDto>> GetAllAsync(AppDb db)
    {
        var now = DateTime.UtcNow;
        var rules = await db.Rules.AsNoTracking().ToListAsync();
        var users = await db.Users.AsNoTracking().ToDictionaryAsync(u => u.Id);
        var active = await db.Sessions.AsNoTracking().Where(s => s.EndedAt == null).ToListAsync();
        var pcs = (await db.Pcs.AsNoTracking().ToListAsync()).OrderBy(p => p.Name.Length).ThenBy(p => p.Name);
        return pcs.Select(p => BuildDto(p, active.FirstOrDefault(x => x.PcName == p.Name), users, rules, now)).ToList();
    }

    public static async Task<ServiceResult<StationDto>> CreateAsync(AppDb db, Billing billing, string? name, string? stationType, string? macAddress = null)
    {
        var n = (name ?? "").Trim().Replace(' ', '-');
        if (n.Length == 0) return new(400, "Enter a name.");
        var type = NormalizeType(stationType);
        if (type == null) return new(400, "StationType must be PC or Console.");
        if (await db.Pcs.AnyAsync(p => p.Name == n)) return new(409, "That station already exists.");
        var pc = new Pc { Name = n, StationType = type, MacAddress = (macAddress ?? "").Trim() };
        db.Pcs.Add(pc);
        await db.SaveChangesAsync();
        await billing.PushDashboard(db, pc.Name);
        return new(200, null, BuildDto(pc, null, new Dictionary<int, User>(), new List<PricingRule>(), DateTime.UtcNow));
    }

    /// <summary>Sends a Wake-on-LAN UDP magic packet to a station's configured MAC address.</summary>
    public static async Task<ServiceResult<bool>> WakeOnLanAsync(AppDb db, string name)
    {
        var pc = await db.Pcs.AsNoTracking().FirstOrDefaultAsync(p => p.Name == name);
        if (pc == null) return new(404, "Station not found.");
        var clean = new string(pc.MacAddress.Where(Uri.IsHexDigit).ToArray());
        if (clean.Length != 12) return new(400, "No valid MAC address configured for Wake-on-LAN.");
        var mac = Convert.FromHexString(clean);
        var packet = new byte[6 + 16 * 6];
        Array.Fill(packet, (byte)0xFF, 0, 6);
        for (int i = 0; i < 16; i++) Buffer.BlockCopy(mac, 0, packet, 6 + i * 6, 6);
        using var udp = new UdpClient { EnableBroadcast = true };
        await udp.SendAsync(packet, packet.Length, new IPEndPoint(IPAddress.Broadcast, 9));
        return new(200, null, true);
    }

    public static async Task<ServiceResult<Session>> StartAsync(
        AppDb db,
        Billing billing,
        IHubContext<CafeHub> hub,
        string name,
        string? mode,
        int minutes,
        string? tier,
        string? customer = null)
    {
        var pc = await db.Pcs.FirstOrDefaultAsync(p => p.Name == name);
        if (pc == null || (pc.StationType != "Console" && !pc.Online))
            return new(409, "That station is offline.");
        if (await db.Sessions.AnyAsync(s => s.EndedAt == null && s.PcName == name))
            return new(409, "Station is already in use.");

        var resolvedTier = Tiers.Contains(tier) ? tier! : "WalkIn";
        var resolvedMode = mode == "Fixed" ? "Fixed" : "Open";
        if (resolvedMode == "Fixed" && minutes <= 0)
            return new(400, "Enter a duration.");

        var rules = await db.Rules.AsNoTracking().ToListAsync();
        var s = new Session
        {
            Token = Convert.ToHexString(RandomNumberGenerator.GetBytes(16)),
            PcName = name,
            Customer = string.IsNullOrWhiteSpace(customer) ? "Guest / Walk-in" : customer.Trim(),
            Tier = resolvedTier,
            Mode = resolvedMode,
            StartedAt = DateTime.UtcNow,
            PurchasedMinutes = resolvedMode == "Fixed" ? minutes : 0,
            Amount = resolvedMode == "Fixed" ? Engine.Price(rules, resolvedTier, minutes) : 0m
        };
        db.Sessions.Add(s);
        await db.SaveChangesAsync();

        await hub.Clients.Group(name).SendAsync("StartSession", new
        {
            token = s.Token,
            mode = resolvedMode,
            customer = s.Customer,
            tier = resolvedTier,
            startedAt = Engine.Iso(s.StartedAt),
            purchasedMinutes = s.PurchasedMinutes
        });
        await billing.Push(db, s);
        await billing.PushDashboard(db, name);
        return new(200, null, s);
    }

    public static async Task<ServiceResult<Session>> PauseAsync(AppDb db, Billing billing, string name)
    {
        var s = await db.Sessions.FirstOrDefaultAsync(x => x.EndedAt == null && x.PcName == name);
        if (s == null) return new(404, "No active session.");
        s.PausedAt ??= DateTime.UtcNow;
        await db.SaveChangesAsync();
        await billing.Push(db, s);
        await billing.PushDashboard(db, name);
        return new(200, null, s);
    }

    public static async Task<ServiceResult<Session>> ResumeAsync(AppDb db, Billing billing, string name)
    {
        var s = await db.Sessions.FirstOrDefaultAsync(x => x.EndedAt == null && x.PcName == name);
        if (s == null) return new(404, "No active session.");
        if (s.PausedAt != null)
        {
            s.PausedSeconds += (DateTime.UtcNow - s.PausedAt.Value).TotalSeconds;
            s.PausedAt = null;
        }
        await db.SaveChangesAsync();
        await billing.Push(db, s);
        await billing.PushDashboard(db, name);
        return new(200, null, s);
    }

    /// <summary>Extends a Fixed-mode session by additional minutes and adds their price to Amount.</summary>
    public static async Task<ServiceResult<Session>> AddTimeAsync(AppDb db, Billing billing, string name, int minutes)
    {
        if (minutes <= 0) return new(400, "Enter minutes greater than 0.");
        var s = await db.Sessions.FirstOrDefaultAsync(x => x.EndedAt == null && x.PcName == name);
        if (s == null) return new(404, "No active session.");
        if (s.Mode != "Fixed") return new(400, "Add time is only available for fixed-time sessions.");

        var rules = await db.Rules.AsNoTracking().ToListAsync();
        s.PurchasedMinutes += minutes;
        s.Amount += Engine.Price(rules, s.Tier, minutes);
        await db.SaveChangesAsync();
        await billing.Push(db, s);
        await billing.PushDashboard(db, name);
        return new(200, null, s);
    }

    public static async Task<ServiceResult<Session>> StopAsync(AppDb db, Billing billing, string name)
    {
        var s = await db.Sessions.FirstOrDefaultAsync(x => x.EndedAt == null && x.PcName == name);
        if (s == null) return new(404, "No active session.");
        await billing.End(db, s, true, "Session ended by staff.");
        await billing.PushDashboard(db, name);
        return new(200, null, s);
    }

    public static async Task<ServiceResult<StationDto>> GetByNameAsync(AppDb db, string? name)
    {
        var st = (name ?? "").Trim();
        if (st.Length == 0) return new(400, "Station name is required.");
        var pc = await db.Pcs.AsNoTracking().FirstOrDefaultAsync(p => p.Name == st);
        if (pc == null) return new(404, "Station not found.");
        var now = DateTime.UtcNow;
        var rules = await db.Rules.AsNoTracking().ToListAsync();
        var s = await db.Sessions.AsNoTracking().FirstOrDefaultAsync(x => x.EndedAt == null && x.PcName == pc.Name);
        var users = s?.UserId is int uid
            ? await db.Users.AsNoTracking().Where(u => u.Id == uid).ToDictionaryAsync(u => u.Id)
            : new Dictionary<int, User>();
        return new(200, null, BuildDto(pc, s, users, rules, now));
    }

    /// <summary>Returns online, idle stations available for self-service PC-to-PC transfer.</summary>
    public static async Task<List<object>> GetAvailablePcsAsync(AppDb db, string? exclude = null)
    {
        var busy = (await db.Sessions.AsNoTracking().Where(s => s.EndedAt == null).Select(s => s.PcName).ToListAsync())
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        var pcs = await db.Pcs.AsNoTracking()
            .Where(p => p.StationType == "PC" && p.Online)
            .ToListAsync();

        return pcs
            .Where(p => !busy.Contains(p.Name) && (string.IsNullOrWhiteSpace(exclude) || !string.Equals(p.Name, exclude.Trim(), StringComparison.OrdinalIgnoreCase)))
            .OrderBy(p => p.Name.Length)
            .ThenBy(p => p.Name)
            .Select(p => (object)new
            {
                id = p.Id,
                name = p.Name,
                stationType = p.StationType,
                ip = p.IpAddress,
                online = p.Online
            })
            .ToList();
    }

    /// <summary>
    /// Atomically moves an active session (remaining/elapsed time, balance, member/ticket state)
    /// and any open/current-session F&B orders from source PC to target station.
    /// </summary>
    public static async Task<ServiceResult<object>> TransferAsync(
        AppDb db,
        Billing billing,
        IHubContext<CafeHub> hub,
        string? fromPcName,
        string? toPcName,
        string? sessionToken = null,
        bool clientOnlyPcTarget = false)
    {
        var cleanTo = (toPcName ?? "").Trim();
        if (cleanTo.Length == 0) return new(400, "Target station is required.");

        Session? s = null;
        if (!string.IsNullOrWhiteSpace(sessionToken))
            s = await db.Sessions.FirstOrDefaultAsync(x => x.EndedAt == null && x.Token == sessionToken.Trim());

        var cleanFrom = (fromPcName ?? "").Trim();
        if (s == null && cleanFrom.Length > 0)
            s = await db.Sessions.FirstOrDefaultAsync(x => x.EndedAt == null && x.PcName == cleanFrom);

        if (s == null) return new(404, "No active session.");
        if (!string.IsNullOrWhiteSpace(cleanFrom) && !string.Equals(s.PcName, cleanFrom, StringComparison.OrdinalIgnoreCase))
            return new(409, "Session does not belong to source station.");

        var sourcePc = s.PcName;
        var to = await db.Pcs.FirstOrDefaultAsync(p => p.Name == cleanTo);
        if (to == null) return new(404, "Target station not found.");
        if (string.Equals(to.Name, sourcePc, StringComparison.OrdinalIgnoreCase))
            return new(400, "Target station must be different from current station.");
        if (clientOnlyPcTarget && to.StationType != "PC")
            return new(409, "Self-service transfer is only available to PC stations.");
        if (to.StationType != "Console" && !to.Online)
            return new(409, "Target station is offline.");
        if (await db.Sessions.AnyAsync(x => x.EndedAt == null && x.PcName == to.Name))
            return new(409, "Target station is in use.");

        await using var tx = await db.Database.BeginTransactionAsync();

        s.PcName = to.Name;

        var movedOrders = await db.Orders
            .Where(o => o.StationName == sourcePc && (o.Status == "Pending" || o.CreatedAt >= s.StartedAt))
            .ToListAsync();
        foreach (var ord in movedOrders)
        {
            ord.StationName = to.Name;
            ord.StationId = to.Id;
        }

        await db.SaveChangesAsync();
        await tx.CommitAsync();

        await hub.Clients.Group(sourcePc).SendAsync("Command", "Lock", $"Session moved to {to.Name}.");
        await hub.Clients.Group(to.Name).SendAsync("StartSession", new
        {
            token = s.Token,
            mode = s.Mode,
            customer = s.Customer,
            tier = s.Tier,
            startedAt = Engine.Iso(s.StartedAt),
            purchasedMinutes = s.PurchasedMinutes
        });
        await billing.Push(db, s);
        await billing.PushTelemetryAsync(db, s);
        foreach (var ord in movedOrders)
            await hub.Clients.Group("AdminDashboard").SendAsync("OrderUpdated", OrderService.ToDto(ord));
        await billing.PushDashboard(db, sourcePc);
        await billing.PushDashboard(db, to.Name);

        return new(200, null, new { ok = true, from = sourcePc, to = to.Name, movedOrders = movedOrders.Count });
    }
}

public sealed record OrderItemInput(int ProductId, int Qty);
public sealed record OrderLineDto(int ProductId, string Name, int Qty, decimal Price);
public sealed record OrderDto(
    int Id,
    string StationName,
    int? StationId,
    string Customer,
    string ItemsJson,
    decimal Total,
    string PaymentMethod,
    string Status,
    string Note,
    string CreatedAt,
    string? UpdatedAt);

/// <summary>
/// Manages desk QR food and beverage orders, stock reservation/restoration, wallet refunds, and SignalR notifications.
/// </summary>
public static class OrderService
{
    public static OrderDto ToDto(Order o) => new(
        o.Id,
        o.StationName,
        o.StationId,
        o.Customer,
        o.ItemsJson,
        o.Total,
        o.PaymentMethod,
        o.Status,
        o.Note,
        Engine.Iso(o.CreatedAt),
        Engine.Iso(o.UpdatedAt));

    public static async Task<List<OrderDto>> ListAsync(AppDb db, string? status = null, string? stationName = null, DateTime? since = null)
    {
        var q = db.Orders.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(status))
        {
            var s = status.Trim();
            q = q.Where(o => o.Status == s);
        }
        if (!string.IsNullOrWhiteSpace(stationName))
        {
            var st = stationName.Trim();
            q = q.Where(o => o.StationName == st);
        }
        if (since != null) q = q.Where(o => o.CreatedAt >= since.Value);
        return (await q.OrderByDescending(o => o.Id).Take(200).ToListAsync()).Select(ToDto).ToList();
    }

    public static async Task<ServiceResult<OrderDto>> PlaceOrderAsync(
        AppDb db,
        IHubContext<CafeHub> hub,
        string? stationName,
        List<OrderItemInput>? items,
        string? paymentMethod,
        User? loggedInUser = null,
        string? note = null)
    {
        var st = (stationName ?? "").Trim();
        if (st.Length == 0) return new(400, "Station name is required.");
        var pc = await db.Pcs.AsNoTracking().FirstOrDefaultAsync(p => p.Name == st);
        if (pc == null) return new(404, "Station not found.");
        if (items == null || items.Count == 0) return new(400, "Your order is empty.");

        var method = PaymentMethods.Normalize(paymentMethod);
        if (method == null) return new(400, "PaymentMethod must be Cash, UPI, or Wallet.");

        var merged = items.GroupBy(i => i.ProductId).Select(g => (id: g.Key, qty: g.Sum(x => x.Qty))).ToList();
        var lines = new List<OrderLineDto>();
        var products = new List<(Product p, int qty)>();
        decimal total = 0m;

        foreach (var it in merged)
        {
            var p = await db.Products.FindAsync(it.id);
            if (p == null || !p.Active || it.qty <= 0) return new(400, "Invalid item in order.");
            if (p.Stock < it.qty) return new(409, $"Not enough stock: {p.Name} ({p.Stock} left).");
            total += p.Price * it.qty;
            products.Add((p, it.qty));
            lines.Add(new OrderLineDto(p.Id, p.Name, it.qty, p.Price));
        }

        var activeSession = await db.Sessions.AsNoTracking().FirstOrDefaultAsync(s => s.EndedAt == null && s.PcName == pc.Name);
        User? payer = null;
        if (method == "Wallet")
        {
            if (loggedInUser == null) return new(401, "Log in to pay with your wallet.");
            payer = await db.Users.FindAsync(loggedInUser.Id);
            if (payer == null) return new(401, "Account not found.");
            if (payer.Wallet < total) return new(402, "Not enough wallet balance.");
            payer.Wallet -= total;
        }

        foreach (var (p, qty) in products) p.Stock -= qty;

        var customer = loggedInUser?.Username ?? activeSession?.Customer ?? "Guest / Walk-in";
        var order = new Order
        {
            StationName = pc.Name,
            StationId = pc.Id,
            UserId = loggedInUser?.Id,
            Customer = customer,
            ItemsJson = JsonSerializer.Serialize(lines),
            Total = total,
            PaymentMethod = method,
            Status = "Pending",
            Note = (note ?? "").Trim() is { Length: > 200 } n ? n[..200] : (note ?? "").Trim(),
            CreatedAt = DateTime.UtcNow
        };
        db.Orders.Add(order);
        await db.SaveChangesAsync();

        var dto = ToDto(order);
        await hub.Clients.Group("AdminDashboard").SendAsync("NewOrder", dto);
        await BroadcastPosItemsAsync(db, hub);
        return new(200, null, dto);
    }

    /// <summary>Broadcasts the latest active POS inventory catalog to all connected stations and dashboards.</summary>
    public static async Task BroadcastPosItemsAsync(AppDb db, IHubContext<CafeHub> hub)
    {
        var items = (await db.Products.AsNoTracking().Where(p => p.Active).ToListAsync())
            .OrderBy(p => p.Category)
            .ThenBy(p => p.Name)
            .Select(p => new
            {
                id = p.Id,
                name = p.Name,
                category = p.Category,
                price = p.Price,
                stock = p.Stock,
                active = p.Active
            })
            .ToList();
        await hub.Clients.All.SendAsync("PosItems", items);
    }

    /// <summary>Atomically transitions a Pending order to Delivered or Cancelled, restoring stock and wallet on cancel.</summary>
    public static async Task<ServiceResult<OrderDto>> UpdateStatusAsync(
        AppDb db,
        IHubContext<CafeHub> hub,
        int orderId,
        string targetStatus)
    {
        if (targetStatus != "Delivered" && targetStatus != "Cancelled")
            return new(400, "Status must be Delivered or Cancelled.");

        var existing = await db.Orders.AsNoTracking().FirstOrDefaultAsync(o => o.Id == orderId);
        if (existing == null) return new(404, "Order not found.");
        if (existing.Status != "Pending") return new(409, $"Order is already {existing.Status}.");

        var now = DateTime.UtcNow;
        var affected = await db.Orders
            .Where(o => o.Id == orderId && o.Status == "Pending")
            .ExecuteUpdateAsync(u => u
                .SetProperty(o => o.Status, targetStatus)
                .SetProperty(o => o.UpdatedAt, now));

        if (affected == 0) return new(409, "Order has already been processed.");

        var tracked = db.ChangeTracker.Entries<Order>().FirstOrDefault(e => e.Entity.Id == orderId);
        if (tracked != null) await tracked.ReloadAsync();

        if (targetStatus == "Cancelled")
        {
            var lines = JsonSerializer.Deserialize<List<OrderLineDto>>(existing.ItemsJson) ?? new List<OrderLineDto>();
            foreach (var line in lines)
            {
                var p = await db.Products.FindAsync(line.ProductId);
                if (p != null) p.Stock += line.Qty;
            }
            if (existing.PaymentMethod == "Wallet" && existing.UserId is int uid)
            {
                var u = await db.Users.FindAsync(uid);
                if (u != null) u.Wallet += existing.Total;
            }
            await db.SaveChangesAsync();
        }

        var updated = await db.Orders.AsNoTracking().FirstAsync(o => o.Id == orderId);
        var dto = ToDto(updated);
        await hub.Clients.Group("AdminDashboard").SendAsync("OrderUpdated", dto);
        if (targetStatus == "Cancelled") await BroadcastPosItemsAsync(db, hub);
        return new(200, null, dto);
    }
}

public sealed record PaymentBreakdown(decimal Cash, decimal Upi, decimal Wallet, decimal Total);
public sealed record VoidedTxnDto(string Kind, string Reference, string Customer, decimal Amount, string PaymentMethod, string At);
public sealed record ShiftSummaryDto(
    string From,
    string To,
    PaymentBreakdown TopUps,
    PaymentBreakdown TicketSales,
    PaymentBreakdown PosSales,
    PaymentBreakdown DeskOrders,
    PaymentBreakdown Totals,
    decimal CashPlusUpiTotal,
    int PendingOrdersCount,
    decimal PendingOrdersTotal,
    int VoidedCount,
    decimal VoidedTotal,
    PaymentBreakdown VoidedBreakdown,
    List<VoidedTxnDto> VoidedTransactions);

/// <summary>
/// Produces shift Cash vs. UPI audit summaries and voided transaction logs.
/// </summary>
public static class ReportService
{
    static PaymentBreakdown Breakdown<T>(IEnumerable<T> rows, Func<T, string> methodOf, Func<T, decimal> amountOf)
    {
        decimal cash = 0, upi = 0, wallet = 0;
        foreach (var r in rows)
        {
            var amt = amountOf(r);
            var m = PaymentMethods.Normalize(methodOf(r)) ?? "Cash";
            if (m == "Cash") cash += amt;
            else if (m == "UPI") upi += amt;
            else wallet += amt;
        }
        return new(cash, upi, wallet, cash + upi + wallet);
    }

    static PaymentBreakdown Sum(params PaymentBreakdown[] parts)
    {
        var cash = parts.Sum(p => p.Cash);
        var upi = parts.Sum(p => p.Upi);
        var wallet = parts.Sum(p => p.Wallet);
        return new(cash, upi, wallet, cash + upi + wallet);
    }

    public static async Task<ShiftSummaryDto> GetShiftSummaryAsync(AppDb db, DateTime? from = null, DateTime? to = null)
    {
        var f = from?.ToUniversalTime() ?? DateTime.UtcNow.Date;
        var t = to?.ToUniversalTime() ?? f.AddDays(1);

        var txns = await db.Txns.AsNoTracking().ToListAsync();
        var tickets = await db.Tickets.AsNoTracking().ToListAsync();
        var sales = await db.Sales.AsNoTracking().ToListAsync();
        var orders = await db.Orders.AsNoTracking().ToListAsync();

        var topUps = Breakdown(
            txns.Where(x => x.Type == "TopUp" && !x.Voided && x.CreatedAt >= f && x.CreatedAt <= t),
            x => x.PaymentMethod,
            x => x.Amount);

        var ticketSales = Breakdown(
            tickets.Where(x => x.Status != "Expired" && x.CreatedAt >= f && x.CreatedAt <= t),
            x => x.PaymentMethod,
            x => x.AmountInr);

        var posSales = Breakdown(
            sales.Where(x => x.CreatedAt >= f && x.CreatedAt <= t),
            x => string.IsNullOrEmpty(x.PaymentMethod) ? x.Payment : x.PaymentMethod,
            x => x.Total);

        var deskOrders = Breakdown(
            orders.Where(x => x.Status == "Delivered" && x.CreatedAt >= f && x.CreatedAt <= t),
            x => x.PaymentMethod,
            x => x.Total);

        var pending = orders.Where(x => x.Status == "Pending" && x.CreatedAt >= f && x.CreatedAt <= t).ToList();
        var totals = Sum(topUps, ticketSales, posSales, deskOrders);

        var voided = new List<VoidedTxnDto>();
        foreach (var tk in tickets.Where(x => x.Status == "Expired" && (x.VoidedAt ?? x.CreatedAt) >= f && (x.VoidedAt ?? x.CreatedAt) <= t))
            voided.Add(new("Ticket", tk.Code, "-", tk.AmountInr, tk.PaymentMethod, Engine.Iso(tk.VoidedAt ?? tk.CreatedAt)));
        foreach (var ord in orders.Where(x => x.Status == "Cancelled" && (x.UpdatedAt ?? x.CreatedAt) >= f && (x.UpdatedAt ?? x.CreatedAt) <= t))
            voided.Add(new("Order", $"#{ord.Id} ({ord.StationName})", ord.Customer, ord.Total, ord.PaymentMethod, Engine.Iso(ord.UpdatedAt ?? ord.CreatedAt)));
        foreach (var tx in txns.Where(x => x.Voided && (x.VoidedAt ?? x.CreatedAt) >= f && (x.VoidedAt ?? x.CreatedAt) <= t))
            voided.Add(new("TopUp", $"#{tx.Id}", tx.Customer, tx.Amount, tx.PaymentMethod, Engine.Iso(tx.VoidedAt ?? tx.CreatedAt)));

        var orderedVoided = voided.OrderByDescending(v => v.At).ToList();
        var voidedBreakdown = Breakdown(orderedVoided, v => v.PaymentMethod, v => v.Amount);

        return new ShiftSummaryDto(
            Engine.Iso(f),
            Engine.Iso(t),
            topUps,
            ticketSales,
            posSales,
            deskOrders,
            totals,
            totals.Cash + totals.Upi,
            pending.Count,
            pending.Sum(x => x.Total),
            orderedVoided.Count,
            voidedBreakdown.Total,
            voidedBreakdown,
            orderedVoided);
    }
}

/// <summary>
/// Handles member account registration with explicit trimmed username validation and uniqueness checks.
/// </summary>
public static class UserService
{
    public static async Task<ServiceResult<User>> RegisterAsync(
        AppDb db,
        bool allowRegistration,
        string? username,
        string? password,
        string? fullName)
    {
        if (!allowRegistration) return new(403, "Registration is disabled.");
        var trimmed = (username ?? "").Trim();
        if (trimmed.Length == 0) return new(400, "Please choose a username.");
        if (trimmed.Any(char.IsWhiteSpace)) return new(400, "Username cannot contain spaces.");
        var name = trimmed.ToLowerInvariant();
        if (name.Length < 3 || (password ?? "").Length < 4)
            return new(400, "Username min 3 chars, password min 4 chars.");
        if (await db.Users.AnyAsync(u => u.Username == name))
            return new(409, "Username already taken.");

        var user = new User
        {
            Username = name,
            FullName = (fullName ?? "").Trim(),
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(password)
        };
        db.Users.Add(user);
        try
        {
            await db.SaveChangesAsync();
        }
        catch (DbUpdateException)
        {
            return new(409, "Username already taken.");
        }
        return new(200, null, user);
    }
}

public sealed record HealthStatusDto(
    bool Ok,
    string Service,
    string Db,
    long UptimeSec,
    int OnlineStations,
    int ActiveSessions);

/// <summary>Computes service health metrics against the SQLite WAL database.</summary>
public static class HealthService
{
    public static async Task<HealthStatusDto> GetStatusAsync(AppDb db, DateTime startedUtc, CancellationToken ct = default)
    {
        var onlineStations = await db.Pcs.AsNoTracking().CountAsync(p => p.Online || p.StationType == "Console", ct);
        var activeSessions = await db.Sessions.AsNoTracking().CountAsync(s => s.EndedAt == null, ct);
        var uptimeSec = Math.Max(0L, (long)(DateTime.UtcNow - startedUtc).TotalSeconds);
        return new HealthStatusDto(true, "TopG.Server", "sqlite-wal", uptimeSec, onlineStations, activeSessions);
    }
}

public sealed record BackupInfo(string FileName, long SizeBytes, string CreatedAt);

/// <summary>
/// Takes automated daily SQLite VACUUM INTO hot backups into backups/ and retains the most recent snapshots.
/// </summary>
public sealed class BackupService : BackgroundService
{
    readonly IServiceScopeFactory _sf;
    readonly string _backupDir;
    readonly int _retainCount;
    readonly SemaphoreSlim _lock = new(1, 1);

    public BackupService(IServiceScopeFactory sf)
        : this(sf, Path.Combine(AppContext.BaseDirectory, "backups"), 14)
    {
    }

    public BackupService(IServiceScopeFactory sf, string backupDirectory, int retainCount = 14)
    {
        _sf = sf;
        _backupDir = backupDirectory;
        _retainCount = Math.Max(1, retainCount);
    }

    public async Task<BackupInfo> CreateBackupAsync(CancellationToken ct = default)
    {
        using var scope = _sf.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDb>();
        return await CreateBackupAsync(db, ct);
    }

    public async Task<BackupInfo> CreateBackupAsync(AppDb db, CancellationToken ct = default)
    {
        await _lock.WaitAsync(ct);
        try
        {
            Directory.CreateDirectory(_backupDir);
            var stamp = DateTime.UtcNow.ToString("yyyyMMdd-HHmmss-fff");
            var dest = Path.Combine(_backupDir, $"topg-backup-{stamp}.db");
            for (int n = 1; File.Exists(dest); n++)
                dest = Path.Combine(_backupDir, $"topg-backup-{stamp}-{n}.db");

            var sql = "VACUUM INTO '" + dest.Replace("'", "''") + "';";
            await db.Database.ExecuteSqlRawAsync(sql, ct);

            PruneOldBackups();

            var fi = new FileInfo(dest);
            return new BackupInfo(fi.Name, fi.Length, Engine.Iso(fi.LastWriteTimeUtc));
        }
        finally
        {
            _lock.Release();
        }
    }

    public List<BackupInfo> ListBackups()
    {
        if (!Directory.Exists(_backupDir))
            return new List<BackupInfo>();

        return new DirectoryInfo(_backupDir)
            .GetFiles("*.db")
            .OrderByDescending(f => f.LastWriteTimeUtc)
            .ThenByDescending(f => f.Name, StringComparer.Ordinal)
            .Select(f => new BackupInfo(f.Name, f.Length, Engine.Iso(f.LastWriteTimeUtc)))
            .ToList();
    }

    void PruneOldBackups()
    {
        if (!Directory.Exists(_backupDir)) return;
        var files = new DirectoryInfo(_backupDir)
            .GetFiles("*.db")
            .OrderByDescending(f => f.LastWriteTimeUtc)
            .ThenByDescending(f => f.Name, StringComparer.Ordinal)
            .Skip(_retainCount)
            .ToList();
        foreach (var f in files)
        {
            try { f.Delete(); }
            catch (Exception ex) { Console.Error.WriteLine($"Backup prune failed ({f.Name}): {ex.Message}"); }
        }
    }

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        try { await Task.Delay(TimeSpan.FromMinutes(1), ct); }
        catch (OperationCanceledException) { return; }

        while (!ct.IsCancellationRequested)
        {
            try
            {
                var latest = ListBackups().FirstOrDefault();
                var needsBackup = latest == null ||
                    !DateTime.TryParse(latest.CreatedAt, null, System.Globalization.DateTimeStyles.RoundtripKind, out var lastUtc) ||
                    (DateTime.UtcNow - lastUtc) >= TimeSpan.FromHours(23);
                if (needsBackup)
                    await CreateBackupAsync(ct);
            }
            catch (OperationCanceledException) { break; }
            catch (Exception ex) { Console.Error.WriteLine("BackupService: " + ex.Message); }

            try { await Task.Delay(TimeSpan.FromHours(24), ct); }
            catch (OperationCanceledException) { break; }
        }
    }
}
