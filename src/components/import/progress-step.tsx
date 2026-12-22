"use client";

import Link from "next/link";
import { DownloadIcon } from "lucide-react";
import { useOrg } from "@/components/org/org-provider";
import { FormError } from "@/components/shared/form-error";
import { Button } from "@/components/ui/button";
import { IMPORT_FIELD_LABELS } from "@/lib/import/columns";
import type { RowErrors } from "@/lib/import/rows";
import { writeCsv } from "@/lib/import/write-csv";
import { orgPath } from "@/lib/routes";
import { formatCount } from "./preview-step";
import { StepLayout } from "./step-layout";
import type { ImportFile } from "./types";
import type { ImportRunState } from "./use-import-run";

function describe(errors: RowErrors): string {
  return Object.entries(errors)
    .map(([field, message]) =>
      field === "row" ? message : `${IMPORT_FIELD_LABELS[field as keyof typeof IMPORT_FIELD_LABELS]}: ${message}`,
    )
    .join(" · ");
}

/** De foute rijen zoals ze in het bestand stonden, met een extra kolom. Zo zijn ze te verbeteren en opnieuw te importeren. */
function downloadFailures(file: ImportFile, failures: ImportRunState["failures"]) {
  const rows = failures.map(({ index, errors }) => ({ cells: file.rows[index].cells, message: describe(errors) }));
  const width = Math.max(file.headers.length, ...rows.map(({ cells }) => cells.length));
  const fill = (cells: string[]) => Array.from({ length: width }, (_, column) => cells[column] ?? "");
  const csv = writeCsv([
    [...fill(file.headers), "Foutmelding"],
    ...rows.map(({ cells, message }) => [...fill(cells), message]),
  ]);
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${file.name.replace(/\.[^.]*$/, "")}-fouten.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function ProgressStep({
  file,
  state,
  tags,
  onResume,
  onRestart,
}: {
  file: ImportFile;
  state: ImportRunState;
  tags: string[];
  onResume: () => void;
  onRestart: () => void;
}) {
  const { slug, options } = useOrg();
  const { status, processed, counts, failures, error } = state;
  const total = file.rows.length;
  const percentage = Math.round((processed / total) * 100);

  if (status !== "done") {
    return (
      <StepLayout
        title={status === "running" ? "Bezig met importeren" : "De import is gestopt"}
        description={
          status === "running"
            ? "Houd dit tabblad open tot de import klaar is."
            : `De eerste ${formatCount(processed, "rij is", "rijen zijn")} verwerkt.`
        }
      >
        <FormError>{error}</FormError>
        <div
          role="progressbar"
          aria-label="Voortgang van de import"
          aria-valuenow={percentage}
          aria-valuetext={`${processed} van ${total} rijen`}
          className="h-2 overflow-hidden rounded-full bg-muted"
        >
          <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${percentage}%` }} />
        </div>
        <p className="text-sm text-muted-foreground tabular-nums">
          {processed.toLocaleString("nl-NL")} van {total.toLocaleString("nl-NL")} rijen
        </p>
        {status === "paused" && (
          <div className="flex gap-2">
            <Button onClick={onResume}>Verder gaan</Button>
            <Button variant="outline" onClick={onRestart}>
              Nieuwe import
            </Button>
          </div>
        )}
      </StepLayout>
    );
  }

  const tag = options.tags.find(({ name }) => tags.some((other) => other.toLowerCase() === name.toLowerCase()));
  const results = [
    { label: "Nieuw", count: counts.created, hint: "toegevoegd" },
    { label: "Dubbel", count: counts.skipped, hint: "overgeslagen, niets gewijzigd" },
    { label: "Met fouten", count: counts.failed, hint: "niet geïmporteerd" },
  ];
  return (
    <StepLayout
      title="De import is klaar"
      description={`${file.name}: ${formatCount(total, "rij", "rijen")} verwerkt.`}
    >
      <dl className="grid gap-2 sm:grid-cols-3">
        {results.map(({ label, count, hint }) => (
          <div key={label} className="rounded-lg border p-3">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="text-2xl font-semibold tabular-nums">{count.toLocaleString("nl-NL")}</dd>
            <dd className="text-xs text-muted-foreground">{hint}</dd>
          </div>
        ))}
      </dl>
      {failures.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm">
          <p className="min-w-60 flex-1">
            Download de rijen met fouten, verbeter ze en importeer dat bestand opnieuw. We bewaren deze rijen niet: na
            het verlaten van deze pagina is de download weg.
          </p>
          <Button variant="outline" onClick={() => downloadFailures(file, failures)}>
            <DownloadIcon />
            Foutrijen downloaden
          </Button>
        </div>
      )}
      <div className="flex gap-2">
        {counts.created > 0 && (
          <Button asChild>
            <Link href={orgPath(slug, tag ? `leads?tag=${tag.id}` : "leads")}>Leads bekijken</Link>
          </Button>
        )}
        <Button variant="outline" onClick={onRestart}>
          Nieuwe import
        </Button>
      </div>
    </StepLayout>
  );
}
