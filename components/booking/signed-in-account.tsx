import { Button } from "@/components/ui/foundations";

export function SignedInAccount({ name }: { name: string }) {
  return (
    <form className="signed-account" action="/access/session" method="post">
      <span className="account-name">{name}</span>
      <input type="hidden" name="mode" value="logout" />
      <Button type="submit" variant="secondary">
        Sign out
      </Button>
    </form>
  );
}
