import type { ComponentProps, ReactNode } from "react";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

type FormFieldProps = ComponentProps<typeof Input> & {
  id: string;
  label: string;
  error?: string;
  description?: ReactNode;
};

/** Tekstveld met label, uitleg en foutmelding, toegankelijk gekoppeld. */
export function FormField({ id, label, error, description, ...input }: FormFieldProps) {
  const describedBy = [description && `${id}-uitleg`, error && `${id}-fout`].filter(Boolean).join(" ") || undefined;
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input id={id} name={id} aria-invalid={error ? true : undefined} aria-describedby={describedBy} {...input} />
      {description && <FieldDescription id={`${id}-uitleg`}>{description}</FieldDescription>}
      {error && <FieldError id={`${id}-fout`}>{error}</FieldError>}
    </Field>
  );
}
