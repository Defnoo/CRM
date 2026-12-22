"use client";

import type { FormEvent } from "react";
import { FormError } from "@/components/shared/form-error";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { useAction } from "@/hooks/use-action";
import type { ActionResult } from "@/lib/action-result";

/** Vraagt het eigen wachtwoord voordat er iets aan de beveiliging van het account verandert. */
export function PasswordForm<T>({
  button,
  action,
  onSuccess,
}: {
  button: string;
  action: (input: { password: string }) => Promise<ActionResult<T>>;
  onSuccess: (data: T) => void;
}) {
  const { run, isPending, error, fieldErrors } = useAction();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get("bevestig-wachtwoord") ?? "");
    run(() => action({ password }), onSuccess);
  }

  return (
    <form method="post" onSubmit={handleSubmit}>
      <FieldGroup>
        <FormError>{error}</FormError>
        <FormField
          id="bevestig-wachtwoord"
          label="Je wachtwoord"
          type="password"
          autoComplete="current-password"
          required
          autoFocus
          error={fieldErrors.password}
        />
        <Button type="submit" disabled={isPending} className="sm:self-start">
          {isPending ? "Bezig…" : button}
        </Button>
      </FieldGroup>
    </form>
  );
}
