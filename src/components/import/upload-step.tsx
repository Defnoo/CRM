"use client";

import { useState, type DragEvent } from "react";
import { FileUpIcon } from "lucide-react";
import { FormError } from "@/components/shared/form-error";
import { columnSamples, suggestMapping } from "@/lib/import/columns";
import { cn } from "@/lib/utils";
import { readCsvFile } from "./read-file";
import { StepLayout } from "./step-layout";
import type { ImportFile } from "./types";

export function UploadStep({ onRead }: { onRead: (file: ImportFile) => void }) {
  const [isReading, setIsReading] = useState(false);
  const [isOver, setIsOver] = useState(false);
  const [error, setError] = useState<string>();

  async function read(file: File | undefined) {
    if (!file || isReading) return;
    setError(undefined);
    setIsReading(true);
    const result = await readCsvFile(file);
    setIsReading(false);
    if (!result.ok) return setError(result.error);
    const { headers, rows } = result.file;
    const mapping = suggestMapping(headers, columnSamples(headers, rows));
    onRead({ ...result.file, name: file.name, mapping });
  }

  function handleDrag(event: DragEvent, over: boolean) {
    event.preventDefault();
    setIsOver(over);
  }

  return (
    <StepLayout title="Kies een bestand" description="Een CSV-bestand van maximaal 10 MB en 10.000 rijen.">
      <FormError>{error}</FormError>
      <label
        onDragOver={(event) => handleDrag(event, true)}
        onDragLeave={(event) => handleDrag(event, false)}
        onDrop={(event) => {
          handleDrag(event, false);
          void read(event.dataTransfer.files[0]);
        }}
        className={cn(
          "flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-14 text-center transition-colors hover:bg-muted/50 has-focus-visible:border-ring has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
          isOver && "border-primary bg-muted",
        )}
      >
        <FileUpIcon aria-hidden className="size-8 text-muted-foreground" />
        <span className="font-medium">
          {isReading ? "Bestand lezen…" : "Sleep een bestand hierheen of klik om te kiezen"}
        </span>
        <span className="text-sm text-muted-foreground">
          Heb je een Excel-bestand? Kies in Excel Opslaan als → CSV en upload dat bestand.
        </span>
        <input
          type="file"
          aria-label="CSV-bestand"
          accept=".csv,.txt,.tsv,text/csv"
          className="sr-only"
          disabled={isReading}
          onChange={(event) => {
            void read(event.target.files?.[0]);
            event.target.value = ""; // hetzelfde bestand opnieuw kiezen moet kunnen
          }}
        />
      </label>
    </StepLayout>
  );
}
