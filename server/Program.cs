using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using TopG.Server;

var app = Program.BuildApp(args);
await app.RunAsync();

public partial class Program
{
    public static WebApplication BuildApp(
        string[] args,
        string? dbPathOverride = null,
        string? backupDirOverride = null,
        bool enableHostedServices = true)
    {
        var builder = WebApplication.CreateBuilder(args);
        builder.Host.UseWindowsService();

        var opts = builder.Configuration.GetSection("Cafe").Get<CafeOptions>() ?? new CafeOptions();
        Security.ApplyEnvOverrides(opts);
        if (Security.HasDefaultKeys(opts))
            Console.Error.WriteLine("[SECURITY WARNING] Default CHANGE-ME-* AdminKey or ClientKey is active. Set TOPG_ADMIN_KEY / TOPG_CLIENT_KEY or update appsettings.json before production use.");

        builder.Services.AddSingleton(opts);
        var dbPath = dbPathOverride ?? Path.Combine(AppContext.BaseDirectory, "topg.db");
        builder.Services.AddDbContext<AppDb>(o => o.UseSqlite($"Data Source={dbPath}"));
        builder.Services.AddSignalR();
        builder.Services.AddSingleton<Billing>();

        var backupDir = backupDirOverride ?? Path.Combine(AppContext.BaseDirectory, "backups");
        builder.Services.AddSingleton(sp => new BackupService(sp.GetRequiredService<IServiceScopeFactory>(), backupDir));
        if (enableHostedServices)
        {
            builder.Services.AddHostedService<BillingService>();
            builder.Services.AddHostedService<DiscoveryService>();
            builder.Services.AddHostedService(sp => sp.GetRequiredService<BackupService>());
        }

        var limiter = new IpFailureLimiter();
        builder.Services.AddSingleton(limiter);

        var app = builder.Build();
        var startedUtc = DateTime.UtcNow;

        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDb>();
            Schema.Upgrade(db);
            if (!db.Rules.Any())
            {
                db.Rules.AddRange(
                    Engine.Rule("WalkIn", 30, 12.5m), Engine.Rule("WalkIn", 60, 25m),
                    Engine.Rule("Member", 30, 10m), Engine.Rule("Member", 60, 20m),
                    Engine.Rule("VIP", 30, 5m), Engine.Rule("VIP", 60, 10m));
                db.SaveChanges();
            }
        }

        static void SetSecurityHeaders(HttpResponse res)
        {
            res.Headers["X-Content-Type-Options"] = "nosniff";
            res.Headers["X-Frame-Options"] = "SAMEORIGIN";
            res.Headers["Referrer-Policy"] = "no-referrer";
        }

        app.UseExceptionHandler(errApp => errApp.Run(async ctx =>
        {
            var feat = ctx.Features.Get<IExceptionHandlerFeature>();
            if (feat?.Error != null) Console.Error.WriteLine(feat.Error);
            if (ctx.Response.HasStarted) return;
            SetSecurityHeaders(ctx.Response);
            ctx.Response.StatusCode = StatusCodes.Status500InternalServerError;
            var acceptsJson = ctx.Request.Path.StartsWithSegments("/api") ||
                ctx.Request.Headers.Accept.Any(a => a?.Contains("application/json", StringComparison.OrdinalIgnoreCase) == true);
            if (acceptsJson)
                await ctx.Response.WriteAsJsonAsync(new { error = "Internal server error." });
            else
            {
                ctx.Response.ContentType = "text/plain; charset=utf-8";
                await ctx.Response.WriteAsync("Internal server error.");
            }
        }));

        app.Use(async (ctx, next) =>
        {
            SetSecurityHeaders(ctx.Response);
            await next();
        });

        app.UseDefaultFiles();
        app.UseStaticFiles();
        app.MapHub<CafeHub>("/hub");

        IResult Err(int code, string msg) => Results.Text(msg, "text/plain", Encoding.UTF8, code);
        IResult FromService<T>(ServiceResult<T> res) => res.Ok ? Results.Ok(res.Data) : Err(res.StatusCode, res.Error ?? "Error");
        bool ClientOk(HttpRequest r) => Security.ConstantTimeEquals(r.Headers["X-Client-Key"], opts.ClientKey);
        bool AdminOk(HttpRequest r) => Security.ConstantTimeEquals(r.Headers["X-Admin-Key"], opts.AdminKey);
        string Tok() => Convert.ToHexString(RandomNumberGenerator.GetBytes(16));
        string Norm(string? s) => (s ?? "").Trim().ToLowerInvariant();
        string[] Tiers = { "WalkIn", "Member", "VIP" };

