<div align="center">
  <img src="server/wwwroot/assets/topg_logo.png" alt="Top G Gaming Cafe OS" width="120" />
  <h1>Top G Gaming Cafe OS</h1>
  <p><strong>Self-hosted, offline-first operating system for gaming cafes, esports arenas, and console lounges.</strong></p>
  <p><em>Zero external CDNs. Authoritative server billing in &#8377; (INR). Built on .NET 8, SQLite WAL, SignalR, React, and WPF + WebView2.</em></p>
</div>

---

> **Vercel Interactive Showcase vs. LAN Infrastructure:**  
> Deploying this repository on **Vercel** (`vercel.json`) hosts the **Top G Counter OS** web interface (and `/portal/` Desk QR preview) in **Interactive Demo Mode**—an in-memory sandbox with simulated `PC-01..PC-08` & `PS5-01..02` stations, live countdowns, Desk QR snack orders, and `TGXXXX` vouchers so recruiters and operators can explore the full Counter OS without a local backend.  
> In production inside a cafe, the **ASP.NET Core 8 + SQLite WAL + SignalR** server runs as a Windows Service (`TopGServer`) on the counter PC, while customer rigs run the **WPF + WebView2** Kiosk Client (`TopG.Client.exe`).

![Top G Counter OS Dashboard](docs/images/01-dashboard.png)

---

## System Architecture

One authoritative **Top G Server** owns all state—clocks, pro-rata billing, wallets, vouchers, desk orders, inventory, and SQLite persistence. Counter browsers, player phones, and gaming PCs stay synchronized in real time over SignalR WebSockets and UDP broadcast auto-discovery.

```mermaid
flowchart LR
  subgraph WEB["Counter & Player Web Surfaces (Offline-First Bundles)"]
    COUNTER["Counter OS Web UI<br/>(React 18 + Tailwind v4 + GSAP)"]
    PORTAL["Mobile Desk QR & Wallet Portal<br/>(/portal/?station=PC-01)"]
  end

  subgraph SERVER["Top G LAN Server (ASP.NET Core 8 — Windows Service)"]
    API["Minimal APIs<br/>(/api/admin/*, /api/portal/*, /api/*)"]
    HUB["SignalR Hub (/hub)"]
    BILL["BillingService<br/>(15s Authoritative Tick)"]
    DISC["UDP Discovery (:5001)<br/>TOPG? -> TOPG|5000"]
    DB[("SQLite WAL<br/>(topg.db)")]
  end

  subgraph KIOSK["Customer Gaming PC (WPF + WebView2)"]
    LOCK["Lock Screen & Game Launcher<br/>(TopGHostBridge + InstalledAppsScanner)"]
    HOOK["Win32 Lock-Down & Watchdog<br/>(Keyboard Hook + TopG Client Task)"]
    HYGIENE["Audio & Session Reset<br/>(MasterAudio + Reset-Session.ps1)"]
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

## Feature Showcase

### 1. Live Floor Map & Console Lounge Tracking
- Unified view of **PC Stations (`PC-01..PC-NN`)** and **Console / Sim Stations (`PS5-01`, `SIM-01`)** with 1-second live countdowns synced to the server's 15-second SignalR tick.
- Status badges for `Active`, `Low Time <5m` (tactical orange alert), `Paused`, `Available`, and `Offline`.
- Slide-over **`StationDrawer`** for single-click **Timed / Open** sessions, **Pause / Resume**, **Add Time**, **Stop & Bill**, **Wake-on-LAN**, **Restart / Lock**, and **Popup Staff Messages**.

### 2. Desk QR Portal (`/portal/`) & In-Client Snack Ordering
- Players scan a station QR code (`http://SERVER-IP:5000/portal/?station=PC-01`) from their phone **or** order snacks directly inside the PC Kiosk Launcher without leaving their seat.
- Supports **Cash**, **UPI**, and **Member Wallet** payments with live inventory stock validation.
- Counter staff receive an instant **WebAudio chime** and a spring-animated alert alongside the persistent **`LiveOrderTicketBar`** for 1-click **Deliver** or **Cancel**.

### 3. 1-Click 6-Digit Prepaid Vouchers (`TGXXXX`)
- Generate single (`+30m`, `+1h`, `+2h`, `+3h`) or batch prepaid codes right from the top bar or the **Vouchers** page.
- Single-use atomic redemption on the customer lock screen, plus voiding with full shift-audit visibility.

### 4. Atomic PC-to-PC Session Transfer
- Move an active session seamlessly from one station to any available station from either the Counter **`StationDrawer`** or the player's Kiosk widget.
- Executes inside an atomic database transaction—preserving elapsed minutes, remaining time, pause state, and settled billing records.

