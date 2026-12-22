"use client";

import Link from "next/link";
import { ChevronDownIcon } from "lucide-react";
import { useState } from "react";
import { useOrg } from "@/components/org/org-provider";
import { FormField } from "@/components/shared/form-field";
import { SelectField } from "@/components/shared/select-field";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { LEAD_SOURCES, SOURCE_LABELS, type LeadSource } from "@/lib/leads";
import { orgPath } from "@/lib/routes";
import { TagInput } from "./tag-input";
import type { LeadForm, TextField } from "./use-lead-form";

const SOURCE_OPTIONS = LEAD_SOURCES.map((value) => ({ value, label: SOURCE_LABELS[value] }));

/**
 * De velden van een lead, gedeeld door de snelle dialoog en het bewerken in het profiel. Bij bewerken
 * vallen fase, eigenaar, tags en notities weg: die wijzig je rechtstreeks in het profiel.
 */
export function LeadFields({ form, idPrefix, isNew }: { form: LeadForm; idPrefix: string; isNew?: boolean }) {
  const { slug, options } = useOrg();
  const [showMore, setShowMore] = useState(!isNew);
  const { values, errors, change, duplicate } = form;
  const id = (name: string) => `${idPrefix}-${name}`;

  const text = (name: TextField, label: string, props: Partial<Parameters<typeof FormField>[0]> = {}) => (
    <FormField
      id={id(name)}
      label={label}
      value={values[name]}
      onChange={(event) => change({ [name]: event.target.value })}
      onBlur={() => form.blur(name)}
      error={errors[name]}
      autoComplete="off"
      {...props}
    />
  );

  return (
    <div className="grid items-start gap-4 sm:grid-cols-2">
      {text("firstName", "Voornaam", { autoFocus: true })}
      {text("lastName", "Achternaam")}
      {text("company", "Bedrijf")}
      {text("jobTitle", "Functie")}
      {text("email", "E-mail", {
        type: "email",
        error: duplicate ? undefined : errors.email,
        "aria-invalid": duplicate || errors.email ? true : undefined,
        description: duplicate && (
          <span role="alert" className="text-destructive">
            Deze lead bestaat al:{" "}
            <Link href={orgPath(slug, `leads/${duplicate.id}`)} target="_blank" className="font-medium underline">
              {duplicate.name}
            </Link>
          </span>
        ),
      })}
      {text("phone", "Telefoon", { type: "tel" })}
      {text("linkedinUrl", "LinkedIn-url", { placeholder: "linkedin.com/in/…" })}
      <SelectField
        id={id("source")}
        label="Bron"
        value={values.source}
        onChange={(source) => change({ source: source as LeadSource })}
        options={SOURCE_OPTIONS}
        placeholder="Kies een bron"
        error={errors.source}
      />
      {values.source === "OTHER" && (
        <FormField
          id={id("sourceDetail")}
          label="Welke bron?"
          value={values.sourceDetail}
          onChange={(event) => change({ sourceDetail: event.target.value })}
          error={errors.sourceDetail}
        />
      )}
      {isNew && (
        <>
          <SelectField
            id={id("stageId")}
            label="Fase"
            value={values.stageId}
            onChange={(stageId) => change({ stageId })}
            options={options.stages.map((stage) => ({ value: stage.id, label: stage.name, color: stage.color }))}
            error={errors.stageId}
          />
          <SelectField
            id={id("ownerId")}
            label="Eigenaar"
            value={values.ownerId}
            onChange={(ownerId) => change({ ownerId })}
            options={options.owners.map((owner) => ({ value: owner.id, label: owner.name }))}
            error={errors.ownerId}
          />
          <Field className="sm:col-span-2">
            <FieldLabel htmlFor={id("tags")}>Tags</FieldLabel>
            <TagInput id={id("tags")} value={values.tags} onChange={(tags) => change({ tags })} />
            {errors.tags && <FieldError>{errors.tags}</FieldError>}
          </Field>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="justify-self-start sm:col-span-2"
            aria-expanded={showMore}
            onClick={() => setShowMore(!showMore)}
          >
            <ChevronDownIcon className={showMore ? "rotate-180" : ""} />
            {showMore ? "Minder velden" : "Meer velden"}
          </Button>
        </>
      )}
      {showMore && (
        <>
          {text("website", "Website")}
          <FormField
            id={id("receivedAt")}
            label="Datum binnengekomen"
            type="datetime-local"
            value={values.receivedAt}
            onChange={(event) => change({ receivedAt: event.target.value })}
            description={isNew ? "Leeg laten = nu" : undefined}
            error={errors.receivedAt}
          />
          {isNew && (
            <Field className="sm:col-span-2" data-invalid={errors.notes ? true : undefined}>
              <FieldLabel htmlFor={id("notes")}>Notities</FieldLabel>
              <Textarea
                id={id("notes")}
                value={values.notes}
                onChange={(event) => change({ notes: event.target.value })}
                onBlur={() => form.blur("notes")}
              />
              {errors.notes && <FieldError>{errors.notes}</FieldError>}
            </Field>
          )}
        </>
      )}
    </div>
  );
}
