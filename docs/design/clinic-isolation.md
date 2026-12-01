# PostgreSQL clinic isolation

The database boundary is an independent practice workspace. It can contain several branches. Within a practice, MedBook also checks the staff member’s role, practitioner identity and branch assignment when opening diaries or exporting visits.

## How a clinic request reaches its records

1. The web app opens a transaction on the clinic database login and passes the opaque MedBook session token to PostgreSQL for that transaction.
2. PostgreSQL resolves the token to a live session, active account and workspace. For a linked patient account, it also checks the home account. An absent, expired or revoked session sees zero private rows.
3. Row-level security filters reads and checks writes against that workspace. Appointment details, reminders, preferences and payments also check patient ownership. Slot availability exposes the occupied time needed to avoid double booking.
4. Switching clinics checks the patient’s existing membership and replaces the session. Each clinic retains its own patient record and diary. The switcher can list the names of practices the patient has joined.

Clinic requests use a non-owner login without role management or RLS bypass. A separate service login handles credential issuance, published directory queries, payment callbacks and authorized platform work. Reminders use a third login with explicit job permissions. The embedded local launcher provisions all three. The schema owner runs migrations and prepares fictional data. PostgreSQL table owners and privileged roles require separate operational controls. [Migration](../../db/019-clinic-isolation.sql) · [PostgreSQL row security](https://www.postgresql.org/docs/18/ddl-rowsecurity.html)

The review server uses the clinic login for `DATABASE_URL` and `MEDBOOK_CLINIC_DATABASE_URL`. It supplies the service and worker credentials separately through `MEDBOOK_SERVICE_DATABASE_URL` and `MEDBOOK_WORKER_DATABASE_URL`. Only disposable test and fixture tools receive the additional fixture owner connection.

## Repeat the review locally

| Command | What it exercises |
| --- | --- |
| `npm run test:clinic-isolation` | Two independent practices using identical staff and branch IDs. Checks unfiltered reads, updates, deletes, inserts, attempts to move a row, SQL bulk export, invoice items, CSV and print diary rows for six staff accounts, patient switching, connection reuse and the reminder worker. |
| `npm run build` followed by `npm run test:patient-registration` | Two patients verify their email, book from a phone and open their visit details. A shared patient changes clinics. Staff open their dashboards and download each clinic’s diary in both formats. |
| `npm test` | The broader booking, payments, reception, governance and identity regression suite, including clinic isolation. |

The focused suite opens real PostgreSQL connections as the clinic and worker logins. Its fixture owner creates the two practices. The browser suite uses a disposable loopback database and local email previews. [Database tests](../../tests/clinic-isolation.test.ts) · [Browser journey](evidence/patient-registration.cjs)

All 103 database and domain tests passed. In the browser, both practices downloaded their own CSV and print diaries for all three staff roles. The shared patient could download only their own calendar entry in the selected practice. Three cold mobile checkouts reached Largest Contentful Paint in 2.13, 2.05 and 2.22 seconds. A fresh cluster restored all 25 fictional appointments, 25 payments and 50 notifications, and the patient, doctor and admin could read the same restored visit. [Recorded results](evidence/clinic-isolation.json)

Two load rehearsals each submitted 24 bookings with six patients at once. All receipts were distinct and a lost acknowledgement recovered the original booking. The 95th-percentile booking response took 1,002 ms and 1,643 ms, above the 1,000 ms pilot target. Directory and appointment reads met their 500 ms target in both runs. All three additional cold request-to-book checkout measurements came in below 2.5 seconds. [Load and mobile measurements](evidence/clinic-isolation.json)

## Release review

Before promoting the change, verify the three runtime logins and their grants in the intended environment, repeat the two-clinic rehearsal there and obtain independent security sign-off. A clean-cluster restore must recreate the role groups before restoring database policies and privileges. The local restore rehearsal follows that order. [Release checklist](release-qa.md) · [Restore rehearsal](evidence/release-restore.cjs)
