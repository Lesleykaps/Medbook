# MedBook V2 permissions

| Action | Guest | Patient | Practitioner | Platform administrator |
| --- | --- | --- | --- | --- |
| Read published catalogue | Yes | Yes | Yes | Yes |
| Create booking | Verified guest contact | Own account | No privileged shortcut | No privileged shortcut |
| Read/change appointment | One booking after proof | Own bookings | Own practitioner bookings | Narrow support grant, audited |
| Edit profile, services, availability | No | No | Own workspace | Moderation grant, audited |
| Submit credentials | No | No | Own workspace | No impersonation |
| Review credentials/publish | No | No | No | Verification grant + MFA |
| Verify subscription payment | No | No | No | Finance grant + MFA + audit |
| Read private evidence | No | No | Own submission status only | Assigned reviewer + fresh MFA + audit |

All permissions are evaluated server-side for the current session and record owner. Platform grants are separate from customer roles. Suspended users lose new public actions while necessary access to existing appointments and billing remains narrowly available. Booking reference knowledge is never an authorization credential.
