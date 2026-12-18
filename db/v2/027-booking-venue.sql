-- The trusted booking service reads active consulting venues and saves the chosen
-- venue on the appointment. Patient and guest access remains appointment scoped.
GRANT SELECT(id,practitioner_id,label,city,address,active) ON medbook_v2.locations TO medbook_v2_auth;
CREATE POLICY auth_booking_locations ON medbook_v2.locations FOR SELECT TO medbook_v2_auth USING (true);
