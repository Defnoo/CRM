"use client";

import { useState, useTransition } from "react";
import type { ActionResult, FieldErrors } from "@/lib/action-result";

const NETWORK_ERROR = "Geen verbinding met de server. Probeer het opnieuw.";

/** Voert een Server Action uit en houdt de status en Nederlandse foutmeldingen bij. */
export function useAction() {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  function reset() {
    setError(undefined);
    setFieldErrors({});
  }

  function run<T>(action: () => Promise<ActionResult<T>>, onSuccess: (data: T) => void) {
    reset();
    startTransition(async () => {
      let result: ActionResult<T>;
      try {
        result = await action();
      } catch {
        result = { ok: false, error: NETWORK_ERROR };
      }
      if (result.ok) {
        onSuccess(result.data);
      } else {
        setFieldErrors(result.fieldErrors ?? {});
        setError(result.error);
      }
    });
  }

  return { run, reset, isPending, error, fieldErrors };
}
