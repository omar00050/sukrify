# Deployment on Ubuntu

Production deployment guide for Sukrify on a single Ubuntu VPS with Node.js, PM2, Nginx, HTTPS, SQLite backups, and update steps. For architecture and AI details see [ARCHITECTURE.md](./ARCHITECTURE.md) and [AI-READING.md](./AI-READING.md).

## Before you start

The example assumes:

- Domain: `sukrify.example.com`
- App directory: `/var/www/sukrify`
- Database: `/var/lib/sokra/sokra.db`
- Node process: `127.0.0.1:3000` behind Nginx

## 1. Base packages

```bash
sudo apt update
sudo apt install -y curl git nginx sqlite3 ufw
# Install Node.js 22 LTS from NodeSource (or use nvm)
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
sudo npm install -g pm2
```

## 2. Create the app user and data directories

```bash
sudo adduser --disabled-password --gecos "" sukrify
sudo mkdir -p /var/www/sukrify /var/lib/sokra /var/backups/sukrify
sudo chown -R sukrify:sukrify /var/www/sukrify /var/lib/sokra /var/backups/sukrify
sudo chmod 750 /var/lib/sokra /var/backups/sukrify
```

Copy/clone the repository into `/var/www/sukrify` and make the app user the owner.

Run the remaining application and PM2 commands as the `sukrify` user (for example: `sudo -u sukrify -H bash`) unless a command is explicitly marked as root/system-level.

## 3. Production environment

Create `/var/www/sukrify/.env` (owned by `sukrify`, mode `600`):

```dotenv
DATABASE_URL="file:/var/lib/sokra/sokra.db"
AUTH_SECRET="<openssl rand -base64 32>"
AUTH_TRUST_HOST="true"
AUTH_URL="https://sukrify.example.com"
NEXT_PUBLIC_APP_URL="https://sukrify.example.com"
PORT=3000
HOSTNAME="127.0.0.1"
ANALYTICS_SALT="<a different openssl rand -hex 32 secret>"
ADMIN_EMAILS="owner@example.com"
VAPID_PUBLIC_KEY="<npx web-push generate-vapid-keys --json>"
VAPID_PRIVATE_KEY="<same command>"
VAPID_SUBJECT="mailto:you@example.com"
OPENROUTER_API_KEY="<optional>"
GEMINI_API_KEY="<optional>"
OPENCODE_GO_API_KEY="<optional>"
OCR_OPENCODE_DAILY_LIMIT=20
OCR_OPENCODE_PER_IMAGE_LIMIT=3
```

- `DATABASE_URL` is absolute and outside the build directory.
- `NEXT_PUBLIC_APP_URL` is used at build time for metadata; set it before `npm run build`.
- `ANALYTICS_SALT` must be a new secret (at least 16 characters); changing it resets the ability to correlate hashed visitors across the change.
- `ADMIN_EMAILS` is a comma-separated allowlist for `/admin/analytics`. Leave it empty to disable admin analytics access entirely.
- AI keys are optional and independent; add `OPENROUTER_API_KEY`, `GEMINI_API_KEY`, and/or `OPENCODE_GO_API_KEY` to enable the corresponding fallback. `OCR_OPENCODE_DAILY_LIMIT` and `OCR_OPENCODE_PER_IMAGE_LIMIT` default to 20 and 3.
- Do not wrap values in extra quotes in a hosting panel. `src/lib/env.ts` rejects literal quote characters and validates the variables above before the build and at startup, naming the offending variable.
- `VAPID_*` enables Web Push. Generate a fresh pair with `npx web-push generate-vapid-keys --json`; leave all three empty to disable push.
- Binding to `127.0.0.1` keeps Node behind Nginx. Do not expose port 3000.
- Change the demo password or skip seeding in production.

## 4. Install, migrate, build

Run as the `sukrify` user:

```bash
cd /var/www/sukrify
npm ci                 # includes devDependencies; the build uses esbuild/tsx
npx prisma migrate deploy
# Optional demo data for a private staging instance only:
# npm run db:seed
npm run build          # Next.js + dist-server/server.cjs + public/sw.js
```

`NEXT_PUBLIC_APP_URL` is inlined by Next.js at build time. Make sure `.env` already points it at the public origin (for example `https://sukrify.com`) before running `npm run build`, otherwise canonical URLs and OG images will embed the old origin. Rebuild after changing the domain.

