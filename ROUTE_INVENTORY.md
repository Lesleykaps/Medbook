# MedBook V2 route inventory

Public: `/`, `/practitioners`, `/practitioners/[slug]`, `/practitioners/[slug]/book`, `/specialties`, `/pro`, `/pro/pricing`, `/privacy`, `/terms`, `/help`, `/contact`, `/accessibility`.

Identity and guests: `/signin`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password`, `/find-booking`, `/pro/signup`, `/pro/signin`.

Patient: `/patient`, `/patient/appointments`, `/patient/appointments/[reference]`, `/patient/settings`, `/patient/support`.

Practitioner: `/pro/dashboard`, `/pro/onboarding`, `/pro/appointments`, `/pro/calendar`, `/pro/availability`, `/pro/services`, `/pro/profile`, `/pro/verification`, `/pro/subscription`, `/pro/settings`, `/pro/support`.

Platform: `/platform/access`, `/platform`, `/platform/applications`, `/platform/applications/[id]`, `/platform/practitioners`, `/platform/patients`, `/platform/appointments`, `/platform/subscriptions`, `/platform/categories`, `/platform/support`, `/platform/audit`, `/platform/settings`.

These are target routes, not claims that pages already exist. Consolidate related settings. Redirect a legacy public URL only where its target is safe and equivalent. Return 404 or 410 for obsolete private clinic, practice and reception endpoints after cutover; test that old actions cannot regain access.
