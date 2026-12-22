"use client";

import { useState, type FormEvent } from "react";
import { FormError } from "@/components/shared/form-error";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";

const ERRORS: Record<number, string> = {
  400: "E-mailadres of wachtwoord klopt niet.",
  401: "E-mailadres of wachtwoord klopt niet.",
  403: "Inloggen met dit account is niet mogelijk.",
  429: "Te veel pogingen. Wacht een minuut en probeer het opnieuw.",
};

export function LoginForm() {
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
        // Volledige navigatie, zodat er niets van een vorige gebruiker in het geheugen blijft.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.assign("/");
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
