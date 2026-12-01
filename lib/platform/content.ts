import { db, transaction } from "@/lib/booking/service-database";
import { BookingError } from "@/lib/booking/operations";
import { assertOperator, platformAudit, type Operator } from "./identity";
import { isUuid, platformEnabled, workspaceScope } from "./operations";
import type { PublicationMode } from "@/lib/discovery/publications";
export const faqQuestions = {
  arrival: "What should I know before I arrive?",
  medical_aid: "Which medical aid plans does the practice accept?",
  preparation: "How should I prepare for my appointment?",
  accessibility: "What accessibility arrangements does the facility offer?",
  access: "How do I access the clinic?",
  payment: "How can I pay at the clinic?",
} as const;
export async function contentDesk(op: Operator, ws?: string) {
  return transaction(async (c) => {
    const scope = await workspaceScope(c, op, "operations", ws);
    const branches = await c.query<{ id: string; name: string }>(
      "SELECT id,name FROM clinics WHERE workspace_id=$1 ORDER BY name",
      [scope.current.id],
    );
    const rows = await c.query<{
      id: string;
      facility: string;
      topic: keyof typeof faqQuestions;
      answer: string;
      state: string;
      author: string;
      submitted_at: Date;
      name: string;
    }>(
      `SELECT f.id,b.name facility,f.topic,f.answer,f.state,f.author,f.submitted_at,o.name FROM platform_faq_revisions f JOIN clinics b ON (f.workspace_id,f.clinic_id)=(b.workspace_id,b.id) JOIN platform_operators o ON o.id=f.author WHERE f.workspace_id=$1 ORDER BY (f.state='submitted') DESC,f.submitted_at DESC LIMIT 100`,
      [scope.current.id],
    );
    return { ...scope, branches: branches.rows, rows: rows.rows };
  });
}
export async function draftFaq(
  op: Operator,
  ws: string,
  clinic: string,
  topic: string,
  text: string,
) {
  const answer = text.trim();
  if (
    !Object.hasOwn(faqQuestions, topic) ||
    answer.length < 10 ||
    answer.length > 500
  )
    throw new BookingError(
      "Choose a question and enter 10 to 500 characters of public visit information.",
    );
  if (
    topic === "medical_aid" &&
    !answer
      .split(",")
      .every((plan) =>
        /^[\p{L}\p{N}][\p{L}\p{N} &().'/-]{1,59}$/u.test(plan.trim()),
      )
  )
    throw new BookingError(
      "List plan names separated by commas, up to 60 characters each.",
    );
  return transaction(async (c) => {
    await assertOperator(c, op, "operations", ws, true);
    if (
      !(
        await c.query(
          "SELECT FROM clinics WHERE workspace_id=$1 AND id=$2 FOR SHARE",
          [ws, clinic],
        )
      ).rowCount
    )
      throw new BookingError("Choose an assigned branch.");
    const draft = await c.query(
      "INSERT INTO platform_faq_revisions(workspace_id,clinic_id,topic,answer,author) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id",
      [ws, clinic, topic, answer, op.id],
    );
    if (!draft.rowCount)
      throw new BookingError("A revision of this answer is already in review.");
    return platformAudit(c, {
      operatorId: op.id,
      workspace: ws,
      action: "content.submitted",
      target: draft.rows[0].id,
      reason: topic,
    });
  });
}
export async function publishFaq(
  op: Operator,
  ws: string,
  id: string,
  approve: boolean,
) {
  if (!isUuid(id)) throw new BookingError("Choose a submitted revision.");
  return transaction(async (c) => {
    await assertOperator(c, op, "operations", ws, true);
    const item = (
      await c.query(
        "SELECT * FROM platform_faq_revisions WHERE workspace_id=$1 AND id=$2 AND state='submitted' FOR UPDATE",
        [ws, id],
      )
    ).rows[0];
    if (!item || item.author === op.id)
      throw new BookingError(
        "A different assigned operator must review a submitted answer.",
      );
    if (approve)
      await c.query(
        "UPDATE platform_faq_revisions SET state='retired' WHERE workspace_id=$1 AND clinic_id=$2 AND topic=$3 AND state='published'",
        [ws, item.clinic_id, item.topic],
      );
    await c.query(
      "UPDATE platform_faq_revisions SET state=$2,reviewed_by=$3,reviewed_at=now() WHERE id=$1",
      [id, approve ? "published" : "declined", op.id],
    );
    return platformAudit(c, {
      operatorId: op.id,
      workspace: ws,
      action: approve ? "content.published" : "content.declined",
      target: id,
      reason: approve ? "approved_copy" : "revision_needed",
    });
  });
}
export async function publishedFaq(mode: PublicationMode, slug: string) {
  if (mode === "off" || !platformEnabled()) return [];
  const rows = await db().query<{
    topic: keyof typeof faqQuestions;
    answer: string;
  }>(
    `SELECT f.topic,f.answer FROM platform_faq_revisions f JOIN clinic_publications cp ON (f.workspace_id,f.clinic_id)=(cp.workspace_id,cp.clinic_id)
 WHERE f.state='published' AND cp.slug=$1 AND EXISTS(SELECT FROM published_directory_offerings d WHERE d.workspace_id=f.workspace_id AND d.clinic_key=cp.slug AND d.review_fixture=$2) ORDER BY f.topic`,
    [slug, mode === "review"],
  );
  return rows.rows.map((row) => ({
    question: faqQuestions[row.topic],
    answer: row.answer,
  }));
}
