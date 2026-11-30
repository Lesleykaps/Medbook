export function LoadingState() {
  return (
    <section className="ui-loading" role="status" aria-label="Loading page">
      <span>Loading…</span>
      <div className="loading-line" aria-hidden="true" />
      <div className="loading-line" aria-hidden="true" />
    </section>
  );
}
