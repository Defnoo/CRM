"use client";

import { useState, type FormEvent } from "react";
import { FormError } from "@/components/shared/form-error";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { useAction } from "@/hooks/use-action";
import { verifySignInCodeAction } from "@/server/account/actions";

const ERRORS: Record<number, string> = {
  400: "E-mailadres of wachtwoord klopt niet.",
  401: "E-mailadres of wachtwoord klopt niet.",
  403: "Inloggen met dit account is niet mogelijk.",
  429: "Te veel pogingen. Wacht een minuut en probeer het opnieuw.",
};

/** Volledige navigatie, zodat er niets van een vorige gebruiker in het geheugen blijft. */
function openApp() {
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign("/");
}

export function LoginForm() {
  const [needsCode, setNeedsCode] = useState(false);
  return needsCode ? (
    <CodeStep onBack={() => setNeedsCode(false)} />
  ) : (
    <PasswordStep onCodeNeeded={() => setNeedsCode(true)} />
  );
}

function PasswordStep({ onCodeNeeded }: { onCodeNeeded: () => void }) {
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string>();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError(undefined);
    setIsPending(true);
    try {
      // Rechtstreeks naar Better Auth, omdat de rate limiting alleen daar geldt.
      const response = await fetch("/api/auth/sign-in/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: form.get("email"), password: form.get("wachtwoord") }),
      });
      if (response.ok) {
        const { twoFactorRedirect } = (await response.json()) as { twoFactorRedirect?: boolean };
        if (twoFactorRedirect) onCodeNeeded();
        else openApp();
        return;
      }
      setError(ERRORS[response.status] ?? "Er ging iets mis. Probeer het opnieuw.");
    } catch {
      setError("Geen verbinding met de server. Probeer het opnieuw.");
    }
    setIsPending(false);
  }

  return (
    <form method="post" onSubmit={handleSubmit}>
      <FieldGroup>
        <FormError>{error}</FormError>
        <FormField id="email" label="E-mailadres" type="email" autoComplete="username" required autoFocus />
        <FormField id="wachtwoord" label="Wachtwoord" type="password" autoComplete="current-password" required />
        <Button type="submit" disabled={isPending}>
          {isPending ? "Bezig met inloggen…" : "Inloggen"}
        </Button>
        <p className="text-center text-sm text-muted-foreground">
          Wachtwoord vergeten? Vraag je contactpersoon om een nieuw tijdelijk wachtwoord.
        </p>
      </FieldGroup>
    </form>
  );
}

function CodeStep({ onBack }: { onBack: () => void }) {
  const { run, isPending, error, fieldErrors } = useAction();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get("code") ?? "");
    run(() => verifySignInCodeAction({ code }), openApp);
  }

  return (
    <form method="post" onSubmit={handleSubmit}>
      <FieldGroup>
        <FormError>{error}</FormError>
        <FormField
          id="code"
          label="Code"
          autoComplete="one-time-code"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={20}
          required
          autoFocus
          description="De 6 cijfers uit je authenticator-app. Telefoon kwijt? Vul dan een herstelcode in."
          error={fieldErrors.code}
        />
        <Button type="submit" disabled={isPending}>
          {isPending ? "Bezig met controleren…" : "Inloggen"}
        </Button>
        <Button type="button" variant="link" size="sm" onClick={onBack}>
          Terug
        </Button>
      </FieldGroup>
    </form>
  );
}
