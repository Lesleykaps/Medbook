import { authPool, authTransaction } from '../lib/v2/runtime.ts';
import { expireRequests } from '../lib/v2/booking.ts';
import { reconcileSubscriptions } from '../lib/v2/subscription.ts';
import { enqueueAppointmentReminders } from '../lib/v2/appointment-reminders.ts';
import { deliverPendingEmails, mailerPool } from '../lib/v2/email-outbox.ts';

try {
  const lifecycle = await authTransaction(async c => {
    await expireRequests(c);
    const subscriptions = await reconcileSubscriptions(c);
    const reminders = await enqueueAppointmentReminders(c);
    return { subscriptions, reminders };
  });
  const mail = await deliverPendingEmails(mailerPool(),20);
  console.log(`V2 maintenance: ${lifecycle.subscriptions} subscription transitions, ${lifecycle.reminders} reminder candidates, ${mail.sent} sent, ${mail.retrying} retrying, ${mail.failed} failed`);
  if (mail.failed || mail.retrying) process.exitCode = 2;
} finally {
  await authPool().end();
  if (process.env.MEDBOOK_V2_MAILER_DATABASE_URL) await mailerPool().end();
}