        app.MapGet("/health", async (AppDb db, CancellationToken ct) =>
            Results.Ok(await HealthService.GetStatusAsync(db, startedUtc, ct)));

        // ================= Client API =================
        app.MapPost("/api/register", async (HttpRequest r, AppDb db, Creds c) =>
        {
            if (!ClientOk(r)) return Results.Unauthorized();
            var res = await UserService.RegisterAsync(db, opts.AllowRegistration, c.Username, c.Password, c.FullName);
            return res.Ok ? Results.Ok() : Err(res.StatusCode, res.Error ?? "Registration failed.");
        });

        app.MapPost("/api/change-password", async (HttpRequest r, AppDb db, PwReq q) =>
        {
            if (!ClientOk(r)) return Results.Unauthorized();
            var name = Norm(q.Username);
            var u = await db.Users.FirstOrDefaultAsync(x => x.Username == name);
            if (u == null || !BCrypt.Net.BCrypt.Verify(q.OldPassword ?? "", u.PasswordHash)) return Err(401, "Wrong username or password.");
            if ((q.NewPassword ?? "").Length < 4) return Err(400, "New password min 4 chars.");
            u.PasswordHash = BCrypt.Net.BCrypt.HashPassword(q.NewPassword);
            await db.SaveChangesAsync();
            return Results.Ok();
        });

        app.MapPost("/api/session/start", async (HttpContext ctx, AppDb db, StartReq q) =>
        {
            if (limiter.IsThrottled("session-start", ctx))
                return Err(429, "Too many failed attempts. Try again in a minute.");
            if (!ClientOk(ctx.Request))
            {
                limiter.RecordFailure("session-start", ctx);
                return Results.Unauthorized();
            }
            var name = Norm(q.Username);
            var u = await db.Users.FirstOrDefaultAsync(x => x.Username == name);
            if (u == null || !BCrypt.Net.BCrypt.Verify(q.Password ?? "", u.PasswordHash))
            {
                limiter.RecordFailure("session-start", ctx);
                return Err(401, "Wrong username or password.");
            }
            var rules = await db.Rules.ToListAsync();
            var aff = Engine.Affordable(rules, u.Tier, u.Wallet);
            if (aff <= 0) return Err(402, "No balance left. Please top up at the counter.");
            if (await db.Sessions.AnyAsync(s => s.EndedAt == null && (s.UserId == u.Id || s.PcName == q.PcName)))
                return Err(409, "Account or PC is already in use.");
            var s = new Session { Token = Tok(), PcName = q.PcName ?? "", UserId = u.Id, Customer = u.Username, Tier = u.Tier, Mode = "Wallet", StartedAt = DateTime.UtcNow };
            db.Sessions.Add(s);
            await db.SaveChangesAsync();
            return Results.Ok(new
            {
                token = s.Token,
                balanceMinutes = (double)aff,
                username = u.Username,
                walletBalance = u.Wallet,
                tier = u.Tier,
                startedAt = Engine.Iso(s.StartedAt)
            });
        });

        app.MapPost("/api/session/end", async (HttpRequest r, AppDb db, Billing b, EndReq q) =>
        {
            if (!ClientOk(r)) return Results.Unauthorized();
            var s = await db.Sessions.FirstOrDefaultAsync(x => x.Token == q.Token && x.EndedAt == null);
            if (s != null)
            {
                await b.End(db, s, false);
                await b.PushDashboard(db, s.PcName);
            }
            return Results.Ok(new { amount = s?.Amount ?? 0m });
        });

        app.MapPost("/api/client/redeem-ticket", async (HttpContext ctx, AppDb db, Billing b, IHubContext<CafeHub> hub, RedeemTicketReq q) =>
        {
            if (limiter.IsThrottled("redeem-ticket", ctx))
                return Err(429, "Too many failed ticket attempts. Try again in a minute.");
            if (!ClientOk(ctx.Request))
            {
                limiter.RecordFailure("redeem-ticket", ctx);
                return Results.Unauthorized();
            }
            var res = await TicketService.RedeemAsync(db, b, hub, q.Code, q.PcName, q.StationId);
            if (!res.Ok) limiter.RecordFailure("redeem-ticket", ctx);
            return FromService(res);
        });

