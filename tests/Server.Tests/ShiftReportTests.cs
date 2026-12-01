using Xunit;

namespace TopG.Server.Tests;

public class ShiftReportTests
{
    [Fact]
    public async Task Shift_summary_separates_cash_upi_wallet_and_lists_voided_transactions()
    {
        using var h = new Harness();
        var now = DateTime.UtcNow;
        var pc = new Pc { Name = "PC-01", StationType = "PC", Online = true };
        var user = new User { Username = "rohit", PasswordHash = "x", Wallet = 500m };
        var item = new Product { Name = "Fries", Category = "Food", Price = 100m, Stock = 20, Active = true };
        h.Db.Pcs.Add(pc);
        h.Db.Users.Add(user);
        h.Db.Products.Add(item);
        await h.Db.SaveChangesAsync();

        // Top-ups: 200 Cash (active), 300 UPI (active), 150 Cash (voided)
        h.Db.Txns.AddRange(
            new Txn { Type = "TopUp", Customer = "rohit", Amount = 200m, PaymentMethod = "Cash", CreatedAt = now },
            new Txn { Type = "TopUp", Customer = "rohit", Amount = 300m, PaymentMethod = "UPI", CreatedAt = now },
            new Txn { Type = "TopUp", Customer = "rohit", Amount = 150m, PaymentMethod = "Cash", Voided = true, VoidedAt = now, CreatedAt = now });

        // Tickets: 120 Cash (unused), 180 UPI (redeemed), 90 UPI (voided/expired)
        h.Db.Tickets.AddRange(
            new Ticket { Code = "TG1001", Minutes = 60, AmountInr = 120m, PaymentMethod = "Cash", Status = "Unused", CreatedAt = now },
            new Ticket { Code = "TG1002", Minutes = 90, AmountInr = 180m, PaymentMethod = "UPI", Status = "Redeemed", CreatedAt = now, RedeemedAt = now },
            new Ticket { Code = "TG1003", Minutes = 45, AmountInr = 90m, PaymentMethod = "UPI", Status = "Expired", CreatedAt = now, VoidedAt = now });

        // POS sales: 100 Cash, 250 UPI, 75 Wallet
        h.Db.Sales.AddRange(
            new Sale { Customer = "Walk-in", Payment = "Cash", PaymentMethod = "Cash", Total = 100m, CreatedAt = now },
            new Sale { Customer = "Walk-in", Payment = "UPI", PaymentMethod = "UPI", Total = 250m, CreatedAt = now },
            new Sale { Customer = "rohit", Payment = "Wallet", PaymentMethod = "Wallet", Total = 75m, CreatedAt = now });

        // Desk QR orders: 160 UPI Delivered, 80 Cash Pending, 100 Cash Cancelled
        h.Db.Orders.AddRange(
            new Order { StationName = "PC-01", Customer = "rohit", Total = 160m, PaymentMethod = "UPI", Status = "Delivered", CreatedAt = now, UpdatedAt = now },
            new Order { StationName = "PC-01", Customer = "Guest", Total = 80m, PaymentMethod = "Cash", Status = "Pending", CreatedAt = now },
            new Order { StationName = "PC-01", Customer = "Guest", Total = 100m, PaymentMethod = "Cash", Status = "Cancelled", CreatedAt = now, UpdatedAt = now });

        await h.Db.SaveChangesAsync();

        var report = await ReportService.GetShiftSummaryAsync(h.Db, now.Date, now.Date.AddDays(1));

        // Top-ups: 200 Cash, 300 UPI
        Assert.Equal(200m, report.TopUps.Cash);
        Assert.Equal(300m, report.TopUps.Upi);

        // Ticket sales: 120 Cash, 180 UPI (90 voided excluded)
        Assert.Equal(120m, report.TicketSales.Cash);
        Assert.Equal(180m, report.TicketSales.Upi);

        // POS sales: 100 Cash, 250 UPI, 75 Wallet
        Assert.Equal(100m, report.PosSales.Cash);
        Assert.Equal(250m, report.PosSales.Upi);
        Assert.Equal(75m, report.PosSales.Wallet);

        // Desk orders (Delivered only): 160 UPI
        Assert.Equal(0m, report.DeskOrders.Cash);
        Assert.Equal(160m, report.DeskOrders.Upi);

        // Shift Totals: Cash = 200 + 120 + 100 = 420, UPI = 300 + 180 + 250 + 160 = 890, Wallet = 75
        Assert.Equal(420m, report.Totals.Cash);
        Assert.Equal(890m, report.Totals.Upi);
        Assert.Equal(75m, report.Totals.Wallet);
        Assert.Equal(1310m, report.CashPlusUpiTotal);
        Assert.Equal(1385m, report.Totals.Total);

        // Pending orders tracked separately
        Assert.Equal(1, report.PendingOrdersCount);
        Assert.Equal(80m, report.PendingOrdersTotal);

        // Voided transactions: 150 Cash topup + 90 UPI ticket + 100 Cash order = 340
        Assert.Equal(3, report.VoidedCount);
        Assert.Equal(340m, report.VoidedTotal);
        Assert.Equal(250m, report.VoidedBreakdown.Cash);
        Assert.Equal(90m, report.VoidedBreakdown.Upi);
    }
}
