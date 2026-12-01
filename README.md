<div align="center">
  <img src="server/wwwroot/assets/topg_logo.png" alt="Top G Gaming Cafe OS" width="128" />
  <h1>Top G Gaming Cafe OS</h1>
  <p><strong>Offline-first, self-hosted operating system for esports arenas, gaming cafes, and console lounges.</strong></p>
  <p>
    <img src="https://img.shields.io/badge/.NET-8.0-FF7A00?style=flat-square&logo=dotnet&logoColor=white" alt=".NET 8" />
    <img src="https://img.shields.io/badge/React-18-111318?style=flat-square&logo=react&logoColor=FF7A00" alt="React 18" />
    <img src="https://img.shields.io/badge/SQLite-WAL_Mode-111318?style=flat-square&logo=sqlite&logoColor=FF7A00" alt="SQLite WAL" />
    <img src="https://img.shields.io/badge/SignalR-Real--Time-111318?style=flat-square" alt="SignalR" />
    <img src="https://img.shields.io/badge/WPF_%2B_WebView2-Kiosk_Client-111318?style=flat-square" alt="WPF WebView2" />
    <img src="https://img.shields.io/badge/License-MIT-10B981?style=flat-square" alt="MIT License" />
  </p>
  <p><em>Zero external CDNs &bull; Authoritative server billing in &#8377; (INR) &bull; Real-time SignalR sync &bull; Automated post-session hygiene</em></p>
</div>

<p align="center">
  <img src="docs/images/03-seat-map.png" alt="Top G Counter OS — Live Floor Map" width="100%" />
</p>

