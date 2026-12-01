// Both directory projections alias a practice offering as p. Walk its indexed
// diary in time order and let the canonical availability view decide each slot.
export const nextOpeningJoin = `
  LEFT JOIN LATERAL (
    SELECT slot.starts_at AS next_open
    FROM schedule_slots slot
    WHERE (slot.workspace_id,slot.doctor_id,slot.visit_type_id)=(p.workspace_id,p.doctor_id,p.visit_type_id)
      AND slot.starts_at>now() AND slot.published AND NOT slot.blocked
      AND (SELECT choice.offered AND choice.free FROM practice_slot_options choice WHERE choice.id=slot.id)
    ORDER BY slot.starts_at
    LIMIT 1
  ) available ON true`;
