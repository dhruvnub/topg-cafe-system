using Microsoft.EntityFrameworkCore;
using Xunit;

namespace TopG.Server.Tests;

public class RegistrationTests
{
    [Fact]
    public async Task Register_trims_custom_username_and_blocks_duplicates()
    {
        using var h = new Harness();

        var first = await UserService.RegisterAsync(h.Db, true, "  shadow_op  ", "pass123", "Aarav Mehta");
        Assert.True(first.Ok);
        Assert.Equal("shadow_op", first.Data!.Username);
        Assert.Equal("Aarav Mehta", first.Data!.FullName);

        // Duplicate check is case-insensitive and trimmed.
        var dup = await UserService.RegisterAsync(h.Db, true, "SHADOW_OP", "other99", "Someone Else");
        Assert.False(dup.Ok);
        Assert.Equal(409, dup.StatusCode);
        Assert.Equal("Username already taken.", dup.Error);
        Assert.Equal(1, await h.Db.Users.CountAsync());
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("ab")]
    [InlineData("bad name")]
    public async Task Register_rejects_empty_short_or_spaced_usernames(string? username)
    {
        using var h = new Harness();

        var res = await UserService.RegisterAsync(h.Db, true, username, "pass123", "Test User");

        Assert.False(res.Ok);
        Assert.Equal(400, res.StatusCode);
        Assert.Equal(0, await h.Db.Users.CountAsync());
    }
}