        app.MapGet("/api/stations/available", async (HttpRequest r, AppDb db, string? exclude) =>
        {
            if (!ClientOk(r) && !AdminOk(r)) return Results.Unauthorized();
            return Results.Ok(await StationService.GetAvailablePcsAsync(db, exclude));
        });

        app.MapPost("/api/sessions/transfer", async (HttpRequest r, AppDb db, Billing b, IHubContext<CafeHub> hub, ClientTransferReq q) =>
        {
            var isAdmin = AdminOk(r);
            if (!ClientOk(r) && !isAdmin) return Results.Unauthorized();
            return FromService(await StationService.TransferAsync(db, b, hub, q.FromPc, q.ToPc, q.Token, clientOnlyPcTarget: !isAdmin));
        });

        // ================= Admin API =================
        var admin = app.MapGroup("/api/admin").AddEndpointFilter(async (ctx, next) =>
        {
            if (limiter.IsThrottled("admin", ctx.HttpContext))
                return Err(429, "Too many unauthorized attempts. Try again in a minute.");
            if (!AdminOk(ctx.HttpContext.Request))
            {
                limiter.RecordFailure("admin", ctx.HttpContext);
                return Results.Unauthorized();
            }
            return await next(ctx);
        });

        admin.MapPost("/backup", async (BackupService backups, CancellationToken ct) =>
            Results.Ok(await backups.CreateBackupAsync(ct)));

        admin.MapGet("/backups", (BackupService backups) =>
            Results.Ok(backups.ListBackups()));

        admin.MapGet("/pcs", async (AppDb db) => await StationService.GetAllAsync(db));

        admin.MapPost("/pcs", async (AppDb db, Billing b, NameReq q) =>
            FromService(await StationService.CreateAsync(db, b, q.Name, q.StationType, q.MacAddress)));

        admin.MapPost("/pcs/{name}/mac", async (string name, AppDb db, Billing b, MacReq q) =>
        {
            var pc = await db.Pcs.FirstOrDefaultAsync(p => p.Name == name);
            if (pc == null) return Err(404, "Station not found.");
            pc.MacAddress = (q.MacAddress ?? "").Trim();
            await db.SaveChangesAsync();
            await b.PushDashboard(db, name);
            return Results.Ok();
        });

        admin.MapDelete("/pcs/{name}", async (string name, AppDb db) =>
        {
            if (await db.Sessions.AnyAsync(s => s.EndedAt == null && s.PcName == name)) return Err(409, "PC is in use.");
            var p = await db.Pcs.FirstOrDefaultAsync(x => x.Name == name);
            if (p != null) { db.Pcs.Remove(p); await db.SaveChangesAsync(); }
            return Results.Ok();
        });

        admin.MapPost("/pcs/{name}/start", async (string name, AppDb db, Billing b, IHubContext<CafeHub> hub, GuestStart q) =>
        {
            var res = await StationService.StartAsync(db, b, hub, name, q.Mode, q.Minutes, q.Tier, q.Customer);
            return res.Ok ? Results.Ok() : Err(res.StatusCode, res.Error ?? "Error");
        });

        admin.MapPost("/pcs/{name}/pause", async (string name, AppDb db, Billing b) =>
        {
            var res = await StationService.PauseAsync(db, b, name);
            return res.Ok ? Results.Ok() : Err(res.StatusCode, res.Error ?? "Error");
        });

        admin.MapPost("/pcs/{name}/resume", async (string name, AppDb db, Billing b) =>
        {
            var res = await StationService.ResumeAsync(db, b, name);
            return res.Ok ? Results.Ok() : Err(res.StatusCode, res.Error ?? "Error");
        });

        admin.MapPost("/pcs/{name}/add-time", async (string name, AppDb db, Billing b, AddTimeReq q) =>
        {
            var res = await StationService.AddTimeAsync(db, b, name, q.Minutes);
            return res.Ok ? Results.Ok(new { purchasedMinutes = res.Data!.PurchasedMinutes, amount = res.Data!.Amount }) : Err(res.StatusCode, res.Error ?? "Error");
        });

        admin.MapPost("/pcs/{name}/stop", async (string name, AppDb db, Billing b) =>
        {
            var res = await StationService.StopAsync(db, b, name);
            return res.Ok ? Results.Ok(new { amount = res.Data!.Amount }) : Err(res.StatusCode, res.Error ?? "Error");
        });

