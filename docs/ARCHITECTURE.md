# Architecture

## Overview
One **Top G Server** (`ASP.NET Core 8` + `SQLite WAL`) owns all authoritative state: stations, active sessions, pro-rata billing, vouchers, desk orders, inventory, and shift audits. Every client and web UI is a thin, reactive surface talking to the server over HTTP and SignalR.

```mermaid
flowchart LR
  subgraph SERVER["Top G Server (Windows Service — TCP 5000 / UDP 5001)"]
    API["ASP.NET Core Minimal APIs + Static Counter OS & Portal"]
    HUB["SignalR Hub (/hub)"]
    BILL["BillingService (15s authoritative tick)"]
    DISC["UDP Discovery (:5001 TOPG?)"]
    DB[("SQLite WAL (topg.db)")]
  end

  COUNTER["Counter OS Web UI (React + Tailwind + GSAP)"] -- "HTTP (X-Admin-Key) + WebSocket" --> API
  PORTAL["Desk QR & Member Portal (/portal/)"] -- "HTTP + Bearer Token" --> API
  KIOSK["Customer PC (WPF + WebView2 Kiosk Client)"] -- "HTTP (X-Client-Key)" --> API
  KIOSK <-- "SignalR WebSocket" --> HUB
  KIOSK -. "UDP Broadcast TOPG?" .-> DISC

  API --- DB
  BILL --- DB
  BILL --> HUB
  API --> HUB
```

## Authentication & Callers
| Caller | Authenticates with | Capabilities |
|---|---|---|
| Counter OS Web UI (`/`) | `X-Admin-Key` header (+ SignalR `adminKey`) | Floor Map, sessions, vouchers, desk orders, shift audit, POS, inventory, backups, remote commands |
| Customer Kiosk Client (`TopG.Client.exe`) | `X-Client-Key` header (+ SignalR query key) | Station registration, login/voucher redemption, session transfer, chat, foreground activity, audio/wallpaper sync |
| Desk QR & Member Portal (`/portal/`) | Public station/menu/rates + `Bearer <token>` (12h) | Desk snack ordering (`?station=PC-01`), live station timer, rate card, member wallet & history |

## Session & Voucher Lifecycle
```mermaid
sequenceDiagram
  participant P as Player (Kiosk Client)
  participant S as Top G Server
  participant B as BillingService (15s)
  P->>S: POST /api/session/start OR /api/client/redeem-ticket (TGXXXX)
  S-->>P: Session token + purchased minutes
  loop Every 15 seconds
    B->>S: Recompute remaining/elapsed from server UTC clock
    S-->>P: SignalR State(remaining, elapsed, amount, paused)
  end
  B-->>P: Command Lock ("Your time has run out.") when remaining == 0
  P->>S: POST /api/session/end + local scripts/Reset-Session.ps1 cleanup
  S-->>P: Final settled amount (INR)
```
Staff-started sessions (`Open`, `Fixed`, or Console sessions like `PS5-01`) are triggered from the Counter OS `StationDrawer` and pushed immediately over SignalR.

## Billing Model
- **Pricing rules:** `(Tier, Minutes, Price)` in `₹` (`en-IN`). Tiers: `WalkIn`, `Member`, `VIP`.
- **Pro-rata engine (`Engine.Price`):** Applies largest matching package rules first, then bills leftover minutes pro-rata at the smallest rule's per-minute rate.
- **Session modes:** **Open** (pay on stop), **Fixed** (prepaid timed or voucher), **Wallet** (member balance settled on end, floored at `₹0.00`).
- **Atomic transfers:** `POST /api/sessions/transfer` moves an active session between two stations inside a single database transaction, preserving elapsed time, paused state, and billing accuracy.

## Customer PC Protection & Post-Session Hygiene
1. **Standard Windows account** (`Customer`) cannot modify system files or install drivers.
2. **Read-only program folder** (`C:\TopG\Client` ACL grants `RX` only to `Users`).
3. **Registry restrictions** disable Task Manager, `cmd.exe`, PowerShell, `regedit`, Run dialog, and Control Panel.
4. **Win32 low-level keyboard hook** blocks `Win`, `Alt+Tab`, `Alt+Esc`, `Alt+F4`, `Alt+Space`, and `Ctrl+Esc` while locked.
5. **Watchdog Scheduled Task (`TopG Client`)** starts at logon and restarts `TopG.Client.exe` within 1 minute on failure/exit.
6. **Staff escape hatch:** `Ctrl + Shift + F12` + Admin Key (verified by server).
7. **Post-session reset (`scripts/Reset-Session.ps1`):** Closes games/browsers, clears Steam/Riot/Discord login tokens, wipes Chrome/Edge profiles, clears Downloads and non-shortcut Desktop items, and resets default audio output and monitor refresh rate.

## Code Map
```text
server/
  Program.cs           Minimal APIs (auth, sessions, stations, vouchers, orders, shift audit)
  CafeServices.cs      StationService, TicketService, OrderService, ShiftReportService, TransferService
  Extras.cs            Inventory, POS, suppliers, chat, activity, portal APIs, Schema.Upgrade
  Engine.cs            Pure pricing and session time maths (unit tested)
  Hub.cs               SignalR CafeHub, Billing settle/push, 15s BillingService
  Discovery.cs         UDP :5001 discovery responder (TOPG? -> TOPG|<port>)
  Models.cs            EF Core SQLite WAL entities and AppDb
  wwwroot/             Compiled Counter OS bundle + /portal/index.html + /assets/
frontend/              React 18 + TypeScript + Tailwind v4 + GSAP Counter OS source
frontend-client/       React + TypeScript WebView2 Kiosk Launcher & Lock Screen UI
client/
  Program.cs           Single-instance WPF host entry point
  Core/                Controller, InstalledAppsScanner, TopGHostBridge, Models
  Security/            Windows lock-down policies & low-level keyboard hook
  Ui/                  MainWebWindow (WebView2), TopGTheme, TrayIcon, ChatWindow, Dialogs, Assets/
  Native/              MasterAudio (CoreAudio COM) & foreground window monitor
scripts/               Reset-Session.ps1 & reset-session.config.json
installer/             install-server.ps1, install-client.ps1, uninstall.ps1, Terminate.bat
tests/Server.Tests/    xUnit tests (pricing, billing, vouchers, orders, transfers, schema upgrades)
```
