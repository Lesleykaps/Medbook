import Link from "next/link";
import { AdminPage, Empty, GovHeading } from "@/components/platform/workspace";
import { requireOperator } from "@/lib/platform/auth";
import { overview } from "@/lib/platform/operations";
export const metadata = { title: "Operations overview" };
export default async function Overview() {
  const op = await requireOperator("/platform"),
    cards = await overview(op);
  const work = cards.filter((c) => c.attention),
    activity = cards.filter((c) => !c.attention);
  return (
    <AdminPage operator={op} path="/platform">
      <GovHeading
        title="Operations overview"
        description="Current workload and service activity across your assigned practices."
      />
      {cards.length ? (
        <div className="gov-two gov-overview">
          {work.length > 0 && (
            <section className="gov-panel gov-inbox">
              <h2>Work queues</h2>
              <ul className="gov-list">
                {work.map((card) => (
                  <li key={card.title}>
                    <Link href={card.href!}>
                      <span>
                        <strong>{card.title}</strong>
                        <small>{card.caption}</small>
                      </span>
                      <b>{card.value}</b>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {activity.length > 0 && (
            <section className="gov-panel">
              <h2>Practice activity</h2>
              <dl className="gov-activity">
                {activity.map((card) => (
                  <div key={card.title}>
                    <dt>
                      {card.href ? (
                        <Link className="gov-row-link" href={card.href}>
                          {card.title}
                        </Link>
                      ) : (
                        card.title
                      )}
                      <small>{card.caption}</small>
                    </dt>
                    <dd>{card.value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </div>
      ) : (
        <Empty>Your account has no available operational metrics.</Empty>
      )}
    </AdminPage>
  );
}
