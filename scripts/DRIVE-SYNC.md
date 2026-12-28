# RDL Drive sync (preview only)

This script is deliberately read-only until approved. It never shares the
RDL root, Shows parent, or other personal Drive folders.

1. In Vercel, add a sensitive Preview variable for branch `portal-preview` named
   `RDL_DRIVE_SYNC_KEY`. Use a random secret of 32 or more characters (for
   example, generate locally with `openssl rand -hex 32`). Redeploy the preview.
2. Open https://script.google.com/ under the Google account that owns RDL Drive.
   Create a project and paste `scripts/rdl-drive-sync.gs` into Code.gs.
   In Services (+), add Drive API v3. In Project Settings > Script Properties,
   add the same `RDL_DRIVE_SYNC_KEY`. Do not send it to anyone or commit it.
3. Run `previewIdentities` and authorize the requested Google permissions.
   This creates an approval tab in the private registration spreadsheet.
   Review the name and personal email matched to each active portal member,
   entering YES only for a verified match. Missing/ambiguous names must be
   corrected in the source registration records before approval.
4. Run `previewDriveAccess`. Review adds/updates/removals and any conflicts.
   Resolve manual or inherited permissions separately; the script refuses
   to grant access if unexpected permissions exist.
5. Set script property `RDL_APPLY=YES`, run `syncDriveAccess`, verify the
   folder permissions, then optionally set `RDL_REVOKE=YES` to allow removal
   of grants created by this script when a member loses access. Run
   `installDriveSync` to reconcile every six hours.
6. Stop automatic changes by deleting the trigger or setting RDL_APPLY to NO.

The president remains the owner. Head of Show grants are editor permissions
on the assigned show only. Board and team members receive their relevant
folders; active members get read access to common resources. Inactive
accounts are excluded. Google Drive editor is not ownership.
