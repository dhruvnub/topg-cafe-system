# Google Sign-In for the Member Portal (Optional)

Google only allows OAuth sign-in from a secure (**HTTPS**) origin, so a plain `http://192.168.x.x:5000` LAN address will not work for Google Sign-In.

1. Make `/portal/` reachable over HTTPS, for example with a Cloudflare Tunnel pointing to `http://localhost:5000`.
2. In Google Cloud Console, create a project and go to **APIs & Services > Credentials > Create credentials > OAuth client ID** (Web application).
   Add your HTTPS origin under **Authorized JavaScript origins**.
3. Copy the **Client ID** into `C:\TopG\Server\appsettings.json`:
   ```json
   "GoogleClientId": "1234567890-abc.apps.googleusercontent.com"
   ```
4. Restart the Windows service:
   ```powershell
   Restart-Service TopGServer
   ```
5. Open `https://your-hostname/portal/`. A Google sign-in button appears. New Google accounts are created as `Member` tier; players can set a PC password inside the portal ("Change Password", leaving the old password blank).

> **Security note:** Never expose the Counter OS admin dashboard or `/api/admin/*` to the public internet. Only publish `/portal/` and `/api/portal/*` behind your HTTPS tunnel.
