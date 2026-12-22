"use client";

import { TagInput } from "@/components/leads/tag-input";
import { useOrg } from "@/components/org/org-provider";
import { FormError } from "@/components/shared/form-error";
import { FormField } from "@/components/shared/form-field";
import { SelectField } from "@/components/shared/select-field";
import { Field, FieldLabel } from "@/components/ui/field";
import { LEAD_SOURCES, SOURCE_LABELS, type LeadSource } from "@/lib/leads";
import { StepLayout } from "./step-layout";
import type { ImportDefaultValues } from "./types";

const SOURCE_OPTIONS = LEAD_SOURCES.map((value) => ({ value, label: SOURCE_LABELS[value] }));

export function DefaultsStep({
  values,
  onChange,
  onBack,
  onNext,
  isChecking,
  error,
}: {
  values: ImportDefaultValues;
  onChange: (values: ImportDefaultValues) => void;
  onBack: () => void;
  onNext: () => void;
  isChecking: boolean;
  error?: string;
}) {
  const { options } = useOrg();
  const change = (patch: Partial<ImportDefaultValues>) => onChange({ ...values, ...patch });
  return (
    <StepLayout
      title="Standaardwaarden"
      description="Deze gegevens gelden voor alle leads uit het bestand."
      onBack={onBack}
      isBusy={isChecking}
      next={{
        label: isChecking ? "Controleren…" : "Controleren",
        onClick: onNext,
        disabled: !values.source || !values.stageId || !values.ownerId,
      }}
    >
      <FormError>{error}</FormError>
      <div className="grid max-w-xl items-start gap-4 sm:grid-cols-2">
        <SelectField
          id="import-source"
          label="Bron"
          value={values.source}
          onChange={(source) => change({ source: source as LeadSource })}
          options={SOURCE_OPTIONS}
          placeholder="Kies een bron"
        />
        {values.source === "OTHER" && (
          <FormField
            id="import-source-detail"
            label="Welke bron?"
            maxLength={120}
            value={values.sourceDetail}
            onChange={(event) => change({ sourceDetail: event.target.value })}
          />
        )}
        <SelectField
          id="import-stage"
          label="Fase"
          value={values.stageId}
          onChange={(stageId) => change({ stageId })}
          options={options.stages.map(({ id, name, color }) => ({ value: id, label: name, color }))}
        />
        <SelectField
          id="import-owner"
          label="Eigenaar"
          value={values.ownerId}
          onChange={(ownerId) => change({ ownerId })}
          options={options.owners.map(({ id, name }) => ({ value: id, label: name }))}
        />
        <Field className="sm:col-span-2">
          <FieldLabel htmlFor="import-tags">Tags</FieldLabel>
          <TagInput id="import-tags" value={values.tags} onChange={(tags) => change({ tags })} />
        </Field>
      </div>
    </StepLayout>
  );
}
