"use client";

import { useState } from "react";
import { toast } from "sonner";
import type { ActionResult, FieldErrors } from "@/lib/action-result";

const NETWORK_ERROR = "Geen verbinding met de server. Probeer het opnieuw.";

/**
 * Voert een Server Action uit en houdt de status en Nederlandse foutmeldingen bij.
 * `run` geeft terug of het gelukt is. `toastErrors`: voor knoppen en keuzelijsten zonder eigen plek voor een foutmelding.
 */
export function useAction({ toastErrors = false } = {}) {
  // Bewust geen useTransition: die blijft "bezig" tot ook de pagina erachter ververst is. Wie snel
  // doortypt, drukt dan op opslaan terwijl het formulier al leeg is, en dat zou stil genegeerd worden.
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string>();
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  function reset() {
    setError(undefined);
    setFieldErrors({});
  }

  async function run<T>(
    action: () => Promise<ActionResult<T>>,
    onSuccess?: (data: T) => void,
    onFieldErrors?: (fieldErrors: FieldErrors) => void,
  ): Promise<boolean> {
    reset();
    setIsPending(true);

    let result: ActionResult<T>;
    try {
      result = await action();
    } catch {
      result = { ok: false, error: NETWORK_ERROR };
    }
    setIsPending(false);
    if (result.ok) {
      onSuccess?.(result.data);
      return true;
    }
    setFieldErrors(result.fieldErrors ?? {});
    if (result.fieldErrors) onFieldErrors?.(result.fieldErrors);
    setError(result.error);
    if (toastErrors) toast.error(Object.values(result.fieldErrors ?? {})[0] ?? result.error);
    return false;
  }

  return { run, reset, isPending, error, fieldErrors };
}