        admin.MapPost("/pcs/{name}/transfer", async (string name, AppDb db, Billing b, IHubContext<CafeHub> hub, TransferReq q) =>
            FromService(await StationService.TransferAsync(db, b, hub, name, q.To)));

        admin.MapPost("/pcs/{name}/command", async (string name, AppDb db, Billing b, IHubContext<CafeHub> hub, CmdReq q) =>
        {
            if (q.Command == "Wake") return FromService(await StationService.WakeOnLanAsync(db, name));
            var allowed = new[] { "Lock", "Shutdown", "Restart", "Message" };
            if (!allowed.Contains(q.Command)) return Err(400, "Unknown command.");
            if (q.Command != "Message")
                foreach (var s in await db.Sessions.Where(s => s.EndedAt == null && s.PcName == name).ToListAsync())
                    await b.End(db, s, false);
            await hub.Clients.Group(name).SendAsync("Command", q.Command, q.Text ?? "");
            await b.PushDashboard(db, name);
            return Results.Ok();
        });

        admin.MapGet("/tickets", async (AppDb db, string? status) => await TicketService.ListAsync(db, status));

        admin.MapPost("/tickets", async (AppDb db, TicketGenReq q) =>
        {
            var res = await TicketService.GenerateAsync(db, q.Minutes, q.AmountInr, q.Count ?? 1, q.PaymentMethod);
            return res.Ok ? Results.Ok(new { tickets = res.Data }) : Err(res.StatusCode, res.Error ?? "Error");
        });

        admin.MapPost("/tickets/{idOrCode}/void", async (string idOrCode, AppDb db) =>
            FromService(await TicketService.VoidAsync(db, idOrCode)));

        admin.MapGet("/orders", async (AppDb db, string? status) => await OrderService.ListAsync(db, status));

        admin.MapPost("/orders", async (AppDb db, IHubContext<CafeHub> hub, AdminOrderReq q) =>
            FromService(await OrderService.PlaceOrderAsync(db, hub, q.StationName, q.Items, q.PaymentMethod, note: q.Note)));

        admin.MapPost("/orders/{id:int}/deliver", async (int id, AppDb db, IHubContext<CafeHub> hub) =>
            FromService(await OrderService.UpdateStatusAsync(db, hub, id, "Delivered")));

        admin.MapPost("/orders/{id:int}/cancel", async (int id, AppDb db, IHubContext<CafeHub> hub) =>
            FromService(await OrderService.UpdateStatusAsync(db, hub, id, "Cancelled")));

        admin.MapGet("/reports/shift-summary", async (AppDb db, string? from, string? to) =>
        {
            DateTime? f = DateTime.TryParse(from, out var a) ? a : null;
            DateTime? t = DateTime.TryParse(to, out var b) ? b : null;
            return await ReportService.GetShiftSummaryAsync(db, f, t);
        });

        admin.MapGet("/pricing", async (AppDb db) =>
            (await db.Rules.ToListAsync()).OrderBy(r => r.Tier).ThenBy(r => r.Minutes).Select(r => new { r.Id, r.Tier, r.Minutes, r.Price }).ToList());

        admin.MapPost("/pricing", async (AppDb db, RuleReq q) =>
        {
            if (!Tiers.Contains(q.Tier) || q.Minutes <= 0 || q.Price < 0) return Err(400, "Check tier, duration, and price.");
            var r = await db.Rules.FirstOrDefaultAsync(x => x.Tier == q.Tier && x.Minutes == q.Minutes);
            if (r == null) db.Rules.Add(new PricingRule { Tier = q.Tier!, Minutes = q.Minutes, Price = q.Price }); else r.Price = q.Price;
            await db.SaveChangesAsync();
            return Results.Ok();
        });

        admin.MapDelete("/pricing/{id:int}", async (int id, AppDb db) =>
        {
            var r = await db.Rules.FindAsync(id);
            if (r != null) { db.Rules.Remove(r); await db.SaveChangesAsync(); }
            return Results.Ok();
        });

