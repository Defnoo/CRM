"use client";

import { useState } from "react";
import { useOrg } from "@/components/org/org-provider";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime } from "@/lib/dates";
import { IMPORT_FIELD_LABELS, IMPORT_FIELDS, type ImportField } from "@/lib/import/columns";
import type { RawImportRow, RowPlan } from "@/lib/import/rows";
import { cn } from "@/lib/utils";
import { Warning } from "./mapping-step";
import { StepLayout } from "./step-layout";
import type { ImportCheck, ImportFile } from "./types";

const PREVIEW_ROWS = 50;
const STATUS_LABELS = { new: "Nieuw", duplicate: "Dubbel", error: "Fout" };
type Filter = "all" | RowPlan["status"];

export const formatCount = (count: number, one: string, many: string) =>
  `${count.toLocaleString("nl-NL")} ${count === 1 ? one : many}`;

export function PreviewStep({
  file,
  check,
  onBack,
  onImport,
}: {
  file: ImportFile;
  check: ImportCheck;
  onBack: () => void;
  onImport: () => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const { rows, plans } = check;
  const count = (status: RowPlan["status"]) => plans.filter((plan) => plan.status === status).length;
  const newCount = count("new");
  const withoutEmail = plans.filter((plan) => plan.status === "new" && !plan.lead.email).length;
  const fields = IMPORT_FIELDS.filter((field) => file.mapping.includes(field));
  const visible: number[] = [];
  for (let i = 0; i < plans.length && visible.length < PREVIEW_ROWS; i++) {
    if (filter === "all" || plans[i].status === filter) visible.push(i);
  }
  const total = filter === "all" ? plans.length : count(filter);

  const tiles: { value: Filter; label: string; count: number; hint: string }[] = [
    { value: "all", label: "Rijen", count: plans.length, hint: "in het bestand" },
    { value: "new", label: "Nieuw", count: newCount, hint: "worden geïmporteerd" },
    { value: "duplicate", label: "Dubbel", count: count("duplicate"), hint: "worden overgeslagen" },
    { value: "error", label: "Met fouten", count: count("error"), hint: "worden overgeslagen" },
  ];

  return (
    <StepLayout
      title="Controleer de gegevens"
      description="Er is nog niets opgeslagen. Klik op een aantal om alleen die rijen te zien."
      onBack={onBack}
      next={{
        label: newCount > 0 ? `${formatCount(newCount, "lead", "leads")} importeren` : "Niets te importeren",
        onClick: onImport,
        disabled: newCount === 0,
      }}
    >
      <div role="group" aria-label="Rijen tonen" className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {tiles.map((tile) => (
          <button
            key={tile.value}
            type="button"
            aria-pressed={filter === tile.value}
            onClick={() => setFilter(tile.value)}
            className="rounded-lg border p-3 text-left transition-colors outline-none hover:bg-muted/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:border-primary aria-pressed:bg-muted"
          >
            <span className="block text-sm text-muted-foreground">{tile.label}</span>{" "}
            <span className="block text-2xl font-semibold tabular-nums">{tile.count.toLocaleString("nl-NL")}</span>{" "}
            <span className="block text-xs text-muted-foreground">{tile.hint}</span>
          </button>
        ))}
      </div>
      {withoutEmail > 0 && (
        <Warning>
          {withoutEmail === 1 ? "1 nieuwe rij heeft" : `${withoutEmail.toLocaleString("nl-NL")} nieuwe rijen hebben`}{" "}
          geen e-mailadres. Daar kunnen we geen dubbelen van herkennen: ze worden altijd als nieuwe lead toegevoegd.
        </Warning>
      )}
      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Rij</TableHead>
              <TableHead>Status</TableHead>
              {fields.map((field) => (
                <TableHead key={field}>{IMPORT_FIELD_LABELS[field]}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((index) => (
              <PreviewRow
                key={index}
                number={file.rows[index].number}
                raw={rows[index]}
                plan={plans[index]}
                fields={fields}
              />
            ))}
          </TableBody>
        </Table>
        {visible.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">Geen rijen</p>}
      </div>
      {total > visible.length && (
        <p className="text-sm text-muted-foreground">
          De eerste {PREVIEW_ROWS} van {total.toLocaleString("nl-NL")} rijen.
        </p>
      )}
    </StepLayout>
  );
}

function PreviewRow({
  number,
  raw,
  plan,
  fields,
}: {
  number: number;
  raw: RawImportRow;
  plan: RowPlan;
  fields: ImportField[];
}) {
  const { timezone } = useOrg();
  /** Zoals het wordt opgeslagen; bij een fout zoals het in het bestand staat. */
  const show = (field: ImportField) => {
    if (plan.status === "error") return raw.values[field];
    const value = plan.lead[field];
    return value instanceof Date ? formatDateTime(value, timezone) : value;
  };
  const note = plan.status === "duplicate" ? plan.reason : plan.status === "error" ? plan.errors.row : undefined;
  return (
    <TableRow className={cn("align-top *:align-top", plan.status === "duplicate" && "text-muted-foreground")}>
      <TableCell className="tabular-nums">{number}</TableCell>
      <TableCell className="min-w-28 whitespace-normal">
        <Badge variant={plan.status === "error" ? "destructive" : plan.status === "new" ? "secondary" : "outline"}>
          {STATUS_LABELS[plan.status]}
        </Badge>
        {note && <p className={cn("mt-1 min-w-40 text-xs", plan.status === "error" && "text-destructive")}>{note}</p>}
      </TableCell>
      {fields.map((field) => {
        const error = plan.status === "error" ? plan.errors[field] : undefined;
        const value = show(field);
        return (
          <TableCell key={field} className={cn("max-w-56", error && "bg-destructive/5 text-destructive")}>
            <span className="block truncate" title={value ?? undefined}>
              {value || "–"}
            </span>
            {error && <span className="block min-w-40 text-xs whitespace-normal">{error}</span>}
          </TableCell>
        );
      })}
    </TableRow>
  );
}
