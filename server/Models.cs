using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
namespace TopG.Server;

public static class Security
{
    /// <summary>Compares two secret strings in constant time using SHA-256 digests so key length is not leaked.</summary>
    public static bool ConstantTimeEquals(string? provided, string? expected)
    {
        if (string.IsNullOrEmpty(provided) || string.IsNullOrEmpty(expected))
            return false;
        Span<byte> a = stackalloc byte[32];
        Span<byte> b = stackalloc byte[32];
        SHA256.HashData(Encoding.UTF8.GetBytes(provided), a);
        SHA256.HashData(Encoding.UTF8.GetBytes(expected), b);
        return CryptographicOperations.FixedTimeEquals(a, b);
    }

    /// <summary>Applies TOPG_ADMIN_KEY and TOPG_CLIENT_KEY environment variable overrides onto CafeOptions.</summary>
    public static void ApplyEnvOverrides(CafeOptions opts)
    {
        var admin = Environment.GetEnvironmentVariable("TOPG_ADMIN_KEY");
        if (!string.IsNullOrWhiteSpace(admin)) opts.AdminKey = admin.Trim();
        var client = Environment.GetEnvironmentVariable("TOPG_CLIENT_KEY");
        if (!string.IsNullOrWhiteSpace(client)) opts.ClientKey = client.Trim();
    }

    /// <summary>Returns true if either AdminKey or ClientKey is empty or still uses a default CHANGE-ME-* placeholder.</summary>
    public static bool HasDefaultKeys(CafeOptions opts) =>
        string.IsNullOrWhiteSpace(opts.AdminKey) ||
        string.IsNullOrWhiteSpace(opts.ClientKey) ||
        opts.AdminKey.StartsWith("CHANGE-ME-", StringComparison.OrdinalIgnoreCase) ||
        opts.ClientKey.StartsWith("CHANGE-ME-", StringComparison.OrdinalIgnoreCase);

    public static string GetClientIp(HttpContext ctx)
    {
        var addr = ctx.Connection.RemoteIpAddress;
        if (addr == null) return "?";
        var ip = (addr.IsIPv4MappedToIPv6 ? addr.MapToIPv4() : addr).ToString();
        return ip == "::1" ? "127.0.0.1" : ip;
    }
}

/// <summary>Tracks rapid failed attempts per scope and client IP and throttles once the threshold is reached.</summary>
public sealed class IpFailureLimiter
{
    readonly ConcurrentDictionary<string, (int Count, DateTime ResetUtc)> _entries = new();
    readonly int _maxFailures;
    readonly TimeSpan _window;

    public IpFailureLimiter(int maxFailures = 10, TimeSpan? window = null)
    {
        _maxFailures = maxFailures;
        _window = window ?? TimeSpan.FromMinutes(1);
    }

    public bool IsThrottled(string scope, HttpContext ctx) => IsThrottled(scope, Security.GetClientIp(ctx));

    public bool IsThrottled(string scope, string ip)
    {
        var key = $"{scope}:{ip}";
        return _entries.TryGetValue(key, out var e) && e.ResetUtc > DateTime.UtcNow && e.Count >= _maxFailures;
    }

    public void RecordFailure(string scope, HttpContext ctx) => RecordFailure(scope, Security.GetClientIp(ctx));

    public void RecordFailure(string scope, string ip)
    {
        var now = DateTime.UtcNow;
        if (_entries.Count > 4096)
        {
            foreach (var kv in _entries)
                if (kv.Value.ResetUtc <= now) _entries.TryRemove(kv.Key, out _);
        }
        var key = $"{scope}:{ip}";
        _entries.AddOrUpdate(
            key,
            _ => (1, now + _window),
            (_, prev) => prev.ResetUtc <= now ? (1, now + _window) : (prev.Count + 1, prev.ResetUtc));
    }
}

public class CafeOptions
{
    public string AdminKey { get; set; } = "";
    public string ClientKey { get; set; } = "";
    public bool AllowRegistration { get; set; } = true;
    public string GoogleClientId { get; set; } = "";   // optional: enables Google sign-in on the member portal
}