        admin.MapGet("/billings", async (AppDb db, string? from, string? to) =>
        {
            var f = DateTime.TryParse(from, out var a) ? a.ToUniversalTime() : DateTime.UtcNow.AddDays(-30);
            var t = DateTime.TryParse(to, out var b2) ? b2.ToUniversalTime() : DateTime.UtcNow.AddDays(1);
            var now = DateTime.UtcNow; var rules = await db.Rules.ToListAsync();
            return (await db.Sessions.ToListAsync()).Where(s => s.StartedAt >= f && s.StartedAt <= t).OrderByDescending(s => s.Id)
                .Select(s => new
                {
                    s.Id, pc = s.PcName, s.Customer, s.Tier, s.Mode, active = s.EndedAt == null,
                    minutes = (int)Math.Floor(Engine.Elapsed(s, now)),
                    amount = s.EndedAt == null && s.Mode == "Open" ? Engine.Price(rules, s.Tier, Engine.Elapsed(s, now)) : s.Amount,
                    at = Engine.Iso(s.StartedAt)
                }).ToList();
        });

        admin.MapGet("/summary", async (AppDb db, int? days) =>
        {
            var d = Math.Clamp(days ?? 30, 1, 365);
            var from = DateTime.UtcNow.Date.AddDays(-(d - 1));
            var now = DateTime.UtcNow; var rules = await db.Rules.ToListAsync();
            decimal Amt(Session s) => s.EndedAt == null && s.Mode == "Open" ? Engine.Price(rules, s.Tier, Engine.Elapsed(s, now)) : s.Amount;
            var sessions = (await db.Sessions.ToListAsync()).Where(s => s.StartedAt >= from).ToList();
            var topups = (await db.Txns.ToListAsync()).Where(t => t.Type == "TopUp" && t.CreatedAt >= from).ToList();
            var series = Enumerable.Range(0, d).Select(i =>
            {
                var day = from.AddDays(i);
                return new { date = day.ToString("yyyy-MM-dd"), amount = sessions.Where(s => s.StartedAt.Date == day).Sum(s2 => Amt(s2)) };
            }).ToList();
            return new
            {
                totalTransactions = sessions.Count,
                members = await db.Users.CountAsync(),
                walkIn = sessions.Count(s => s.UserId == null),
                memberSessions = sessions.Count(s => s.UserId != null),
                rentalIncome = sessions.Sum(s2 => Amt(s2)),
                topUpTotal = topups.Sum(t => t.Amount),
                salesRevenue = (await db.Sales.ToListAsync()).Where(x => x.CreatedAt >= from).Sum(x => x.Total),
                restockCost = (await db.StockIns.ToListAsync()).Where(x => x.CreatedAt >= from).Sum(x => x.Qty * x.UnitCost),
                inventoryItems = await db.Products.CountAsync(p => p.Active),
                lowStock = await db.Products.CountAsync(p => p.Active && p.Stock <= p.ReorderLevel),
                series
            };
        });

        admin.MapGet("/users", async (AppDb db) =>
            (await db.Users.ToListAsync()).OrderBy(u => u.Username).Select(u => new { u.Username, u.FullName, u.Tier, u.Wallet }).ToList());

        admin.MapPost("/topup", async (AppDb db, TopupReq q) =>
        {
            var u = await db.Users.FirstOrDefaultAsync(x => x.Username == q.Username.Trim().ToLowerInvariant());
            if (u == null) return Err(404, "User not found.");
            if (q.Amount == 0) return Err(400, "Enter an amount.");
            var method = PaymentMethods.Normalize(q.PaymentMethod);
            if (method == null) return Err(400, "PaymentMethod must be Cash, UPI, or Wallet.");
            u.Wallet = Math.Max(0, u.Wallet + q.Amount);
            db.Txns.Add(new Txn { Type = "TopUp", Customer = u.Username, Amount = q.Amount, PaymentMethod = method });
            await db.SaveChangesAsync();
            return Results.Ok(new { u.Username, u.Wallet, paymentMethod = method });
        });

        admin.MapGet("/txns", async (AppDb db) =>
            (await db.Txns.AsNoTracking().OrderByDescending(t => t.Id).Take(100).ToListAsync())
                .Select(t => new { t.Id, t.Type, t.Customer, t.Amount, t.PaymentMethod, t.Voided, voidedAt = Engine.Iso(t.VoidedAt), at = Engine.Iso(t.CreatedAt) }).ToList());