> **Live Interactive Demo vs. LAN Production:**  
> **[Launch Live Counter OS Demo](https://topg-cafe.vercel.app)** &bull; **[Launch Mobile Desk QR Portal Demo](https://topg-cafe.vercel.app/portal/?demo=1&station=PC-01)**  
> Deploying this repository on **Vercel** ([`vercel.json`](vercel.json)) runs the **Top G Counter OS** web dashboard and **Mobile Desk QR Portal** in an interactive in-memory showcase (`PC-01..PC-08`, `PS5-01..02`, live countdowns, `TGXXXX` vouchers, and snack ordering) so anyone can test the interface directly in the browser.  
> In a live cafe, the **ASP.NET Core 8 + SQLite WAL + SignalR** server runs locally as the **`TopGServer`** Windows Service (`TCP 5000` / `UDP 5001`), while customer rigs run the native **WPF + Edge WebView2** desktop client (`TopG.Client.exe`).

---

## System Architecture

One authoritative **Top G Server** owns all state—session clocks, pro-rata billing, member wallets, 6-digit vouchers, desk QR orders, inventory, and SQLite persistence. Counter browsers, player smartphones, and gaming PCs stay synchronized in real time over SignalR WebSockets and UDP LAN discovery.

```mermaid
flowchart LR
  subgraph WEB["Counter & Player Web Surfaces (Offline Bundles)"]
    COUNTER["Counter OS Web UI<br/>(React 18 + Tailwind v4 + GSAP)"]
    PORTAL["Mobile Desk QR & Member Portal<br/>(/portal/?station=PC-01)"]
  end

  subgraph SERVER["Top G LAN Server (ASP.NET Core 8 — TopGServer)"]
    API["Minimal APIs & Security Middleware<br/>(/api/admin/*, /api/portal/*, /health)"]
    HUB["SignalR Hub (/hub)"]
    BILL["BillingService & BackupService<br/>(Authoritative Tick + Hot VACUUM INTO)"]
    DISC["UDP Discovery (:5001)<br/>TOPG? -> TOPG|5000"]
    DB[("SQLite WAL<br/>(topg.db)")]
  end

  subgraph KIOSK["Customer Gaming PC (WPF + WebView2)"]
    LOCK["Lock Screen & Game Hub<br/>(TopGHostBridge + InstalledAppsScanner)"]
    HOOK["Win32 Lock-Down & Watchdog<br/>(Keyboard Hook + TopG Client Task)"]
    HYGIENE["CoreAudio & Session Reset<br/>(MasterAudio + Reset-Session.ps1)"]
  end

  COUNTER <-- "HTTP (X-Admin-Key) + SignalR" --> API
  PORTAL -- "HTTP + Bearer Token" --> API
  KIOSK -- "HTTP (X-Client-Key)" --> API
  KIOSK <-- "SignalR WebSocket" --> HUB
  KIOSK -. "UDP Broadcast" .-> DISC

  API --- DB
  BILL --- DB
  BILL --> HUB
  API --> HUB
```

---

## Live Screenshots

### Counter OS & Station Controls
| Live Floor Map (`PC-01..08` & `PS5-01..02`) | Slide-Over Station Control Drawer |
|---|---|
| ![Floor Map](docs/images/03-seat-map.png) | ![Station Drawer](docs/images/02-computers.png) |

| Analytics & Revenue Trend (`₹`) | POS Counter & Live Inventory |
|---|---|
| ![Analytics](docs/images/01-dashboard.png) | ![POS Counter](docs/images/04-pos.png) |

| Inventory & Stock-In Management | Real-Time Station Chat |
|---|---|
| ![Inventory](docs/images/05-inventory.png) | ![Counter Chat](docs/images/06-chat-activity.png) |

### Customer PC Kiosk (WPF + WebView2) & Mobile Desk Portal
| Right-Docked Kiosk Lock Screen | Non-Topmost Game Hub & Balance Telemetry | Mobile Desk QR Portal (`/portal/`) |
|---|---|---|
| ![Client Lock Screen](docs/images/07-lock-screen.png) | ![Client Home Screen](docs/images/08-session-widget.png) | ![Mobile Desk QR Portal](docs/images/09-member-portal.png) |

---

## Core Capabilities

- **Live Floor Map & Console Lounge Tracking:** Unified grid for PCs (`PC-01..N`) and Consoles (`PS5-01`, `SIM-01`) with 1-second countdowns synced to the server clock, `Active` / `Low Time <5m` / `Paused` / `Available` / `Offline` status badges, active window telemetry, and a slide-over `StationDrawer` (Timed/Open start, Pause/Resume, Add Time, Wake-on-LAN, Restart, Lock).
- **Zero-Overlay Game Hub (`Topmost="False"`):** After unlocking via Member Login or 6-digit voucher (`TGXXXX`), the client switches to a non-topmost launcher landing on `Games` (auto-discovering Steam VDF/ACF, Riot, Epic, Start Menu apps, and mouse software icons). Launching a title minimizes the window and suspends WebView2 rendering (`TrySuspendAsync`) for zero FPS overhead; pressing `F9` or clicking the tray icon restores it.
- **In-Client & Mobile QR Snack Ordering:** Players order snacks/drinks straight from the Kiosk Home Screen (`Order Snacks`) or phone QR (`/portal/?station=PC-01`) in `₹` using **Cash**, **UPI**, or **Member Wallet**. Inventory edits, restocks, and POS sales broadcast instantly over SignalR (`PosItems`).
- **Atomic PC-to-PC Session Transfer:** Players (`Switch PC`) or counter staff (`Transfer PC`) can move an active session between online idle rigs in a single DB transaction—carrying over exact remaining/elapsed time, balance, active member/ticket state, and pending F&B orders while locking and resetting the previous station.
- **Real-Time Chat & CoreAudio Volume:** Bidirectional SignalR counter chat with unread badges plus a Windows CoreAudio COM master volume/mute control (`MasterAudio.cs`) inside the launcher header.
- **1-Click Prepaid Vouchers & Pro-Rata Billing (`₹`):** Generate `TGXXXX` vouchers (`+30m`, `+1h`, `+2h`, `+3h`) with single-use atomic redemption, alongside largest-rule-first + pro-rata billing across `WalkIn`, `Member`, and `VIP` tiers.
- **Shift Audit & SQLite Hot Backups:** Full Cash / UPI / Wallet shift breakdown, voided transaction trail, daily automated `VACUUM INTO` hot snapshots (`BackupService`, 14-day retention), and manual 1-click backups from **Shift Audit**.
- **Automated Post-Session Cleanup (`scripts/Reset-Session.ps1`):** Gracefully closes launchers/browsers, clears Steam/Riot/Discord login caches, wipes browser profiles and `Downloads/` / non-shortcut `Desktop/` files, and resets Windows audio output and monitor refresh rate.

---

## Tech Stack

| Layer | Implementation |
|---|---|
| **Backend Server** | C# / ASP.NET Core 8 Minimal APIs, EF Core 8, SQLite (`WAL` mode), SignalR `/hub`, UDP `:5001` Discovery |
| **Security & Reliability** | Constant-time key verification (`FixedTimeEquals`), `TOPG_ADMIN_KEY`/`TOPG_CLIENT_KEY` env overrides, per-IP failure rate limiting, HTTP security headers, `VACUUM INTO` hot backups, `/health` probe |
| **Counter OS Web UI** | React 18, TypeScript, Vite 6, Tailwind CSS v4, GSAP, Lucide Icons (compiled offline into `server/wwwroot/`) |
| **Mobile Desk QR Portal** | Zero-dependency vanilla HTML/CSS/JS served at `/portal/` |
| **Customer Kiosk Client** | .NET 8 WPF + Edge WebView2 (`TopGHostBridge`), React/GSAP bundled into `client/Ui/wwwroot/`, Win32 keyboard hook, CoreAudio COM, rotating crash logs (`%LOCALAPPDATA%\TopG\logs\`) |
| **Testing & CI** | 74 xUnit unit & integration tests (`tests/Server.Tests/`), GitHub Actions (`.github/workflows/ci.yml`, `release.yml`) |

---

## Local Development Quick Start

### Prerequisites
- [.NET 8 SDK](https://dotnet.microsoft.com/download/dotnet/8.0) (Windows required for building the WPF desktop client)
- [Node.js 20+](https://nodejs.org/) (when modifying `frontend/` or `frontend-client/`)

### 1. Run the Server
```powershell
# Optional: rebuild Counter OS web bundle -> server/wwwroot/
npm --prefix frontend install
npm --prefix frontend run build

# Start ASP.NET Core 8 server on http://localhost:5000
dotnet run --project server/TopG.Server.csproj
```
- **Counter OS:** `http://localhost:5000` (dev key in `server/appsettings.json`: `CHANGE-ME-ADMIN`)
- **Desk QR Portal:** `http://localhost:5000/portal/?station=PC-01`
- **Health Check:** `http://localhost:5000/health`

### 2. Run the Kiosk Client in Windowed Test Mode
```powershell
# Optional: rebuild Kiosk UI -> client/Ui/wwwroot/
npm --prefix frontend-client install
npm --prefix frontend-client run build

# Launches windowed test mode (Client/App.config defaults to TestMode=True)
dotnet run --project client/TopG.Client.csproj
```

### 3. Run the Test Suite & Pre-Publish Check
```powershell
dotnet test tests/Server.Tests/Server.Tests.csproj -c Release
powershell -ExecutionPolicy Bypass -File tools/pre-publish-check.ps1
```

---

## Production Packaging & Cafe Deployment

```powershell
# Runs Server.Tests, publishes self-contained win-x64 binaries into dist/,
# excludes local .db files, and copies installers + Reset-Session.ps1
powershell -ExecutionPolicy Bypass -File build-release.ps1 -Version 1.0.0

# Or output versioned release/*.zip archives:
powershell -ExecutionPolicy Bypass -File build.ps1 -Version 1.0.0
```

1. **Counter Server PC** *(PowerShell as Administrator)*:
   ```powershell
   powershell -ExecutionPolicy Bypass -File install-server.ps1
   ```
   Installs to `C:\TopG\Server`, registers the **`TopGServer`** Windows Service, opens firewall rules **`TopG Server HTTP 5000`** & **`TopG Server Discovery UDP 5001`**, preserves existing `topg.db*`/`appsettings.json`, and generates random 24-character keys.
2. **Each Gaming PC** *(PowerShell as Administrator)*:
   ```powershell
   powershell -ExecutionPolicy Bypass -File install-client.ps1 -ClientKey YOUR_CLIENT_KEY -SetupCustomer
   ```
   Finds the server via `TOPG?` UDP discovery, installs to `C:\TopG\Client`, sets up the standard non-admin `Customer` account + Group Policy restrictions, and registers the **`TopG Client`** watchdog task. *(Staff escape hatch on the lock screen: `Ctrl + Shift + F12` + Admin Key.)*

---

## Security & Production Notes

- **Rotate default keys** (`AdminKey`, `ClientKey`) before connecting real stations; `TOPG_ADMIN_KEY` / `TOPG_CLIENT_KEY` environment variables override `appsettings.json`.
- **Keep TCP 5000 on a trusted cafe LAN/VLAN** and never expose the admin dashboard directly to the public internet (see [SECURITY.md](SECURITY.md) and [docs/GOOGLE-SIGNIN.md](docs/GOOGLE-SIGNIN.md)).
- **Run customer sessions on Standard Windows accounts** (`-SetupCustomer`)—user-mode keyboard hooks supplement, never replace, OS account separation.

---

## Project Layout

```text
server/             ASP.NET Core 8 server, SQLite WAL models, billing engine, CafeServices, wwwroot
frontend/           Counter OS React + TypeScript + Tailwind v4 + GSAP dashboard
frontend-client/    Kiosk Lock Screen & Game Hub React UI (compiled into client/Ui/wwwroot)
client/             WPF + WebView2 desktop kiosk client (Core, Security, Ui, Native)
scripts/            Post-session cleanup (Reset-Session.ps1 & reset-session.config.json)
installer/          Server/Client PowerShell installers, uninstaller, Terminate.bat
tests/Server.Tests/ xUnit test suite (74 tests covering billing, vouchers, orders, transfers, hardening)
docs/               Architecture, design decisions, Google Sign-In, printing/VNC, screenshots
tools/              Pre-publish verification checks
```

## Documentation & License

- [Architecture](docs/ARCHITECTURE.md) &bull; [Design Decisions](docs/DECISIONS.md) &bull; [Google Sign-In](docs/GOOGLE-SIGNIN.md) &bull; [Remote Desktop & Printing](docs/REMOTE-AND-PRINTING.md)
- [Security](SECURITY.md) &bull; [Roadmap](ROADMAP.md) &bull; [Changelog](CHANGELOG.md) &bull; [Contributing](CONTRIBUTING.md)
- Licensed under the **MIT License** — see [LICENSE](LICENSE).
