"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { ActionResult } from "@/lib/action-result";
import { BATCH_SIZE } from "@/lib/import/limits";
import { toBatches, type RawImportRow, type RowErrors } from "@/lib/import/rows";
import type { startImportSchema } from "@/lib/schemas/import";
import { importBatchAction, startImportAction } from "@/server/imports/actions";
import type { z } from "zod";

export type ImportRunState = {
  status: "running" | "paused" | "done";
  processed: number;
  counts: { created: number; skipped: number; failed: number };
  /** Rijen die niet zijn opgeslagen, met hun plek in het bestand. */
  failures: { index: number; errors: RowErrors }[];
  error?: string;
};

const INITIAL: ImportRunState = {
  status: "running",
  processed: 0,
  counts: { created: 0, skipped: 0, failed: 0 },
  failures: [],
};
const NETWORK_ERROR = "Geen verbinding met de server.";
const RETRY_DELAYS_MS = [1_000, 3_000];

/** Een weggevallen verbinding lost zich vaak vanzelf op; de server verwerkt elke batch hooguit één keer. */
async function withRetry<T>(action: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  for (const delay of [...RETRY_DELAYS_MS, null]) {
    try {
      return await action();
    } catch {
      if (delay !== null) await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  return { ok: false, error: NETWORK_ERROR };
}

type Job = {
  slug: string;
  input: z.input<typeof startImportSchema>;
  batches: RawImportRow[][];
  jobId?: string;
  next: number;
};

/** Stuurt het bestand in batches naar de server en houdt de voortgang bij. */
export function useImportRun() {
  const [state, setState] = useState<ImportRunState>();
  const job = useRef<Job>(null);
  const isMounted = useRef(false);

  useEffect(() => {
    isMounted.current = true;
    return () => void (isMounted.current = false);
  }, []);

  const isRunning = state?.status === "running";
  useEffect(() => {
    if (!isRunning) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isRunning]);

  async function run(current: Job, from: ImportRunState) {
    let progress: ImportRunState = { ...from, status: "running", error: undefined };
    const show = (patch: Partial<ImportRunState>) => setState((progress = { ...progress, ...patch }));
    const pause = (error: string) => {
      show({ status: "paused", error });
      if (!isMounted.current) toast.error(`Import gestopt na ${progress.processed} rijen. ${error}`);
    };
    show({});

    if (!current.jobId) {
      // Niet automatisch opnieuw: dat zou een tweede import kunnen aanmaken.
      const started = await startImportAction(current.slug, current.input).catch(() => null);
      if (!started?.ok)
        return pause(started ? (Object.values(started.fieldErrors ?? {})[0] ?? started.error) : NETWORK_ERROR);
      current.jobId = started.data.jobId;
    }
    while (current.next < current.batches.length) {
      const [rows, offset, jobId] = [current.batches[current.next], progress.processed, current.jobId];
      const result = await withRetry(() => importBatchAction(current.slug, { jobId, offset, rows }));
      if (!result.ok) return pause(result.error);
      const { counts, errors } = result.data;
      current.next++;
      show({
        counts,
        processed: offset + rows.length,
        failures: [...progress.failures, ...errors.map((row) => ({ ...row, index: offset + row.index }))],
      });
    }
    show({ status: "done" });
    // Wie intussen naar een andere pagina ging, krijgt daar bericht.
    if (!isMounted.current) toast.success(`Import klaar: ${progress.counts.created} nieuwe leads`);
  }

  return {
    state,
    start: (slug: string, input: Job["input"], rows: RawImportRow[]) => {
      job.current = { slug, input, batches: toBatches(rows, BATCH_SIZE), next: 0 };
      void run(job.current, INITIAL);
    },
    resume: () => {
      if (job.current && state?.status === "paused") void run(job.current, state);
    },
    reset: () => {
      job.current = null;
      setState(undefined);
    },
  };
}
