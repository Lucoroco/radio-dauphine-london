# Radio Dauphine London | Members Portal

The public directory remains at /members.html. The menu points to /members or /dashboard. The lightweight menu cookie is only a navigation hint. All private reads and writes go through the authenticated /api/portal handler. Public assets are built separately, with no server modules, SQL or test files in the static output.

## President workflow

1. Activate the president account privately and choose a unique password of at least 12 characters.
2. Open Members. Search for an existing person before using Add member. A directory profile alone cannot sign in.
3. Edit the profile to add the login email and one or more roles. Separate different shows or divisions with a slash. Every member can be invited independently of their roles. Optional permissions allow booking access, studio review, equipment review or announcements.
4. Choose Create dashboard. Verify the email address before creating the invitation; send it with the email draft or automatic mail delivery if configured. It expires after 24 hours and can be used once. Never send or collect passwords. Reset login revokes the existing password, link and sessions. Editing an email also clears the login. Disable account keeps the record and history.
5. Check Requests to approve, request changes, reschedule or decline. Use Resources for confirmed bookings and PDFs. Add actual stock under Equipment and real studio rules under Settings. Hours and venue are provisional. A booking in the portal does not grant permission to enter EY.
6. Only the president sees the full directory. Other signed-in users see the Board contacts for meetings and a shared availability grid. Request details are limited to the owner, meeting host, president or explicitly delegated reviewer.

## Environments

Keep Preview and Production separate. Preview is for testing. Vercel deployment authentication may restrict who can open previews. The portal does not bypass this control. On the portal-preview branch, the branch URL and deployment URL are accepted from the Vercel system environment. Use the same host for login and subsequent visits.

For a new environment create a dedicated PostgreSQL database. Use Node 24, npm ci and npm run setup from a private terminal with DATABASE_URL (direct schema owner connection), PRESIDENT_EMAIL and PORTAL_ORIGIN (canonical HTTPS origin without a trailing slash). It creates the schema and prints the initial one-time link only for a new or still-invited president. Do not put that command in deployment logs. It never resets an active president. No directory samples or passwords ship in source control.

Use a separate application login with USAGE on the rdl schema, SELECT, INSERT, UPDATE, DELETE on its tables and USAGE, SELECT on its sequences. Store its pooled DATABASE_URL in Vercel as a secret scoped to the intended environment. Never expose it to client-side code. Set PORTAL_ORIGIN in Production. Confirm the settings before enabling a public rollout. Keep schema owner credentials outside the web app.

## Operational checks

- npm run dev serves http://localhost:3811 for development. Use only a separate local database.
- For tests, prepare a completely empty disposable local PostgreSQL database, apply server/schema.sql once, then set DATABASE_URL for that database and RDL_DISPOSABLE_TEST=yes. Clear all mail and calendar variables. Run npm test. The tests insert fictional accounts and requests. Destroy only the temporary test database afterwards.
- In the browser check login, mobile menu, role changes, an overlapping recording, a PDF, sign-out and disabled access. Verify that /members.html still shows the public directory and that no public pages are missing. Run node scripts/build-static.mjs after changing shared assets.
- Never commit .env files, private links, contact lists or real fixtures. Set a retention period for participant details and review access before each term. Transfer the president flag only via a verified owner migration with old sessions revoked.

## Optional integrations

In-app notifications and the internal 24-hour reminder work without mail credentials. While open, the dashboard and calendar refresh every minute when no form is active. The database enforces overlaps and all times are in Europe/London. Google Drive is out of scope.

Resend requires RESEND_API_KEY and MAIL_FROM for a verified sender. Set the president’s profile email to route alerts to a different address. Google Calendar requires GOOGLE_CALENDAR_ID and GOOGLE_SERVICE_ACCOUNT_JSON for a dedicated calendar with event write access. Calendar entries contain only a private recording reference and times. Enable integrations only after checking recipients and testing delivery on a private calendar.

For email reminders and retrying failed external deliveries, set a long random CRON_SECRET and schedule authenticated GET requests to /api/portal?worker=1 with the Authorization header set to Bearer followed by that secret every few minutes. The worker must run on the intended deployment. No schedule is provisioned automatically. Check the retries count in Settings. Existing requests are not backfilled when enabling a new integration.

## Read-only design preview

The dedicated portal-preview Vercel branch also ships /portal/preview.html, a visual walkthrough using entirely fictional members, recordings and equipment. Switch between President and Member at the top. All mutations are blocked before fetch, and the demonstration cannot sign in to a real account or generate a real confirmation. Production and other preview builds exclude the demonstration files. The actual portal remains invitation-only and all authorisation is enforced by the server.

The 32 directory profiles in the Neon preview have no activated logins. The president profile has the personal login email but no credential or active invitation. Only when the president's activation is authorised, use the private setup procedure above to create a one-time invitation for that existing profile.

To check the demonstration locally, install Python Playwright, start the dev server and run python tests/preview-browser.py. Use a disposable environment for authenticated browser tests.

### Member directory and invitations
All 32 initial profiles can be stored without activating access. The president is the only account administrator. Enter and verify the member's email and role, then choose **Create dashboard** to generate a single-use invitation (24 hours). Member accounts choose their own passwords; role changes preserve login access but apply the new permissions immediately. Changing the email invalidates old credentials and sessions. The president's own account is prepared separately, not automatically invited.

All active accounts may consult the studio calendar and resources, and request a meeting with the Board. Board members and Heads of Show can request studio/equipment; other members require the separate booking grant. Review rights are independent. If MAIL_FROM and RESEND_API_KEY are configured with a verified sender, the administrator can explicitly create and email the invitation. Otherwise the UI offers a private email draft or copy link. No invitation links are kept in the mail job queue.

