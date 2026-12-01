# Private drafts and email persistence

Run `npm run db:migrate` for an existing database, or `npm run db:setup` only for a new/reset
installation. Both produce the same 23-table schema. Migrations 002 and 003 add tables without
altering published rows. Back up the database and uploads before deployment as usual.

## Draft endpoints

All requests require authentication. Drafts are visible only to their author. There is one draft
per author, kind and context. Task drafts use the group ID; submission drafts use the task ID;
announcement drafts use context `0`. Existing role, group and archive restrictions apply when
saving. Drafts may contain incomplete text; publication uses the normal validation rules.

| Method and path | Request / result |
| --- | --- |
| `GET /api/drafts/:kind/:contextId` | `null` or `{ id, version, updatedAt, data, files }` |
| `PUT /api/drafts/:kind/:contextId` | `{ data, version, id? }`; returns the saved draft |
| `DELETE /api/drafts/:kind/:contextId?version=N&id=M` | Discards the draft and attachments; 204 |
| `GET /api/drafts/submission/:taskId/files/:fileId` | Downloads an attachment, author only |

Kinds are `task`, `submission`, `announcement`. Data uses the form's field names:

- Task: `title`, `description`, `dueDate`, `isMilestone`, `assignedToStudentId`.
- Submission: `source`, `notes`.
- Announcement: `title`, `content`, `audience`, `groupId`, `groupRole` (or `targetRole`).

Send `version: 0` for the first save, then the returned `id` and `version` for subsequent saves.
A stale version or replaced ID returns 409 without overwriting the stored draft. Omitting version
allows unconditional saving; the app always sends it. Submission PUT accepts multipart form data:
JSON strings `data` and `retainFileIds`, `version`, optional `id`, and up to five `files` total
including retained attachments. Omitted `retainFileIds` keeps all existing files; `[]` removes them.

To publish, send the normal POST `/tasks`, `/submissions` or `/announcements` payload with
`draftId` and `draftVersion`. Submission publication also accepts `retainFileIds`. The record is
created and the draft consumed atomically; validation failure preserves the draft. Draft attachments
become submission files without re-upload. Task/group deletion also removes their staged attachments.
Drafts never enter the published task/submission lists, progress totals, feedback queues or reminders.

## Notification email delivery

GPMP delivers project notifications in the app. Password resets and calendar announcements that
supervisors explicitly send go directly through the configured SMTP service. The legacy
`notification_email_delivery` table retains prior delivery records for reference. Current in-app
notifications, password resets and calendar announcements create no outbox rows.

## Verification

`npm run test:database` requires `TEST_DB_PORT` pointing to a disposable local MySQL/MariaDB instance
(optional `TEST_DB_USER` / `TEST_DB_PASSWORD`). It creates and removes unique temporary databases
and an isolated upload directory. It checks repeatable upgrades, fresh/upgraded schema parity,
draft permissions, conflicts, attachments and publishing, then runs the existing API smoke suite.

`npm run test:email` requires `TEST_DB_PORT` pointing to a disposable local MySQL/MariaDB instance
(optional `TEST_DB_USER` / `TEST_DB_PASSWORD`). It verifies in-app notifications create no email jobs
and legacy email entry points leave queued records untouched. The test makes no SMTP connections.

With the same database setting, `node scripts/event-email-announcement-test.js` uses a stub transport
to check supervisor opt-in, group recipients, partial failure, and in-app reminders.

`UPLOAD_DIR` optionally changes the upload location; normal installations continue using `uploads/`.
Include that directory in backups when configured.
