export const retentionReasons = {
  diary_retention: "The clinic’s appointment diary retention policy",
  unresolved_dispute: "An unresolved complaint or payment dispute",
  legal_direction: "A specific legal preservation instruction",
} as const;
export const requestOutcomes = {
  copy_provided: "The clinic supplied the requested copy.",
  correction_handled:
    "The clinic discussed and recorded the correction with you.",
  deletion_handled:
    "The clinic completed its deletion review and communicated the details to you.",
  request_withdrawn: "You withdrew this request.",
} as const;
export const outcomeByKind = {
  access: "copy_provided",
  export: "copy_provided",
  correction: "correction_handled",
  deletion: "deletion_handled",
} as const;