`prisma migrate deploy` applies the pending migrations, including `20261202204229_patient_date_format` (adds `Patient.dateFormat`, default `"MD"`) and `20261203020000_ai_usage` (adds the `AiUsage` counters). `npm run build` also copies OpenCV.js (~13 MB) into `public/opencv`, bundles the OCR workers into `public/ocr`, and validates that the runtime OCR assets exist; the service worker does not precache them.

## 5. Start with PM2

The build also compiles the custom server to `dist-server/server.cjs` with esbuild. The included [`ecosystem.config.cjs`](ecosystem.config.cjs) runs that compiled JavaScript file with plain Node, one fork instance. Production does not use `tsx`.

```bash
pm2 start ecosystem.config.cjs --update-env
pm2 save
pm2 startup systemd
# Run the sudo command PM2 prints, then:
sudo systemctl enable pm2-sukrify
```

`pm2 status` should show `dist-server/server.cjs` running under Node. If `dist-server/server.cjs` is missing, run `npm run build` before starting.

Check:

```bash
pm2 status
pm2 logs sukrify
curl http://127.0.0.1:3000/api/health
```

## 6. Nginx reverse proxy with WebSocket upgrade

Copy [`deploy/nginx.sukrify.conf.example`](deploy/nginx.sukrify.conf.example):

```bash
sudo cp deploy/nginx.sukrify.conf.example /etc/nginx/sites-available/sukrify
sudo sed -i 's/sukrify.example.com/your-real-domain.tld/g' /etc/nginx/sites-available/sukrify
sudo ln -s /etc/nginx/sites-available/sukrify /etc/nginx/sites-enabled/sukrify
sudo nginx -t
sudo systemctl reload nginx
```

The critical Socket.io settings are:

```nginx
proxy_http_version 1.1;
proxy_set_header Upgrade $http_upgrade;
proxy_set_header Connection $connection_upgrade;
proxy_read_timeout 3600s;
proxy_send_timeout 3600s;
```

The `map $http_upgrade $connection_upgrade` block must be present in the `http` context. The example includes it at the top of the site file. Keep the `/__internal/broadcast` deny rule.

## 7. HTTPS with Certbot

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d your-real-domain.tld
sudo certbot renew --dry-run
```

Certbot updates the Nginx server block for TLS and HTTP→HTTPS redirect. After confirming HTTPS, consider adding the HSTS line included as a comment in the sample.

## 8. Firewall

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
```

Do not open port 3000.

## 9. Daily SQLite backup

Install the backup script and schedule it:

```bash
sudo cp deploy/backup-sukrify.sh /usr/local/bin/sukrify-backup
sudo chmod 700 /usr/local/bin/sukrify-backup
sudo /usr/local/bin/sukrify-backup
```

Add to root's crontab (`sudo crontab -e`):

```cron
15 3 * * * SOKRA_DB_PATH=/var/lib/sokra/sokra.db SOKRA_BACKUP_DIR=/var/backups/sukrify /usr/local/bin/sukrify-backup >> /var/log/sukrify-backup.log 2>&1
```

The script uses SQLite’s `.backup` command (safe while the app is running), gzips backups, and removes files older than 14 days. Confirm by listing `/var/backups/sukrify`.

Restore procedure (stop the app first):

```bash
pm2 stop sukrify
gunzip -c /var/backups/sukrify/sukrify-YYYY-MM-DD_HH-MM-SS.db.gz > /var/lib/sokra/sokra.db
sudo chown sukrify:sukrify /var/lib/sokra/sokra.db
pm2 start sukrify
```

## 10. Updating the app

```bash
cd /var/www/sukrify
sudo -u sukrify git pull        # or rsync the release
sudo -u sukrify npm ci
sudo -u sukrify npx prisma migrate deploy
sudo -u sukrify npm run build
pm2 restart sukrify --update-env
```

Each build regenerates `dist-server/server.cjs` and `public/sw.js`; PM2 restarts the compiled artifact, not TypeScript. Existing installed clients receive the new service worker and show the “new version available” toast. Do not delete `public/sw.js` without rerunning the build.

`pm2 reload` is not used because this app intentionally runs a single fork instance.

### Upgrading from an earlier Sukrify release

This release adds four migrations:

- `20261202145725_insulin_type_archive` — adds `InsulinType.archived` and changes `InsulinDose` to `onDelete: Restrict`.
- `20261202152929_patient_uuid_ids` — rewrites existing patient IDs to UUID v4 and updates readings/insulin types. **Previously shared `/profile/<id>` URLs will stop working**; open each profile and regenerate its share link/QR after upgrading.
- `20261202153710_patient_timezone` — adds `Patient.timezone` with default `Africa/Cairo`.
- `20261202165543_analytics_and_signup_attribution` — adds the `Visit` analytics table and `User.signupUtm*` attribution columns.

