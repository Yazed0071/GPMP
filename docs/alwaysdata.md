# Deploy GPMP on alwaysdata Free

## Current deployment

Live site: https://gpmp.alwaysdata.net (deployed December 1, 2026).

- Account: `gpmp`; Node.js 24; MariaDB database: `gpmp_app`.
- Application: `/home/gpmp/gpmp`; uploads: `/home/gpmp/gpmp-uploads`.
- Startup: `node /home/gpmp/gpmp/src/server/server.js`.
- HTTPS redirection is enabled and the site's idle time is `0`.
- The observed HTTP proxy peer is `::1`; the private environment uses `TRUST_PROXY=::1`.
- The database has all 26 schema tables. The 17 sample users were removed after a database and uploads backup.
- One fresh administrator remains: `gmpm2027@gmail.com`. Administrators create new users; there is no public registration.
- Existing groups, projects and files remain.
- Gmail SMTP is configured for `gmpm2027@gmail.com` over TLS on port 465, and SMTP authentication is verified.
- SMTP remains configured for password-reset links and supervisor calendar emails explicitly selected at creation. Automatic notification emails are disabled; the hosted database also blocks legacy queued sends. In-app notifications remain enabled.
- The requested test notification was accepted by Gmail on its first attempt and recorded as `sent`; no pending or failed deliveries remained during verification.
- The administrator's Add User password exception is active after the December 1 restart. A live authenticated check with a simple password reached duplicate-email validation; blank passwords remain rejected. The updated frontend and health check passed, with no users created or deleted. The isolated integration checks (29) and production build also passed.
- The administrator Delete button and API are active after the December 1 restart. Live checks verified the new endpoint rejects invalid IDs, denies unauthenticated access, and serves the updated frontend. Isolated deletion tests and the production build passed. No real account was deleted during live verification.
- The 4-point GPA correction was uploaded on December 1. The form now shows and validates 0 to 4; the backend needs a site restart to activate the same limit. All 39 account checks and the build passed. Existing hosted GPAs were within range and were not changed.
- The supervisor request workflow, chat attachments/message editing, and optional calendar email checkbox were uploaded on December 1. Backend activation needs a site restart. Migrations 004–006 were applied after SQL/upload/code backups, preserving every existing group assignment. The request period starts closed; administrators open/close it manually.
- Validation: 247 smoke checks, 12 database checks, focused request/chat/email tests, and production build passed. No real user was deleted, group reassigned, or test email sent during this deployment.
- The working copy is `C:/Users/yyaaz/OneDrive/Desktop/GP2/main/GPMP`; all changes remain uncommitted.

The application and database run on alwaysdata, independently of the local PC. Hosting passwords
and the token signing secret are stored only in the private server environment, outside Git.

## Deployment procedure

The presentation site uses fresh sample users and files. Keep SMTP unset while using fictitious
demo email addresses. Public demo credentials are intentional for this presentation site; create
private accounts and remove the sample accounts before using it for real student information.

## Prepare the upload

Build the client with `npm run build`. Upload a release containing `dist/`, `src/server/`,
`database/`, `package.json`, and `package-lock.json`. Do not upload `.env`, `.git`, backups,
`node_modules`, or the contents of the local `uploads/` directory. Install Linux dependencies on
the host with `npm ci --omit=dev --no-audit --no-fund`.

## Hosting configuration

Use the Free plan and its assigned `ACCOUNT.alwaysdata.net` address. Select Node.js 24 in
Environment > Node.js. Create a MariaDB database and dedicated database user in the dashboard.
The database/user names and database hostname must be copied exactly from the dashboard.

Upload the application to `/home/ACCOUNT/gpmp`. Configure a Node.js website with command
`node /home/ACCOUNT/gpmp/src/server/server.js` and working directory `/home/ACCOUNT/gpmp`.
Use these process environment settings (replace the capitalized placeholders):

```dotenv
APP_ENV=production
CLIENT_URL=https://ACCOUNT.alwaysdata.net
DB_HOST=HOSTNAME_FROM_DASHBOARD
DB_PORT=3306
DB_NAME=DATABASE_FROM_DASHBOARD
DB_USER=DATABASE_USER_FROM_DASHBOARD
DB_PASSWORD=PRIVATE_DATABASE_PASSWORD
JWT_SECRET=NEW_RANDOM_SECRET_AT_LEAST_32_CHARACTERS
UPLOAD_DIR=/home/ACCOUNT/gpmp-uploads
SMTP_HOST=
DISABLE_EMAIL_DELIVERY=1
```

Store credentials in the hosting settings or a private server `.env` file with mode `600`.
Do not copy the local `.env`. Let alwaysdata supply `IP`/`HOST` and `PORT`; the application reads
them directly. Verify the actual reverse-proxy socket address, then set `TRUST_PROXY` to the
appropriate exact address/CIDR. `loopback` is appropriate only when the proxy peer is loopback.
Do not use an unrestricted proxy trust setting.

## Initialize and verify

With the same database environment available in the remote shell, run:

```sh
npm run db:init -- --demo
```

This requires an empty database, creates all 26 tables, and generates fresh demo files. It refuses
to reset an existing database. For later deployments use `npm run db:migrate`, which preserves data.
Never run `db:setup` to upgrade the hosted site.

Enable HTTPS redirection in the site settings. Check `/api/health`, sign in using a sample account,
and verify role permissions, a saved draft, an upload/download and live chat. Do not run the full
smoke suite on a site holding real records; it is intended for disposable seeded test databases.

The free account's disk quota covers code, dependencies, database and uploaded files. Monitor
usage before large video uploads. Site processes stop after inactivity by default. If appropriate,
set the site's Idle time to `0`; platform restarts can still interrupt background jobs. Notifications
are queued durably, but reminders/retries are not guaranteed to execute while the web process is down.

## Email after hosting

Configure a real sender and recipient addresses before enabling SMTP. For Gmail this normally
requires an eligible account with two-step verification and an app password. Verify SMTP login
without sending mail first. Enable the delivery worker only after checking pending recipients;
old preview records are not sent automatically. Send a test message only when the user requests it.

References: [Node.js configuration](https://help.alwaysdata.com/en/docs/web-hosting/languages/nodejs/configuration/),
[HTTP proxy headers](https://help.alwaysdata.com/en/docs/web-hosting/sites/http-stack/),
[idle process behaviour](https://help.alwaysdata.com/en/docs/web-hosting/sites/misc/).
