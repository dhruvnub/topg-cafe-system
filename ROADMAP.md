# Roadmap

Status of completed and planned work for **Top G Gaming Cafe OS**.

## Shipped in 1.0.0
- [x] **In-client & Desk QR snack ordering** (`/portal/?station=PC-01` + WebView2 kiosk ordering) with live stock sync, WebAudio chimes, and counter delivery/cancel controls.
- [x] **6-digit prepaid vouchers (`TGXXXX`)** with 1-click generation, atomic redemption, and void audit.
- [x] **Shift Audit reconciliation** (Cash vs. UPI vs. Wallet breakdown across top-ups, vouchers, POS, and desk orders).
- [x] **Automated post-session cleanup** (`scripts/Reset-Session.ps1`) for Steam, Riot/VALORANT, Discord, browsers, Desktop/Downloads, audio, and display refresh rate.
- [x] **Console & Sim station tracking** (`PS5-01`, `SIM-01`) alongside PC stations on the Floor Map.
- [x] **SQLite Hot Backup UI** in Shift Audit (`POST /api/admin/backup`, `GET /api/admin/backups`) + interactive Vercel showcase mode.

## Next
- [ ] **Per-user staff accounts** with role-based permissions (Cashier / Manager / Owner) and operator attribution in audit logs.
- [ ] **Built-in HTTPS / local CA provisioning** in `install-server.ps1` for encrypted LAN traffic.
- [ ] **Scheduled automatic SQLite snapshots** with configurable retention and off-machine sync.
- [ ] **Entity Framework Core migrations** to replace the lightweight `Schema.Upgrade` helper.
- [ ] **Unit-tested client controllers** by decoupling Win32 hooks and WebView2 bridge behind interfaces.

## Later
- [ ] CSV / PDF shift & GST invoice export.
- [ ] Multi-branch aggregation and optional cloud telemetry.
- [ ] Signed MSI / Inno Setup graphical installer wizard.

## Known limitations
See [docs/DECISIONS.md](docs/DECISIONS.md#known-limitations).
