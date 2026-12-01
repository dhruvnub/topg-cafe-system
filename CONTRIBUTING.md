# Contributing

Thanks for your interest in **Top G Gaming Cafe OS**! Bug reports and feature suggestions are welcome through GitHub Issues.

## Build and test
Requires the **.NET 8 SDK** (Windows for WPF client) and **Node.js 20+** (for Counter OS and Kiosk web UIs).

```powershell
# Build Counter OS web dashboard -> server/wwwroot/
npm --prefix frontend ci
npm --prefix frontend run build

# Build .NET 8 server & WPF client
dotnet build server/TopG.Server.csproj -c Release
dotnet build client/TopG.Client.csproj -c Release

# Run server test suite
dotnet test tests/Server.Tests/Server.Tests.csproj -c Release
```

## Pull requests
- Keep changes focused and describe what and why.
- Follow the offline-first rule in [AGENTS.md](AGENTS.md): **zero** external CDNs, Google Fonts, or cloud APIs in `server/wwwroot/`, `frontend/`, or `client/`.
- Format all prices and balances in Indian Rupees (`₹` / `en-IN`).
- Add or update xUnit tests for billing, pricing, voucher, order, or schema changes.
- Do not commit API keys, passwords, `.db` files, or `bin/` / `obj/` / `dist/` / `release/` output.
