# Radio Dauphine London | Members Portal

The public directory remains at /members.html. The menu points to /members or /dashboard. The lightweight menu cookie is only a navigation hint. All private reads and writes go through the authenticated /api/portal handler. Public assets are built separately, with no server modules, SQL or test files in the static output.

## President workflow

1. Activate the president account privately and choose a unique password of at least 12 characters.
2. Open Members. Search for an existing person before using Add member. A directory profile alone cannot sign in.
3. Edit the profile to add the login email and one or more roles. Separate different shows or divisions with a slash. Only Executive Board, Head of Team and Head of Show enable a login in this version. Optional permissions allow individual delegation of studio review, equipment review or announcements.
4. Choose Create login, then Generate link. Share it directly with that person through a private channel after verifying their identity. It expires after 24 hours and can be used once. Never send or collect passwords. Reset login revokes the existing password, link and sessions. Editing an email also clears the login. Disable account keeps the record and history.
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

Resend requires RESEND_API_KEY and MAIL_FROM for a verified sender. Set PRESIDENT_NOTIFICATION_EMAIL to route alerts to a different address. Google Calendar requires GOOGLE_CALENDAR_ID and GOOGLE_SERVICE_ACCOUNT_JSON for a dedicated calendar with event write access. Calendar entries contain only a private recording reference and times. Enable integrations only after checking recipients and testing delivery on a private calendar.

For email reminders and retrying failed external deliveries, set a long random CRON_SECRET and schedule authenticated GET requests to /api/portal?worker=1 with the Authorization header set to Bearer followed by that secret every few minutes. The worker must run on the intended deployment. No schedule is provisioned automatically. Check the retries count in Settings. Existing requests are not backfilled when enabling a new integration.

## Read-only design preview

The dedicated portal-preview Vercel branch also ships /portal/preview.html, a visual walkthrough using entirely fictional members, recordings and equipment. Switch between President and Member at the top. All mutations are blocked before fetch, and the demonstration cannot sign in to a real account or generate a real confirmation. Production and other preview builds exclude the demonstration files. The actual portal remains invitation-only and all authorisation is enforced by the server.

The 32 directory profiles in the Neon preview have no activated logins. The president profile may be prepared without an email or credential. Only when the president's activation is authorised, use the private setup procedure above to create a one-time invitation for that existing profile.

To check the demonstration locally, install Python Playwright, start the dev server and run python tests/preview-browser.py. Use a disposable environment for authenticated browser tests.