### 5. Pro-Rata Tiered Billing Engine (`₹` / `en-IN`)
- Supports **WalkIn**, **Member**, and **VIP** rate cards with largest-package-first rule matching and pro-rata leftover per-minute calculation (`Engine.Price`).
- Three session modes: **Open** (pay at end), **Fixed** (prepaid / voucher), and **Wallet** (deducted from member balance, floored at `₹0.00`).

### 6. Real-Time Bidirectional Chat & Master Audio Control
- Live SignalR chat between the counter and individual stations with unread notification badges.
- Native CoreAudio COM bridge (`MasterAudio.cs`) inside the Kiosk Client for instant volume/mute control from the launcher overlay.

### 7. Automated Post-Session Cleanup (`scripts/Reset-Session.ps1`)
- Runs automatically on session end (and supports `-WhatIf` & `scripts/reset-session.config.json` overrides):
  - Gracefully closes game launchers & browsers (`Steam`, `RiotClient`, `VALORANT`, `cs2`, `Epic`, `Battle.net`, `Discord`, `Chrome`, `Edge`, `Brave`).
  - Clears Steam, Riot/VALORANT, and Discord local login session caches.
  - Wipes Chrome & Edge user profiles, `Downloads/`, and non-shortcut `Desktop/` files (preserving `.lnk` / `.url`).
  - Resets Windows default audio output, unmutes volume (`70%`), and restores monitor refresh rate using native Win32/COM calls.

### 8. Shift Audit & SQLite Hot Backup
- Cash vs. UPI vs. Wallet reconciliation across **Top-Ups**, **Ticket Sales**, **POS Checkouts**, and **Desk QR Orders**, plus a **Voided / Cancelled Transactions** audit table.
- Built-in **SQLite Hot Backup & Snapshots** panel inside **Shift Audit** (`POST /api/admin/backup` & `GET /api/admin/backups`) for zero-downtime snapshots before closing a shift.

---

## Screenshots

| Counter Floor & Seat Map | Analytics Dashboard |
|---|---|
| ![Seat Map](docs/images/03-seat-map.png) | ![Analytics](docs/images/01-dashboard.png) |

| Point of Sale & Desk Orders | Inventory & Restock |
|---|---|
| ![POS Counter](docs/images/04-pos.png) | ![Inventory](docs/images/05-inventory.png) |

| Live Chat & Activity | Customer Lock Screen |
|---|---|
| ![Chat & Activity](docs/images/06-chat-activity.png) | ![Lock Screen](docs/images/07-lock-screen.png) |

| Kiosk Session Widget | Mobile Desk QR & Member Portal |
|---|---|
| ![Session Widget](docs/images/08-session-widget.png) | ![Member Portal](docs/images/09-member-portal.png) |

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Server Runtime** | C# / ASP.NET Core 8 Minimal APIs, Entity Framework Core 8, SQLite (`WAL` mode) |
| **Real-Time & Discovery** | SignalR WebSockets (`/hub`), UDP Broadcast Responder (`:5001` `TOPG?`) |
| **Counter OS Web UI** | React 18, TypeScript, Vite 6, Tailwind CSS v4, GSAP, Lucide Icons (bundled locally to `server/wwwroot/`) |
| **Desk QR & Member Portal** | Zero-dependency vanilla HTML/CSS/JS (`/portal/index.html`) |
| **Customer Kiosk Client** | C# / WPF (.NET 8 Windows), Edge WebView2, Win32 Keyboard Hook, CoreAudio COM (`MasterAudio`) |
| **Testing & CI** | xUnit (`tests/Server.Tests/`), GitHub Actions (`.github/workflows/ci.yml` & `release.yml`) |

---

## Local Quick Start (Development)