public class User
{
    public int Id { get; set; }
    public string Username { get; set; } = "";
    public string PasswordHash { get; set; } = "";
    public string FullName { get; set; } = "";
    public string Email { get; set; } = "";
    public string Tier { get; set; } = "Member";      // Member | VIP
    public decimal Wallet { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class Pc
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
    public string StationType { get; set; } = "PC";       // PC | Console
    public string IpAddress { get; set; } = "";
    public string MacAddress { get; set; } = "";
    public bool Online { get; set; }
    public DateTime LastSeen { get; set; }
}

public class Ticket
{
    public int Id { get; set; }
    public string Code { get; set; } = "";
    public int Minutes { get; set; }
    public decimal AmountInr { get; set; }
    public string PaymentMethod { get; set; } = "Cash"; // Cash | UPI | Wallet
    public string Status { get; set; } = "Unused";        // Unused | Redeemed | Expired
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? RedeemedAt { get; set; }
    public DateTime? VoidedAt { get; set; }
    public int? RedeemedByStationId { get; set; }
}

public class PricingRule
{
    public int Id { get; set; }
    public string Tier { get; set; } = "WalkIn";
    public int Minutes { get; set; }
    public decimal Price { get; set; }
}

public class Session
{
    public int Id { get; set; }
    public string Token { get; set; } = "";
    public string PcName { get; set; } = "";
    public int? UserId { get; set; }
    public string Customer { get; set; } = "Guest / Walk-in";
    public string Tier { get; set; } = "WalkIn";
    public string Mode { get; set; } = "Open";
    public DateTime StartedAt { get; set; }
    public DateTime? EndedAt { get; set; }
    public DateTime? PausedAt { get; set; }
    public double PausedSeconds { get; set; }
    public int PurchasedMinutes { get; set; }
    public decimal Amount { get; set; }
}

public class Txn
{
    public int Id { get; set; }
    public string Type { get; set; } = "TopUp";
    public string Customer { get; set; } = "";
    public decimal Amount { get; set; }
    public string PaymentMethod { get; set; } = "Cash"; // Cash | UPI | Wallet
    public bool Voided { get; set; }
    public DateTime? VoidedAt { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class Product
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
    public string Category { get; set; } = "";
    public decimal Price { get; set; }
    public int Stock { get; set; }
    public int ReorderLevel { get; set; }
    public bool Active { get; set; } = true;
}

public class Supplier
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
    public string Phone { get; set; } = "";
}

public class StockIn
{
    public int Id { get; set; }
    public int ProductId { get; set; }
    public int Qty { get; set; }
    public decimal UnitCost { get; set; }
    public int? SupplierId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class Sale
{
    public int Id { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public string Customer { get; set; } = "Walk-in";
    public string Payment { get; set; } = "Cash";     // Cash | UPI | Wallet
    public string PaymentMethod { get; set; } = "Cash"; // Cash | UPI | Wallet
    public decimal Total { get; set; }
    public string ItemsJson { get; set; } = "[]";
}

public class Order
{
    public int Id { get; set; }
    public string StationName { get; set; } = "";
    public int? StationId { get; set; }
    public int? UserId { get; set; }
    public string Customer { get; set; } = "Guest / Walk-in";
    public string ItemsJson { get; set; } = "[]";
    public decimal Total { get; set; }
    public string PaymentMethod { get; set; } = "Cash"; // Cash | UPI | Wallet
    public string Status { get; set; } = "Pending";     // Pending | Delivered | Cancelled
    public string Note { get; set; } = "";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? UpdatedAt { get; set; }
}

public class ChatMsg
{
    public int Id { get; set; }
    public string PcName { get; set; } = "";
    public bool FromStaff { get; set; }
    public string Text { get; set; } = "";
    public DateTime At { get; set; } = DateTime.UtcNow;
}

public class ActivityLog
{
    public int Id { get; set; }
    public string PcName { get; set; } = "";
    public string Customer { get; set; } = "";
    public string App { get; set; } = "";
    public string Title { get; set; } = "";
    public DateTime At { get; set; } = DateTime.UtcNow;
}

public class AppDb : DbContext
{
    public AppDb(DbContextOptions<AppDb> o) : base(o) { }
    public DbSet<User> Users => Set<User>();
    public DbSet<Pc> Pcs => Set<Pc>();
    public DbSet<PricingRule> Rules => Set<PricingRule>();
    public DbSet<Session> Sessions => Set<Session>();
    public DbSet<Txn> Txns => Set<Txn>();
    public DbSet<Product> Products => Set<Product>();
    public DbSet<Supplier> Suppliers => Set<Supplier>();
    public DbSet<StockIn> StockIns => Set<StockIn>();
    public DbSet<Sale> Sales => Set<Sale>();
    public DbSet<ChatMsg> Chats => Set<ChatMsg>();
    public DbSet<ActivityLog> Activities => Set<ActivityLog>();
    public DbSet<Ticket> Tickets => Set<Ticket>();
    public DbSet<Order> Orders => Set<Order>();
    protected override void OnModelCreating(ModelBuilder b)
    {
        b.Entity<User>().HasIndex(u => u.Username).IsUnique();
        b.Entity<Pc>().HasIndex(p => p.Name).IsUnique();
        b.Entity<Session>().HasIndex(s => s.Token);
        b.Entity<ActivityLog>().HasIndex(a => a.PcName);
        b.Entity<Ticket>().HasIndex(t => t.Code).IsUnique();
        b.Entity<Order>().HasIndex(o => o.Status);
        b.Entity<Order>().HasIndex(o => o.StationName);
    }
}

