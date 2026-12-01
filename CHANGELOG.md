# Changelog

## 1.0.0 — Top G Gaming Cafe OS
- **Counter OS Web Dashboard (`frontend/`)**: Complete React 18 + TypeScript + Tailwind CSS v4 + GSAP dashboard with matte obsidian (`#090A0D`) and tactical orange (`#FF7A00`) visual identity, zero external CDNs, and interactive Vercel showcase Demo Mode.
- **Live Floor Map & Console Tracking**: Real-time `PC-01..PC-NN` and `PS5-01..` console tiles with 1-second live countdowns, SignalR push sync, and a slide-over `StationDrawer` for timed/open sessions, pause/resume, add-time, atomic transfer, Wake-on-LAN, lock/restart, and popup messages.
- **Desk QR Portal (`/portal/`) & In-Client Snack Ordering**: Players scan desk QR codes (`?station=PC-01`) or order directly from the Kiosk launcher using Cash, UPI, or Member Wallet; staff receive instant WebAudio chimes and manage orders in the `LiveOrderTicketBar`.
- **6-Digit Prepaid Vouchers (`TGXXXX`)**: 1-click `+30m / +1h / +2h / +3h` or batch ticket generation, single-use atomic lock-screen redemption, and voiding with full audit history.
- **Hybrid WPF + WebView2 Kiosk Client**: Hardware-accelerated lock screen, game/app launcher (`InstalledAppsScanner` + `launcher-config.json`), bidirectional SignalR chat, CoreAudio `MasterAudio` control, and automated post-session cleanup (`scripts/Reset-Session.ps1`).
- **Shift Audit & SQLite Hot Backup**: Cash vs. UPI vs. Wallet reconciliation across top-ups, ticket sales, POS checkouts, and desk orders, voided transaction logs, and SQLite hot backup snapshot controls.
- **Indian Rupee (`₹` / `en-IN`) Locale & Packaging**: Full INR formatting across Counter OS, Desk Portal, and Kiosk Client, plus `build-release.ps1`, `build.ps1`, and rebranded `TopGServer` / `TopG Client` installers.

## 0.1.0 — Initial Foundation
- Core ASP.NET Core 8 server with SQLite WAL mode, SignalR `/hub`, UDP `:5001` discovery, and pro-rata tiered billing engine.
- Initial WPF customer client with Win32 low-level keyboard hook, standard-account lock-down policies, and staff exit (`Ctrl + Shift + F12`).
- Automated xUnit test suite covering pricing rules, session math, billing, vouchers, desk orders, shift reports, atomic transfers, and schema upgrades.
