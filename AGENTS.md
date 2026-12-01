# Top G Gaming Cafe System — Agent Rules
- **Base Stack:** ASP.NET Core (`server/`), WPF (`client/`), SQLite WAL mode, SignalR (`TCP 5000`), UDP discovery (`5001`).
- **Offline-First Rule:** ZERO external CDNs, Google Fonts, or cloud APIs in `server/wwwroot/` or `client/`. Bundle all assets locally inside `server/wwwroot/assets/` and `client/Ui/Assets/`.
- **Brand Assets:**
  - Web Dashboard & `/portal/`: `/assets/topg_logo.png`
  - WPF Client Lock Screen & Launcher: `Assets/topg_logo.png` and `Assets/topg_wallpaper.png` (ensure `<Resource Include="Assets\**" />` is configured in `client/Ui/*.csproj`).
- **Visual Identity ("Top G"):** Matte obsidian base (`#090A0D`), elevated dark slate cards (`#12141A`), crisp 1px borders (`#222632`), high-contrast off-white text (`#F3F4F6`), tactical Top G orange accents (`#FF7A00` / hover `#FF922B`), and emerald active indicators (`#10B981`).
- **Currency & Locale:** Format all prices and balances in Indian Rupees (`₹` / `en-IN`), never `$` or `₱`.
- **Safety Gate:** Run `dotnet test tests/Server.Tests/` after every backend or schema change. Never break existing idempotency, pro-rata billing, or SQLite migration tests.