Contributors and Web Push add:

- `patient_contributors_and_external_readings` — adds `Patient.contributionCode`/`contributionsEnabled`, `PatientContributor`, `Reading.addedById`/`externalStatus`, `InsulinType.proposed`, `ActivityLog`, `PushSubscription`, and the per-user notification preferences.

Apply them with `npx prisma migrate deploy` (ideally after a backup), then `npm ci`, `npm run build`, and `pm2 restart sukrify --update-env`. No manual SQL is needed. Existing users have no signup attribution; local browser data is migrated on read (missing timezone defaults to `Africa/Cairo`, missing archive flag to `false`).

Add `ANALYTICS_SALT`, `ADMIN_EMAILS`, and the three `VAPID_*` values to the production `.env` before restarting (or leave `VAPID_*` empty to disable push). `NEXT_PUBLIC_APP_URL` must be the real HTTPS origin before the build so canonical URLs, sitemap entries, and Open Graph images are correct.

## Production checklist

- [ ] `.env` has a new `AUTH_SECRET`, correct `AUTH_URL`, and `NEXT_PUBLIC_APP_URL`
- [ ] `DATABASE_URL` points outside the build directory and the file is writable by `sukrify`
- [ ] `ANALYTICS_SALT` is a fresh secret and `ADMIN_EMAILS` contains only intended admins
- [ ] Nginx proxies WebSocket upgrades on `/socket.io/` and blocks `/__internal/broadcast`
- [ ] HTTPS is active and the camera works in a mobile browser
- [ ] App installs over HTTPS; installed mode hides the install button/banner
- [ ] With the network disabled, cached public pages load; OCR still works in an already-open local batch tab
- [ ] Profile and batch pages are absent from the service-worker page cache
- [ ] A public viewer can enable notifications and receives a new-reading notification
- [ ] Footer attribution and PDF footer links are visible in Arabic and English
- [ ] `/sitemap.xml`, `/robots.txt`, `?lang=en`, and an OG image return 200 from the public origin
- [ ] A public profile response contains `X-Robots-Tag: noindex` and is absent from the sitemap
- [ ] Account export JSON/CSV works; a test account can be deleted with its password
- [ ] The admin analytics page loads for `ADMIN_EMAILS` and returns 404 for other accounts
- [ ] Demo seed was skipped, or the demo password was changed
- [ ] Backup cron ran once and a test restore was verified
- [ ] `curl /api/health` returns `{"status":"ok"}`
- [ ] UFW allows only SSH/HTTP/HTTPS

## Verification commands

```bash
npm run typecheck
npm test
npm run build
curl http://127.0.0.1:3000/api/health
curl -s http://127.0.0.1:3000/sitemap.xml
curl -s http://127.0.0.1:3000/robots.txt
curl -s "http://127.0.0.1:3000/about?lang=en" | grep '<html'
npx --yes lighthouse@11.7.1 http://localhost:3000/dashboard --only-categories=pwa
```

Manual smoke test after deployment:

1. Open the landing page in Arabic; switch to English and back, then open `/about?lang=en` directly.
2. Use `/dashboard` without an account to create a local profile and reading.
3. Create an account, migrate the local data, and verify the duplicate/skip summary.
4. Create a reading; open a second browser as a visitor; confirm the live toast/badge.
5. Enable viewer notifications, add a reading, and confirm the browser notification.
6. Open the share dialog, copy the URL, download the QR.
7. Generate both Arabic and English PDFs and confirm the timezone and footer on each page.
8. Upload a meter photo: confirm the green auto-detected quad, adjust a corner, then use the crop and verify the editable OCR row.
9. On a phone, test camera switching, torch, zoom, manual corner override, the “Auto detect” resume button, live reading, and auto-capture feedback.
10. Tap the confidence badge five times and verify the binary mask, digit boxes, and lit segments.
11. Run `npm test` and confirm the fixture accuracy line (the committed synthetic fixtures should report 5/5 value/date/time).
12. Install the app, open a local batch tab, go offline, and confirm OCR still runs in that open tab; then confirm a profile/batch page cannot be reopened from the cache.
13. Toggle the profile private and confirm the viewer is moved to the private page.
14. Visit a UTM link, create a test account, and confirm the campaign appears in `/admin/analytics`.
15. Export the test account to JSON and CSV, then delete it from account settings.
16. Log out and verify `sukrify-pages-*` caches are gone; confirm no profile page was cached before logout.
