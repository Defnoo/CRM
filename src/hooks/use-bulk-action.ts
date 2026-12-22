"use client";

import { useState } from "react";
import { toast } from "sonner";
import type { ActionResult } from "@/lib/action-result";
import { countLeads } from "@/lib/leads";
import { BULK_BATCH } from "@/lib/schemas/lead";

type BatchResult = { done: number; failed: number; reason?: string };

/**
 * Stuurt een selectie in stukken naar de server en houdt de voortgang bij. Geeft terug bij hoeveel leads het gelukt is
 * en meldt zelf wat er misging.
 */
export function useBulkAction() {
  const [progress, setProgress] = useState<{ done: number; total: number }>();

  async function run(
    ids: string[],
    action: (leadIds: string[]) => Promise<ActionResult<BatchResult>>,
  ): Promise<number> {
    let [done, failed] = [0, 0];
    let reason: string | undefined;
    for (let start = 0; start < ids.length; start += BULK_BATCH) {
      setProgress({ done: start, total: ids.length });
      const result = await action(ids.slice(start, start + BULK_BATCH)).catch(() => null);
      if (!result?.ok) {
        // De rest zou op dezelfde fout stuklopen.
        failed = ids.length - done;
        reason = result?.error ?? "Geen verbinding met de server. Probeer het opnieuw.";
        break;
      }
      done += result.data.done;
      failed += result.data.failed;
      reason ??= result.data.reason;
    }
    setProgress(undefined);
    if (failed > 0) toast.error(`Bij ${countLeads(failed)} niet gelukt: ${reason}`);
    return done;
  }

  return { run, progress };
}
