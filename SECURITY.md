# Security

- **Trusted LAN operation:** The Top G server speaks plain HTTP (`TCP 5000`) and UDP broadcast discovery (`UDP 5001`) for a trusted local cafe network. Do **not** expose port 5000 directly to the public internet.
  To reach the Member / Desk QR Portal (`/portal/`) from outside the cafe (or to enable Google Sign-In), place the server behind an HTTPS reverse proxy such as a Cloudflare Tunnel and restrict `/api/admin/*` and `/` to LAN-only access.
- **Protect shared secrets:** Keep `Cafe:AdminKey` and `Cafe:ClientKey` (`appsettings.json`) private. Anyone with the admin key has full Counter OS control (sessions, billing, remote commands, backups). The installer auto-generates 24-character random keys on fresh installs.
- **Least-privilege customer account:** Customer PCs must run under a **Standard (non-admin)** Windows account (`install-client.ps1 -SetupCustomer`). The lock-down policies, read-only `C:\TopG\Client` ACLs, Win32 keyboard hook, and `TopG Client` watchdog stop casual tampering, not an administrator with physical access.
- **Offline-first guarantee:** Counter OS (`server/wwwroot/`), Desk Portal (`/portal/`), and the Kiosk UI (`client/Ui/wwwroot/`) bundle all assets locally with zero external CDN dependencies.
- **Reporting vulnerabilities:** Report security issues privately via GitHub **Security advisories** rather than opening a public issue.
