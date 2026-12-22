import { Button } from "@/components/ui/button";
import { signOutAction } from "@/server/account/actions";

export function SignOutButton() {
  return (
    <form action={signOutAction}>
      <Button type="submit" variant="link" size="sm">
        Uitloggen
      </Button>
    </form>
  );
}
