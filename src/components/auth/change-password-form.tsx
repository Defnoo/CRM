"use client";

import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FormError } from "@/components/shared/form-error";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { useAction } from "@/hooks/use-action";
import { PASSWORD_MIN_LENGTH } from "@/lib/constants";
import { changePasswordAction } from "@/server/account/actions";

/** `isTemporary`: de verplichte wijziging bij de eerste login; daarna door naar de app. */
export function ChangePasswordForm({ isTemporary = false }: { isTemporary?: boolean }) {
  const router = useRouter();
  const { run, isPending, error, fieldErrors } = useAction();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const value = (name: string) => String(form.get(name) ?? "");
    run(
      () =>
        changePasswordAction({
          currentPassword: value("huidig"),
          newPassword: value("nieuw"),
          confirmPassword: value("herhaal"),
        }),
      () => {
        if (isTemporary) {
          router.replace("/");
          return;
        }
        element.reset();
        toast.success("Je wachtwoord is gewijzigd. Op andere apparaten ben je uitgelogd.");
      },
    );
  }

  return (
    <form method="post" onSubmit={handleSubmit}>
      <FieldGroup>
        <FormError>{error}</FormError>
        <FormField
          id="huidig"
          label={isTemporary ? "Tijdelijk wachtwoord" : "Huidig wachtwoord"}
          type="password"
          autoComplete="current-password"
          required
          error={fieldErrors.currentPassword}
        />
        <FormField
          id="nieuw"
          label="Nieuw wachtwoord"
          type="password"
          autoComplete="new-password"
          required
          description={`Minstens ${PASSWORD_MIN_LENGTH} tekens. Een zin van een paar woorden is prima.`}
          error={fieldErrors.newPassword}
        />
        <FormField
          id="herhaal"
          label="Herhaal nieuw wachtwoord"
          type="password"
          autoComplete="new-password"
          required
          error={fieldErrors.confirmPassword}
        />
        <Button type="submit" disabled={isPending} className="sm:self-start">
          {isPending ? "Bezig met opslaan…" : "Wachtwoord opslaan"}
        </Button>
      </FieldGroup>
    </form>
  );
}
