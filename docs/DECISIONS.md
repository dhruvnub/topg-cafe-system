# Design Decisions and Trade-Offs

Short notes on the architectural choices behind **Top G Gaming Cafe OS**.

## 1. Authoritative Server Clock & Money
**Decision:** All billing maths run on the server using the server's UTC clock. Clients only render state pushed over SignalR.
**Why:** Customer PCs are untrusted endpoints. Server-side billing also survives client crashes or reboots—when a client reconnects, it immediately resumes displaying the active session.
**Trade-off:** Between 15-second SignalR ticks, the UI interpolates locally by up to a few seconds; the server total always wins on settlement.

## 2. SQLite in WAL Mode
**Decision:** Single-file SQLite (`topg.db`) with Write-Ahead Logging (`WAL`) next to the server binary.
**Why:** A gaming cafe has one counter server and 5–80 stations. SQLite WAL delivers concurrent reads, zero DB administration, and trivial file-level backups (`VACUUM INTO` / hot snapshots).
**Trade-off:** Single-node writer; multi-branch aggregation would require migrating the EF Core `AppDb` context to PostgreSQL.

## 3. SignalR WebSockets + UDP Broadcast Discovery
**Decision:** Persistent SignalR `/hub` WebSocket for instant lock, unlock, desk order alerts, chat, and 15s ticks, paired with UDP `:5001` (`TOPG?` / `TOPG|*`) auto-discovery.
**Why:** Staff get instant remote control and zero-config client onboarding without static IP configuration on every PC.
**Trade-off:** Clients use infinite backoff reconnect and re-run UDP discovery if the server's DHCP IP changes.

## 4. Offline-First Zero-CDN Bundles
**Decision:** Bundle all CSS, JS, icons, fonts, and brand images (`topg_logo.png`, `topg_wallpaper.png`) locally inside `server/wwwroot/` and `client/Ui/`.
**Why:** Gaming cafes frequently experience WAN/ISP dropouts while LAN gaming continues, or lock down internet access on the lock screen. Zero external CDNs guarantees 100% reliability offline.

## 5. Hybrid WPF + WebView2 Kiosk Client
**Decision:** Host a local React UI (`client/Ui/wwwroot/`) inside an Edge WebView2 surface backed by WPF, Win32 keyboard hooks, `MasterAudio` CoreAudio COM, and `InstalledAppsScanner`.
**Why:** Native Win32 hooks and PowerShell cleanup (`Reset-Session.ps1`) enforce real OS lock-down, while WebView2 delivers crisp Top G obsidian/orange styling without WPF layout friction.

## 6. Plain HTTP on Trusted LAN
**Decision:** Plain HTTP (`TCP 5000`) by default inside the cafe LAN.
**Why:** Self-signed LAN certificates cause friction for non-technical operators.
**Trade-off:** Keys cross the local LAN unencrypted. For external `/portal/` access or Google Sign-In, place an HTTPS tunnel in front of port `5000` (see [SECURITY.md](SECURITY.md) and [GOOGLE-SIGNIN.md](GOOGLE-SIGNIN.md)).

## 7. Shared Admin/Client Keys vs. Per-Staff Accounts
**Decision:** Auto-generated 24-character `AdminKey` and `ClientKey` provisioned by `install-server.ps1`.
**Why:** Simple, zero-friction deployment for single-counter cafes.
**Trade-off:** Actions are not attributed to individual cashiers yet (tracked on [ROADMAP.md](../ROADMAP.md)).

## 8. Upgrade-Safe Schema Evolution
**Decision:** `Schema.Upgrade` creates missing tables and columns idempotently (`IF NOT EXISTS`), and `install-server.ps1` excludes `topg.db*` and existing `appsettings.json`.
**Why:** Operators can upgrade binaries in place without losing wallets, sessions, or keys. Covered by automated schema upgrade tests in `tests/Server.Tests/`.

## Known Limitations
- Plain HTTP on LAN; shared single admin key.
- Lock-down relies on a Standard Windows account—an administrator with physical access (Safe Mode / boot media) can bypass OS restrictions.
- Windows-only for server service and WPF kiosk client (though Counter OS web UI runs in any browser and has an interactive Vercel showcase mode).
- Remote desktop and printing leverage external tools (TightVNC / shared Windows printer; see [REMOTE-AND-PRINTING.md](REMOTE-AND-PRINTING.md)).
