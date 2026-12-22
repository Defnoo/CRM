import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type SelectOption = { value: string; label: string; color?: string };

/** Keuzelijst zonder label, voor gebruik in een kop of tabel. */
export function OptionSelect({
  value,
  onChange,
  options,
  placeholder = "Kies…",
  disabled,
  ...trigger
}: {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  id?: string;
  className?: string;
  "aria-label"?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}) {
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger {...trigger}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.color && (
              <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: option.color }} />
            )}
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function SelectField({
  id,
  label,
  error,
  ...select
}: { id: string; label: string; error?: string } & Omit<Parameters<typeof OptionSelect>[0], "id">) {
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <OptionSelect
        id={id}
        className="w-full"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-fout` : undefined}
        {...select}
      />
      {error && <FieldError id={`${id}-fout`}>{error}</FieldError>}
    </Field>
  );
}
