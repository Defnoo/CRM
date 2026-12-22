"use client";

import { useState, type FormEvent } from "react";
import { FormError } from "@/components/shared/form-error";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { useAction } from "@/hooks/use-action";
import { confirmTwoFactorAction, startTwoFactorAction } from "@/server/account/actions";
import { BackupCodes } from "./backup-codes";
import { PasswordForm } from "./password-form";

type Setup = { qrCode: string; secret: string; backupCodes: string[] };

/** Tweestapsverificatie instellen: wachtwoord, code scannen en controleren, herstelcodes bewaren. */
export function TwoFactorSetup({ onDone }: { onDone: () => void }) {
  const { run, isPending, error, fieldErrors } = useAction();
  const [setup, setSetup] = useState<Setup>();
  const [isConfirmed, setIsConfirmed] = useState(false);

  if (!setup) return <PasswordForm button="Verder" action={startTwoFactorAction} onSuccess={setSetup} />;
  if (isConfirmed) return <BackupCodes codes={setup.backupCodes} onDone={onDone} />;

  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get("code") ?? "");
    run(
      () => confirmTwoFactorAction({ code }),
      () => setIsConfirmed(true),
    );
  }

  return (
    <form method="post" onSubmit={confirm}>
      <FieldGroup>
        <FormError>{error}</FormError>
        <p className="text-sm">
          Scan de code met een authenticator-app op je telefoon, bijvoorbeeld Google Authenticator, Microsoft
          Authenticator of 1Password.
        </p>
        {/* eslint-disable-next-line @next/next/no-img-element -- een data-url heeft geen optimalisatie nodig */}
        <img
          src={setup.qrCode}
          alt="QR-code voor je authenticator-app"
          className="size-48 self-center rounded-md border bg-white p-2"
        />
        <p className="text-sm text-muted-foreground">
          Lukt scannen niet? Typ dan deze sleutel over:{" "}
          <code data-testid="tweestaps-sleutel" className="break-all text-foreground select-all">
            {setup.secret}
          </code>
        </p>
        <FormField
          id="code"
          label="Code uit de app"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={7}
          required
          autoFocus
          error={fieldErrors.code}
        />
        <Button type="submit" disabled={isPending}>
          {isPending ? "Bezig met controleren…" : "Controleren en aanzetten"}
        </Button>
      </FieldGroup>
    </form>
  );
}
