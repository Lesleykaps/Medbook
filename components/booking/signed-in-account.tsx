export function SignedInAccount({ name }: { name: string }) {
  return (
    <form className="care-signed-in" action="/access/session" method="post">
      <span>{name}</span>
      <input type="hidden" name="mode" value="logout" />
      <button type="submit">Sign out</button>
    </form>
  );
}