        admin.MapPost("/txns/{id:int}/void", async (int id, AppDb db) =>
        {
            var t = await db.Txns.FindAsync(id);
            if (t == null) return Err(404, "Transaction not found.");
            if (t.Voided) return Err(409, "Transaction already voided.");
            t.Voided = true;
            t.VoidedAt = DateTime.UtcNow;
            if (t.Type == "TopUp" && !string.IsNullOrEmpty(t.Customer))
            {
                var u = await db.Users.FirstOrDefaultAsync(x => x.Username == t.Customer);
                if (u != null) u.Wallet = Math.Max(0, u.Wallet - t.Amount);
            }
            await db.SaveChangesAsync();
            return Results.Ok(new { t.Id, t.Voided });
        });

        admin.MapPost("/users/{username}/tier", async (string username, AppDb db, TierReq q) =>
        {
            var u = await db.Users.FirstOrDefaultAsync(x => x.Username == username.Trim().ToLowerInvariant());
            if (u == null || (q.Tier != "Member" && q.Tier != "VIP")) return Err(400, "Invalid user or tier.");
            u.Tier = q.Tier; await db.SaveChangesAsync();
            return Results.Ok();
        });

        admin.MapPost("/users/{username}/password", async (string username, AppDb db, PwSet q) =>
        {
            var u = await db.Users.FirstOrDefaultAsync(x => x.Username == username.Trim().ToLowerInvariant());
            if (u == null) return Err(404, "User not found.");
            if ((q.Password ?? "").Length < 4) return Err(400, "Password min 4 chars.");
            u.PasswordHash = BCrypt.Net.BCrypt.HashPassword(q.Password); await db.SaveChangesAsync();
            return Results.Ok();
        });

        Extras.Map(app, admin, opts, limiter);

        // ---------- Wallpaper ----------
        var wpPath = Path.Combine(AppContext.BaseDirectory, "wallpaper.bin");
        var wpType = Path.Combine(AppContext.BaseDirectory, "wallpaper.type");
        IResult WallpaperFile() => File.Exists(wpPath)
            ? Results.File(wpPath, File.Exists(wpType) ? File.ReadAllText(wpType).Trim() : "image/jpeg")
            : Err(404, "No wallpaper.");

        app.MapGet("/api/wallpaper", (HttpRequest r) => ClientOk(r) ? WallpaperFile() : Results.Unauthorized());
        admin.MapGet("/wallpaper", () => WallpaperFile());

        admin.MapPost("/wallpaper", async (HttpRequest r, IHubContext<CafeHub> hub) =>
        {
            var ct = r.ContentType ?? "";
            if (!ct.StartsWith("image/")) return Err(400, "Please choose an image file.");
            using var ms = new MemoryStream();
            await r.Body.CopyToAsync(ms);
            if (ms.Length == 0 || ms.Length > 8 * 1024 * 1024) return Err(400, "Image must be under 8 MB.");
            await File.WriteAllBytesAsync(wpPath, ms.ToArray());
            await File.WriteAllTextAsync(wpType, ct);
            await hub.Clients.All.SendAsync("Wallpaper");
            return Results.Ok();
        });

        admin.MapDelete("/wallpaper", async (IHubContext<CafeHub> hub) =>
        {
            if (File.Exists(wpPath)) File.Delete(wpPath);
            await hub.Clients.All.SendAsync("Wallpaper");
            return Results.Ok();
        });

        return app;
    }
}

record Creds(string? Username, string? Password, string? FullName);
record StartReq(string? Username, string? Password, string? PcName);
record EndReq(string? Token);
record PwReq(string? Username, string? OldPassword, string? NewPassword);
record NameReq(string? Name, string? StationType = null, string? MacAddress = null);
record MacReq(string? MacAddress);
record AdminOrderReq(string? StationName, List<OrderItemInput>? Items, string? PaymentMethod, string? Note = null);
record GuestStart(string? Mode, int Minutes, string? Tier, string? Customer = null);
record AddTimeReq(int Minutes);
record TicketGenReq(int Minutes, decimal? AmountInr = null, int? Count = 1, string? PaymentMethod = null);
record RedeemTicketReq(string? Code, string? PcName, int? StationId = null);
record TransferReq(string? To);
record ClientTransferReq(string? FromPc, string? ToPc, string? Token = null);
record CmdReq(string Command, string? Text);
record RuleReq(string? Tier, int Minutes, decimal Price);
record TopupReq(string Username, decimal Amount, string? PaymentMethod = null);
record TierReq(string? Tier);
record PwSet(string? Password);
