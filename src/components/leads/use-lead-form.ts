"use client";

import { useState } from "react";
import { useOrg } from "@/components/org/org-provider";
import type { FieldErrors } from "@/lib/action-result";
import { fromDateTimeInput } from "@/lib/dates";
import type { LeadSource } from "@/lib/leads";
import { normalizeEmail, parseLinkedInSlug } from "@/lib/normalize";
import { leadFields } from "@/lib/schemas/lead";
import { checkLeadEmailAction } from "@/server/leads/actions";

/** Alles als tekst, zoals in de invoervelden. */
export type LeadFormValues = {
  firstName: string;
  lastName: string;
  company: string;
  jobTitle: string;
  email: string;
  phone: string;
  linkedinUrl: string;
  website: string;
  source: LeadSource | "";
  sourceDetail: string;
  stageId: string;
  ownerId: string;
  tags: string[];
  notes: string;
  /** Lokale tijd in de organisatie; leeg = nu. */
  receivedAt: string;
};

const TEXT_FIELDS = [
  "firstName",
  "lastName",
  "company",
  "jobTitle",
  "email",
  "phone",
  "linkedinUrl",
  "website",
  "notes",
] as const;
export type TextField = (typeof TEXT_FIELDS)[number];

const validate = (field: TextField, value: string) =>
  leadFields.shape[field].safeParse(value).error?.issues[0]?.message;

/** Waarden, foutmeldingen en de controle op dubbele e-mailadressen; gedeeld door toevoegen en bewerken. */
export function useLeadForm(initial: LeadFormValues, leadId?: string) {
  const org = useOrg();
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [duplicate, setDuplicate] = useState<{ email: string; id: string; name: string }>();

  const setError = (field: string, message?: string) =>
    setErrors(({ [field]: previous, ...rest }) => (message ? { ...rest, [field]: message } : rest));

  function change(patch: Partial<LeadFormValues>) {
    const next = { ...values, ...patch };
    // Een geplakte LinkedIn-url vult de naam in, maar overschrijft nooit iets.
    if (patch.linkedinUrl && !values.firstName && !values.lastName) {
      const name = parseLinkedInSlug(patch.linkedinUrl);
      if (name) Object.assign(next, { firstName: name.firstName, lastName: name.lastName ?? "" });
    }
    setValues(next);
    for (const field of Object.keys(patch)) {
      // Na de eerste fout meedenken tijdens het typen.
      if (!errors[field]) continue;
      const text = TEXT_FIELDS.find((name) => name === field);
      setError(field, text && validate(text, next[text]));
    }
  }

  async function checkDuplicate(email: string) {
    if (!email.trim()) return;
    const result = await checkLeadEmailAction(org.slug, { email, exceptLeadId: leadId }).catch(() => null);
    if (result?.ok) setDuplicate(result.data ? { ...result.data, email: normalizeEmail(email) } : undefined);
  }

  function blur(field: TextField) {
    const message = validate(field, values[field]);
    setError(field, message);
    if (field === "email" && !message) void checkDuplicate(values.email);
  }

  /** Fouten van de server. Bij een dubbel adres zoeken we meteen de bestaande lead op. */
  function applyServerErrors(fieldErrors: FieldErrors) {
    setErrors(fieldErrors);
    if (fieldErrors.email) void checkDuplicate(values.email);
  }

  return {
    values,
    errors,
    change,
    blur,
    reset: (next: LeadFormValues) => {
      setValues(next);
      setErrors({});
      setDuplicate(undefined);
    },
    applyServerErrors,
    // De melding geldt alleen voor het adres dat gecontroleerd is.
    duplicate: duplicate?.email === normalizeEmail(values.email) ? duplicate : undefined,
    /** Invoer voor de Server Action, zonder fase. */
    toInput: () => {
      const { source, receivedAt, stageId, ...rest } = values;
      const date = receivedAt ? fromDateTimeInput(receivedAt, org.timezone) : null;
      return { ...rest, source: source as LeadSource, ...(date ? { receivedAt: date.toISOString() } : {}) };
    },
  };
}

export type LeadForm = ReturnType<typeof useLeadForm>;
