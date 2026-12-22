export type FieldErrors = Record<string, string>;

/** Uniform antwoord van elke Server Action. */
export type ActionResult<T = undefined> =
  { ok: true; data: T } | { ok: false; error: string; fieldErrors?: FieldErrors };