### Prerequisites
- [.NET 8 SDK](https://dotnet.microsoft.com/download/dotnet/8.0)
- [Node.js 20+](https://nodejs.org/) (only required when editing `frontend/` or `frontend-client/`)

### 1. Run the Server Locally
```powershell
# Optional: rebuild Counter OS web bundle into server/wwwroot/
npm --prefix frontend install
npm --prefix frontend run build

# Start ASP.NET Core 8 server on http://localhost:5000
dotnet run --project server/TopG.Server.csproj
```
Open:
- **Counter OS:** `http://localhost:5000` (default dev admin key in `server/appsettings.json`: `CHANGE-ME-ADMIN`)
- **Desk QR Portal:** `http://localhost:5000/portal/?station=PC-01`

### 2. Optional Frontend Hot-Reload Dev Server
```powershell
npm --prefix frontend run dev
```
Proxies `/api` and `/hub` to `http://127.0.0.1:5000` via `frontend/vite.config.ts`.

### 3. Run the Automated Test Suite
```powershell
dotnet test tests/Server.Tests/Server.Tests.csproj -c Release
```

---

## Production Release Packaging & LAN Deployment

### Build Self-Contained Windows Packages
```powershell
# Runs Server.Tests, publishes win-x64 self-contained binaries into dist/,
# strips local .db files, and bundles installers + Reset-Session.ps1
powershell -ExecutionPolicy Bypass -File build-release.ps1 -Version 1.0.0

# Or create versioned release/*.zip archives:
powershell -ExecutionPolicy Bypass -File build.ps1 -Version 1.0.0
```

### Deploy to Cafe Hardware
1. **Counter Server PC** (PowerShell as Administrator inside the server package):
   ```powershell
   powershell -ExecutionPolicy Bypass -File install-server.ps1
   ```
   Installs to `C:\TopG\Server`, registers the `TopGServer` Windows Service, opens firewall rules **`TopG Server HTTP 5000`** (TCP `5000`) & **`TopG Server Discovery UDP 5001`** (UDP `5001`), preserves any existing `topg.db*` and `appsettings.json`, and generates private 24-character `AdminKey` & `ClientKey` values.

2. **Each Customer Gaming PC** (PowerShell as Administrator inside the client package):
   ```powershell
   powershell -ExecutionPolicy Bypass -File install-client.ps1 -ClientKey YOUR_CLIENT_KEY -SetupCustomer
   ```
   Discovers the server via `TOPG?` UDP broadcast, installs to `C:\TopG\Client`, creates the standard `Customer` account with read-only ACLs and Group Policy restrictions, and registers the **`TopG Client`** Scheduled Task with automatic 1-minute watchdog restart resilience.  
   *(Use `-TestMode` on a dev machine to run without full-screen lock-down. Staff escape hatch on the lock screen: **`Ctrl + Shift + F12`** + Admin Key.)*

---

## Security & Production Checklist

- [ ] **Rotate default keys:** Confirm `install-server.ps1` replaced `CHANGE-ME-ADMIN` and `CHANGE-ME-CLIENT` in `C:\TopG\Server\appsettings.json`. Never commit real keys.
- [ ] **Keep TCP 5000 on LAN only:** Do not expose port `5000` directly to the internet. If offering external `/portal/` access or Google Sign-In, use an HTTPS tunnel (e.g., Cloudflare Tunnel) restricted to `/portal/` and `/api/portal/*` ([docs/GOOGLE-SIGNIN.md](docs/GOOGLE-SIGNIN.md)).
- [ ] **Enforce Standard Windows accounts:** Customer PCs must sign in to the non-admin `Customer` account (`-SetupCustomer`).
- [ ] **Verify zero external CDNs:** Confirm `server/wwwroot/` and `client/Ui/wwwroot/` load 100% offline with zero external script/font links.
- [ ] **Enable pre-shift backups:** Take a SQLite Hot Backup from **Shift Audit** before closing daily registers.
- [ ] **Run pre-publish check:** `powershell -ExecutionPolicy Bypass -File tools/pre-publish-check.ps1`

---

## Project Layout

```text
server/             ASP.NET Core 8 server, SQLite WAL models, billing engine, CafeServices, wwwroot
frontend/           Counter OS React + TypeScript + Tailwind v4 + GSAP web dashboard
frontend-client/    Kiosk Launcher & Lock Screen React UI (compiled into client/Ui/wwwroot)
client/             WPF + WebView2 customer kiosk client (Core, Security, Ui, Native)
scripts/            Post-session cleanup (Reset-Session.ps1 & reset-session.config.json)
installer/          Server/Client PowerShell installers, uninstaller, and Terminate.bat
tests/Server.Tests/ xUnit tests for pricing, billing, vouchers, orders, transfers, schema upgrades
docs/               Architecture, design decisions, Google Sign-In, printing/VNC, screenshots
```

## Documentation & License

- [Architecture](docs/ARCHITECTURE.md) | [Design Decisions](docs/DECISIONS.md) | [Google Sign-In](docs/GOOGLE-SIGNIN.md) | [Remote Desktop & Printing](docs/REMOTE-AND-PRINTING.md)
- [Security](SECURITY.md) | [Roadmap](ROADMAP.md) | [Changelog](CHANGELOG.md) | [Contributing](CONTRIBUTING.md)
- Licensed under the **MIT License** — see [LICENSE](LICENSE).
