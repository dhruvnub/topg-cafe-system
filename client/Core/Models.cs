using Microsoft.AspNetCore.SignalR.Client;

namespace TopG.Client;

record StartResp(string token, double balanceMinutes, string username, decimal walletBalance = 0m, string tier = "Member");

record TicketRedeemResp(string token, double balanceMinutes, string username, string code, int minutes, decimal amountInr);

record StartMsg(string token, string mode, string customer, string tier, string startedAt, int purchasedMinutes);

record TelemetryMsg(
    string token,
    string mode,
    string customer,
    string tier,
    int purchasedMinutes,
    double? remainingMinutes,
    double elapsedMinutes,
    decimal usedBalanceInr,
    decimal? remainingBalanceInr,
    bool paused);

record EndResp(decimal amount);

class SessionInfo
{
    public string Token = "", Mode = "Open", Customer = "", Tier = "";
    public DateTime StartedAt = DateTime.UtcNow;
    public int Purchased;
    public double Remaining = -1, Elapsed;      // minutes; Remaining NaN = not synced yet
    public decimal Amount;                      // Used balance / current bill in ₹
    public decimal? RemainingBalance;           // Remaining ₹ wallet or prepaid ticket value
    public bool Paused;
    public DateTime SyncedAt = DateTime.UtcNow;
}

class InfiniteRetry : IRetryPolicy
{
    public TimeSpan? NextRetryDelay(RetryContext c) => TimeSpan.FromSeconds(5);
}
