-- The actor lookup policy on users references sessions even for public reads.
-- Permit only the columns required by that policy; row security still limits
-- matching sessions to a valid caller-supplied session token.
GRANT SELECT(user_id,token_hash,expires_at,revoked_at)
  ON medbook_v2.sessions TO medbook_v2_public;
