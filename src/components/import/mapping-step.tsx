"use client";

import { TriangleAlertIcon } from "lucide-react";
import { OptionSelect } from "@/components/shared/select-field";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { columnSamples, IMPORT_FIELD_LABELS, IMPORT_FIELDS, type ColumnMapping } from "@/lib/import/columns";
import { StepLayout } from "./step-layout";
import type { ImportFile } from "./types";

const SKIP = "NIET";
const OPTIONS = [
  { value: SKIP, label: "Niet importeren" },
  ...IMPORT_FIELDS.map((value) => ({ value, label: IMPORT_FIELD_LABELS[value] })),
];

export function MappingStep({
  file,
  onChange,
  onBack,
  onNext,
}: {
  file: ImportFile;
  onChange: (mapping: ColumnMapping) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const { headers, rows, mapping } = file;
  const samples = columnSamples(headers, rows);
  const canIdentify = (["firstName", "company", "email"] as const).some((field) => mapping.includes(field));

  function choose(column: number, value: string) {
    const field = IMPORT_FIELDS.find((name) => name === value) ?? null;
    // Elk veld kan maar één keer gekoppeld zijn: de laatste keuze geldt.
    onChange(mapping.map((current, index) => (index === column ? field : current === field ? null : current)));
  }

  return (
    <StepLayout
      title="Koppel de kolommen"
      description={`${file.name}: ${rows.length.toLocaleString("nl-NL")} ${rows.length === 1 ? "rij" : "rijen"}. Controleer per kolom waar de gegevens terechtkomen.`}
      onBack={onBack}
      next={{ label: "Volgende", onClick: onNext, disabled: !canIdentify }}
    >
      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Kolom in het bestand</TableHead>
              <TableHead>Veld in het CRM</TableHead>
              <TableHead>Voorbeelden</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {headers.map((header, column) => (
              <TableRow key={column}>
                <TableCell className="max-w-48 truncate font-medium" title={header}>
                  {header}
                </TableCell>
                <TableCell>
                  <OptionSelect
                    aria-label={`Veld voor ${header}`}
                    className="w-48"
                    value={mapping[column] ?? SKIP}
                    onChange={(value) => choose(column, value)}
                    options={OPTIONS}
                  />
                </TableCell>
                <TableCell className="max-w-80 truncate text-muted-foreground">{samples[column].join(" · ")}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {!canIdentify && <Warning>Koppel minstens een van deze velden: Voornaam, Bedrijf of E-mail.</Warning>}
      {canIdentify && !mapping.includes("email") && (
        <Warning>Zonder e-mailadres kunnen we geen dubbelen herkennen: elke rij wordt een nieuwe lead.</Warning>
      )}
    </StepLayout>
  );
}

export function Warning({ children }: { children: React.ReactNode }) {
  return (
    <Alert role="status">
      <TriangleAlertIcon className="text-amber-600" />
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}
