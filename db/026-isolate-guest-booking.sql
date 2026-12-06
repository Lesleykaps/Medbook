-- Guest contact information is not a login or identity key.
ALTER TABLE patient_preferences ADD COLUMN guest_contact_email text CHECK (
  guest_contact_email IS NULL OR
  (length(guest_contact_email) BETWEEN 3 AND 254 AND guest_contact_email=lower(btrim(guest_contact_email)))
);

-- Invalidate sessions linked to older, unverified public-booking principals.
-- Verified accounts, private invitation-only patients and staff are unaffected.
DELETE FROM sessions s USING patient_clinic_memberships current_membership, pilot_logins login
WHERE (s.workspace_id,s.account_id)=(current_membership.workspace_id,current_membership.account_id)
AND (login.workspace_id,login.account_id)=(current_membership.login_workspace,current_membership.login_account)
AND login.email_verified_at IS NULL;

-- Only new patient self-service bookings receive explicit online attribution.
ALTER TABLE appointments ADD COLUMN booked_online boolean NOT NULL DEFAULT false;
