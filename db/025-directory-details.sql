ALTER TABLE platform_faq_revisions DROP CONSTRAINT platform_faq_revisions_topic_check,
  ADD CHECK(topic IN ('arrival','access','payment','medical_aid','preparation','accessibility'));
-- A fact is visible only while a practice has an eligible public offering. Draft answers stay private.
CREATE VIEW clinic_directory_information WITH (security_barrier=true) AS
  SELECT f.workspace_id,f.clinic_id,f.topic,f.answer,(f.reviewed_at AT TIME ZONE 'Africa/Harare')::date::text AS confirmed
  FROM platform_faq_revisions f WHERE f.state='published'
  AND EXISTS(SELECT FROM published_directory_offerings p JOIN doctors d ON (d.workspace_id,d.id)=(p.workspace_id,p.doctor_id)
    WHERE (d.workspace_id,d.clinic_id)=(f.workspace_id,f.clinic_id))
  AND (pg_has_role(session_user,'medbook_service','USAGE') OR f.workspace_id=(SELECT workspace FROM medbook_session_actor()));
GRANT SELECT ON clinic_directory_information TO medbook_service,medbook_clinic;