### Dedicated Google resources
The member and Executive Board Drive folders are separate and private on the association president’s Google account. The portal returns the Board link only to Board roles, and Google sharing permissions remain independently enforced. The calendar RDL - Studio Bookings uses Europe/London. Its calendar ID for GOOGLE_CALENDAR_ID is a5511179fe98393f6bae5b593ff5ac4c73f30aefeb64452628221f61d2310de7@group.calendar.google.com. A dedicated Google service account must be granted event access only on this calendar, then GOOGLE_SERVICE_ACCOUNT_JSON must be configured privately in Vercel. No Drive file is copied into the portal.

### Profile completion and password management
The president can save a directory profile alone or choose **Save & prepare invitation**. For a directory account, **Create dashboard** directly creates an editable email preview. **Send email** sends server-side via Resend and never opens a mail client; an error keeps the draft available. A new invitation revokes previous invitations. The president can set a temporary password of at least 12 characters for another member. Old sessions are revoked, and the member must choose a new password before accessing any workspace data. Password hashes are never returned or recoverable. Members can edit their own optional age, gender and resized profile photo, or skip first-login profile completion permanently. These fields are kept private to their own session. The additive schema migration in server/schema.sql must be applied before deploying this version.
Confirmed appointments appear in the internal calendar for the president and participants, plus the private RDL Google Calendar without blocking studio time.

### Workspace interface
The dashboard prioritises the current account's tasks; the president has a pending review panel and metrics. The calendar date jump and next 90-minute slot are advisory, with all bookings still checked by the server. Confirmed sessions may be exported to a personal calendar as an ICS file. New studio requests use a four-step form. Requests can be searched and filtered by type. My team & show uses existing assignments and the already authorised request snapshot, not other members' private data. Announcements uses the existing single active announcement. Analytics uses confirmed booked hours, not completed recordings, and supports browser print/PDF.
The web manifest makes home-screen installation available on supporting browsers. No offline private-data cache, push permissions, or new paid services are enabled. Calendar/Resend configuration labels report presence of credentials only. No recurring worker is provisioned in this change, and no database migration is required.

### Mobile PWA and Web Push
The public pages and authenticated portal link to a single manifest. On phones, an install card offers the native Android install prompt where available, or device-specific instructions (iOS requires Add to Home Screen). Dismissal is remembered for a week. The installed app starts at /dashboard and requests notifications only on an explicit tap after sign-in. There are no notification preference switches in the portal; OS permissions remain under the user's control.

Apply server/push-schema.sql on the live portal database before deploying, and grant the runtime database role SELECT, INSERT, UPDATE, DELETE on the two new tables. The server generates one VAPID keypair per site origin on first use; the private key stays in the server-only database table and only the public key is returned to signed-in members. No additional notification provider or account is required. Preview installations are separate from production installations.

Notifications are generic and carry no member names or private request details. Delivery uses the existing durable jobs queue, validates the push-provider endpoint and removes invalid subscriptions. Sign-out, account disablement and password resets revoke affected device subscriptions. The service worker never caches authenticated content.

The existing CRON_SECRET-protected worker has a daily 08:00 UTC Vercel Cron configuration for production. The Hobby plan cannot guarantee exact 24-hour delivery; the scheduled worker processes push reminders within a 12-hour window either side of their target (and request-driven delivery processes due jobs). Preview cron jobs do not run automatically; test individual event delivery on a real installed app, and verify CRON_SECRET is set in production before launch. The production portal database must include the push migration and remain separate from the preview database.

**Installation on protected preview deployments:** manifests use `crossorigin="use-credentials"` even on the same origin so Chrome can fetch them with an authenticated preview session. Chrome's native Install button is offered only after Chrome emits `beforeinstallprompt`; otherwise the card explicitly offers installation help. Preview deployment protection may still prevent Android from minting a WebAPK; keep Vercel protection intact unless the owner explicitly approves a preview-domain exception, and verify on a physical Android device.

### Equipment QR labels and direct messages
Before deploying this feature, apply the additive migration `server/operations-schema.sql` to the intended portal database and grant the runtime role read/write on its four tables and usage on their three serial sequences. No existing records are removed or modified. Do not deploy the code to a database without this migration.
The equipment manager generates one persistent, printable label per physical unit from Equipment → QR labels. Scan equipment uses the local device camera (native barcode detection with a lazy-loaded local jsQR fallback); entering the printed code is also supported. Members check out their own approved reservation from 30 minutes before its start until its end, and check in individual borrowed units. Equipment managers may collect/return on behalf of other members. The last unit returned closes the request. QR-enabled stock cannot be manually marked collected, and an outstanding scanned unit must be scanned back in. Previously manually collected, untagged loans retain the existing manual return path. Reports block the individual unit from new check-outs until resolved by an equipment manager. Loan history is restricted to that borrower and the equipment manager.
Messages are private one-to-one conversations with active accounts; recipients are verified server-side and neither the president nor another member can query messages between other accounts. History is paginated, with unread totals and automatic updates every 12 seconds while the panel is visible. Push notifications carry only a generic message, never its body. The browser does not cache private messages, and no new service accounts or paid providers are required. The demo-data page remains read-only. Verify camera permission and the installed PWA on actual Android and iOS hardware.

### Member portal URL

The `portal-preview` deployment uses `https://www.rdl-dauphine.co.uk` as the canonical address for member invitations, password resets and automatic email links, including when an administrator opens a Vercel deployment alias. Request origin checks and Web Push registrations remain tied to their actual host. Production keeps its own `PORTAL_ORIGIN`; use that setting for local setup outside Vercel. Devices that installed an app from a Vercel alias must install it from the canonical domain and enable notifications there.
