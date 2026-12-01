using Microsoft.EntityFrameworkCore;
using Xunit;

namespace TopG.Server.Tests;

public class OrderTests
{
    [Fact]
    public async Task Desk_qr_order_reserves_stock_broadcasts_signalr_and_delivers()
    {
        using var h = new Harness();
        h.Db.Pcs.Add(new Pc { Name = "PC-01", StationType = "PC", Online = true });
        var snack = new Product { Name = "Masala Maggi", Category = "Food", Price = 60m, Stock = 10, Active = true };
        var drink = new Product { Name = "Red Bull", Category = "Drinks", Price = 125m, Stock = 5, Active = true };
        h.Db.Products.AddRange(snack, drink);
        await h.Db.SaveChangesAsync();

        var placed = await OrderService.PlaceOrderAsync(
            h.Db,
            h.Hub,
            "PC-01",
            new List<OrderItemInput> { new(snack.Id, 2), new(drink.Id, 1) },
            "UPI",
            note: "Extra spicy");

        Assert.True(placed.Ok);
        Assert.Equal("Pending", placed.Data!.Status);
        Assert.Equal("UPI", placed.Data!.PaymentMethod);
        Assert.Equal(245m, placed.Data!.Total);
        Assert.Equal(8, (await h.Db.Products.FindAsync(snack.Id))!.Stock);
        Assert.Equal(4, (await h.Db.Products.FindAsync(drink.Id))!.Stock);

        var sig = Assert.Single(h.Hub.Sent, m => m.Method == "NewOrder" && m.Target == "AdminDashboard");
        var pushed = Assert.IsType<OrderDto>(sig.Args[0]);
        Assert.Equal("PC-01", pushed.StationName);

        var delivered = await OrderService.UpdateStatusAsync(h.Db, h.Hub, placed.Data!.Id, "Delivered");
        Assert.True(delivered.Ok);
        Assert.Equal("Delivered", delivered.Data!.Status);
        Assert.NotNull(delivered.Data!.UpdatedAt);
        Assert.Contains(h.Hub.Sent, m => m.Method == "OrderUpdated" && m.Target == "AdminDashboard");
    }

    [Fact]
    public async Task Cancelling_wallet_order_refunds_wallet_restores_stock_and_blocks_double_cancel()
    {
        using var h = new Harness();
        h.Db.Pcs.Add(new Pc { Name = "PC-02", StationType = "PC", Online = true });
        var user = new User { Username = "kabir", PasswordHash = "x", Tier = "VIP", Wallet = 200m };
        var cola = new Product { Name = "Cold Coffee", Category = "Drinks", Price = 80m, Stock = 3, Active = true };
        h.Db.Users.Add(user);
        h.Db.Products.Add(cola);
        await h.Db.SaveChangesAsync();

        var unauth = await OrderService.PlaceOrderAsync(h.Db, h.Hub, "PC-02", new() { new(cola.Id, 1) }, "Wallet");
        Assert.False(unauth.Ok);
        Assert.Equal(401, unauth.StatusCode);

        var placed = await OrderService.PlaceOrderAsync(h.Db, h.Hub, "PC-02", new() { new(cola.Id, 2) }, "Wallet", user);
        Assert.True(placed.Ok);
        Assert.Equal(40m, (await h.Db.Users.FindAsync(user.Id))!.Wallet);
        Assert.Equal(1, (await h.Db.Products.FindAsync(cola.Id))!.Stock);

        var cancel = await OrderService.UpdateStatusAsync(h.Db, h.Hub, placed.Data!.Id, "Cancelled");
        Assert.True(cancel.Ok);
        Assert.Equal("Cancelled", cancel.Data!.Status);
        Assert.Equal(200m, (await h.Db.Users.FindAsync(user.Id))!.Wallet);
        Assert.Equal(3, (await h.Db.Products.FindAsync(cola.Id))!.Stock);

        // Second cancel must fail with 409 and never double-refund.
        var secondCancel = await OrderService.UpdateStatusAsync(h.Db, h.Hub, placed.Data!.Id, "Cancelled");
        Assert.False(secondCancel.Ok);
        Assert.Equal(409, secondCancel.StatusCode);
        Assert.Equal(200m, (await h.Db.Users.FindAsync(user.Id))!.Wallet);
        Assert.Equal(3, (await h.Db.Products.FindAsync(cola.Id))!.Stock);
    }

    [Fact]
    public async Task Portal_station_lookup_returns_active_session_timer()
    {
        using var h = new Harness();
        await StationService.CreateAsync(h.Db, h.Billing, "PC-05", "PC");
        var pc = await h.Db.Pcs.SingleAsync(p => p.Name == "PC-05");
        pc.Online = true;
        await h.Db.SaveChangesAsync();

        await StationService.StartAsync(h.Db, h.Billing, h.Hub, "PC-05", "Fixed", 60, "WalkIn", "Rohan");

        var snap = await StationService.GetByNameAsync(h.Db, "PC-05");
        Assert.True(snap.Ok);
        Assert.Equal("Occupied", snap.Data!.Status);
        Assert.NotNull(snap.Data!.Session);
        Assert.Equal("Rohan", snap.Data!.Session!.Customer);
        Assert.InRange(snap.Data!.Session!.Remaining!.Value, 59.0, 60.1);
    }
}
