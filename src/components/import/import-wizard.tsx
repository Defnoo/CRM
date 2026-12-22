"use client";

import { useState } from "react";
import { useOrg } from "@/components/org/org-provider";
import { today } from "@/lib/dates";
import { EMAIL_CHECK_SIZE } from "@/lib/import/limits";
import { emailsIn, planRows, toBatches, toRawRow } from "@/lib/import/rows";
import type { LeadSource } from "@/lib/leads";
import { useAction } from "@/hooks/use-action";
import { checkImportEmailsAction } from "@/server/imports/actions";
import { DefaultsStep } from "./defaults-step";
import { MappingStep } from "./mapping-step";
import { PreviewStep } from "./preview-step";
import { ProgressStep } from "./progress-step";
import { Stepper } from "./step-layout";
import type { ImportCheck, ImportDefaultValues, ImportFile } from "./types";
import { UploadStep } from "./upload-step";
import { useImportRun } from "./use-import-run";

export function ImportWizard() {
  const { slug, timezone, options, user } = useOrg();
  const importRun = useImportRun();
  const { run, reset, isPending, error } = useAction();
  const [step, setStep] = useState(0);
  const [file, setFile] = useState<ImportFile>();
  const [check, setCheck] = useState<ImportCheck>();
  const [defaults, setDefaults] = useState<ImportDefaultValues>(() => ({
    source: "",
    sourceDetail: "",
    stageId: options.stages[0]?.id ?? "",
    ownerId: options.owners.some((owner) => owner.id === user.id) ? user.id : "",
    tags: [`import-${today(timezone)}`],
  }));

  /** Zoekt dubbelen op en beoordeelt alle rijen, met dezelfde regels als de server. */
  function checkRows(current: ImportFile) {
    const rows = current.rows.map((row) => toRawRow(row, current.mapping));
    const existing = new Set<string>();
    run(
      async () => {
        for (const emails of toBatches(emailsIn(rows), EMAIL_CHECK_SIZE)) {
          const result = await checkImportEmailsAction(slug, { emails });
          if (!result.ok) return result;
          result.data.forEach((email) => existing.add(email));
        }
        return { ok: true, data: undefined };
      },
      () => {
        setCheck({ rows, plans: planRows(rows, existing, timezone) });
        setStep(3);
      },
    );
  }

  function startImport(current: ImportFile, { rows }: ImportCheck) {
    const mapping = current.mapping.flatMap((field, i) =>
      field ? { column: current.headers[i].slice(0, 500), field } : [],
    );
    setStep(4);
    importRun.start(
      slug,
      {
        fileName: current.name.slice(-255),
        totalRows: rows.length,
        mapping,
        defaults: { ...defaults, source: defaults.source as LeadSource },
      },
      rows,
    );
  }

  function restart() {
    importRun.reset();
    setFile(undefined);
    setCheck(undefined);
    setStep(0);
  }

  return (
    <div className="grid w-full max-w-6xl grid-cols-1 gap-6">
      <Stepper current={step} />
      {step === 0 && (
        <UploadStep
          onRead={(next) => {
            setFile(next);
            setStep(1);
          }}
        />
      )}
      {step === 1 && file && (
        <MappingStep
          file={file}
          onChange={(mapping) => setFile({ ...file, mapping })}
          onBack={() => setStep(0)}
          onNext={() => setStep(2)}
        />
      )}
      {step === 2 && file && (
        <DefaultsStep
          values={defaults}
          onChange={setDefaults}
          onBack={() => {
            reset();
            setStep(1);
          }}
          onNext={() => checkRows(file)}
          isChecking={isPending}
          error={error}
        />
      )}
      {step === 3 && file && check && (
        <PreviewStep file={file} check={check} onBack={() => setStep(2)} onImport={() => startImport(file, check)} />
      )}
      {step === 4 && file && importRun.state && (
        <ProgressStep
          file={file}
          state={importRun.state}
          tags={defaults.tags}
          onResume={importRun.resume}
          onRestart={restart}
        />
      )}
    </div>
  );
}
