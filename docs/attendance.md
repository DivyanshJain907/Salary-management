# Attendance module

The attendance module is isolated from the existing payroll records and salary calculations.

## Current scope

- `/attendance` is an admin-only configuration, employee-access provisioning, and verification-review dashboard.
- `/employee/attendance` provides employee sign-in using the existing employee record `_id` and an admin-provisioned password.
- `/attendance-manager` is a separate attendance-only login. Set `ATTENDANCE_MANAGER_PASSWORD` in the local or deployment environment; its session can read attendance and basic employee names/roles, and record or edit attendance, but cannot access payroll or admin APIs.
- Changes made by the attendance manager create unread admin notifications, which appear in the payroll navbar and are marked read when opened.
- Admin pages and administrative API handlers require the payroll session on the server. Employee attendance and login remain separately protected by the employee session.
- The payroll dashboard's `Attendance & leave` calendar lets an admin edit an existing employee/date status and its reason/note.
- `AttendanceBranch` stores the configurable branch, geofence, shift, and policy settings.
- `AttendanceEvent`, `AttendanceVerification`, and `FaceEnrollment` are isolated attendance collections.
- GPS coordinates are intentionally blank on first use. An administrator must enter both coordinates before GPS checks can be enabled.
- GPS distance must be calculated on the trusted backend with the Haversine formula.
- The face verification provider currently fails closed with `service_unavailable`. No face match, liveness result, embedding, or model weight is faked.
- Set `FACE_VERIFICATION_ENDPOINT` and `FACE_VERIFICATION_API_KEY` only for a reviewed, commercially licensed provider.
- The provider endpoint receives the bound employee ID, event type, session ID, random challenge, fresh selfie, and approved reference image. It must return `verified`, `failed`, `inconclusive`, or `manual_review`, plus face and liveness statuses.

## Required before employee check-in

1. Define the existing employee authentication contract and the stable employee ID it supplies.
2. Configure branch coordinates in `/attendance`.
3. Decide and record grace-period and half-day policies.
4. Review the code, pretrained weights, and dependencies of a face-recognition and anti-spoofing provider for commercial deployment. Implement it behind `FaceVerificationProvider` only after licensing and security review.
5. Add a privacy notice, consent flow, retention/deletion job, rate limiting, and administrator approval workflow before activating biometric enrollment.

Employee authentication extends the existing session approach with a role-specific signed cookie. It does not create duplicate employee records or accept a client-supplied employee ID for attendance requests.

## Automatic absence

At 11:59 AM Asia/Kolkata, employees without an attendance record for that date are marked `Absent`, except on the configured weekly store-closure day. Existing manual or verified attendance records are preserved. After the cutoff, only an administrator may correct an attendance record.

- A local/self-hosted Node.js server runs the scheduler through Next.js instrumentation while the server is running. An employee profile request after the cutoff also triggers an idempotent backfill for that date.
- Vercel deployments use the daily cron in `vercel.json` (06:29 UTC = 11:59 AM IST). Set a strong `CRON_SECRET` environment variable in the deployment; the scheduled endpoint rejects requests without its matching bearer token.
- Configure the weekly store-closure weekday in `/attendance` under **Branch and shift**. Until configured, automatic absence processing continues every calendar day. On the selected weekday, it creates no automatic `Absent` records.
- Names shared by multiple employee records are skipped because the legacy attendance record key is employee name plus date; the scheduler reports the number skipped without logging employee names.
- The employee attendance page refreshes its history after the daily cutoff. Payroll deduction formulas are unchanged.
- Employees can check in only once per IST calendar day. A same-day admin `Present` record also counts as an attendance check-in and permits employee check-out, which still requires GPS and face verification. Employee check-in and check-out are unavailable from 11:59 AM IST onward. The server enforces these rules; attendance corrections must be saved by an administrator. Check-out is shown and accepted only after a verified employee check-in or a same-day admin `Present` record.

## Model and image-retention policy

Raw selfies and video are not stored by the current foundation. `FaceEnrollment.representationCiphertext` is excluded from normal queries and must remain encrypted if a reviewed provider is added. Do not log raw images, embeddings, passwords, or provider credentials. Define a documented retention period and deletion process before collecting biometric data.

## Rollback

The automatic absence behavior can be disabled by removing its Vercel cron and local instrumentation scheduler. Existing payroll formulas and employee records remain unchanged.
